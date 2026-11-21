/**
 * 概率版本 + 奖品导入器
 *
 * 权威数据源：admin_pages/admin_compliance_probability_version.html
 *   - 33 条概率版本（每条含 odds_group_id / version_no / snapshot_hash / snapshot_data）
 *   - snapshot_data 内嵌完整奖品池 odds[]（三语 + 四档概率 + 3 张图）
 *
 * 动作：
 *   1. upsert probability_version
 *   2. 从 snapshot_data.odds 反向填充 blind_box_goods（奖品池）
 *   3. 校验 snapshot_hash 与本地重算 SHA-256 是否一致
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';

const ROOT = 'E:/逆向/1';
const ADMIN = 'E:/逆向/github/v6max-probe/admin_pages';
const SRC = path.join(ADMIN, 'admin_compliance_probability_version.html');

const db = new Database(path.join(ROOT, 'database/v6max.db'));
db.pragma('journal_mode = WAL');

const imageMap = fs.existsSync(path.join(ROOT, 'assets/data/image_map.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/image_map.json'), 'utf8'))
  : {};

function localUrl(u) {
  if (!u) return '';
  if (u.startsWith('/')) return u;
  const hit = imageMap[u];
  if (!hit) return u;
  const rel = typeof hit === 'string' ? hit : hit.webp;
  return rel ? '/assets/' + String(rel).replace(/\\/g, '/') : u;
}

if (!fs.existsSync(SRC)) {
  console.error('源缺失:', SRC);
  process.exit(1);
}
const raw = fs.readFileSync(SRC, 'utf8').trim();
const j = JSON.parse(raw);
const rows = j.data || [];
console.log(`源: count=${j.count} 本页 ${rows.length} 条`);

const R = { pv: 0, goods: 0, hashOk: 0, hashBad: 0, imgOk: 0, imgMiss: 0, skipped: 0 };
const missImg = new Set();
const hashReport = [];

/* ---------- 1. probability_version ---------- */
const pvCols = db.prepare('PRAGMA table_info(probability_version)').all().map(c => c.name);

const insPv = db.prepare(`
  INSERT INTO probability_version (
    id, odds_group_id, version_code, snapshot_hash, snapshot_data,
    rate_sum, is_active, box_id, version, name, operator,
    effective_time, remark, created_at
  ) VALUES (
    @id, @odds_group_id, @version_code, @snapshot_hash, @snapshot_data,
    @rate_sum, @is_active, @box_id, @version, @name, @operator,
    @effective_time, @remark, @created_at
  )
  ON CONFLICT(id) DO UPDATE SET
    odds_group_id=excluded.odds_group_id,
    version_code=excluded.version_code,
    snapshot_hash=excluded.snapshot_hash,
    snapshot_data=excluded.snapshot_data,
    rate_sum=excluded.rate_sum,
    is_active=excluded.is_active,
    box_id=excluded.box_id,
    version=excluded.version,
    name=excluded.name,
    effective_time=excluded.effective_time,
    remark=excluded.remark
`);

/* ---------- 2. blind_box_goods ---------- */
const insGoods = db.prepare(`
  INSERT INTO blind_box_goods (
    id, box_id, goods_name, name_en, name_es, goods_image, image,
    goods_level, level, rate, demo_rate, star_rate, probability,
    odds_group_id, probability_version_id, value, stock, quantity, sold,
    is_guarantee, is_guaranteed, is_lucky, sort, status, animation_type,
    create_time, update_time
  ) VALUES (
    @id, @box_id, @goods_name, @name_en, @name_es, @goods_image, @image,
    @goods_level, @level, @rate, @demo_rate, @star_rate, @probability,
    @odds_group_id, @probability_version_id, @value, @stock, @quantity, @sold,
    @is_guarantee, @is_guaranteed, @is_lucky, @sort, @status, @animation_type,
    @create_time, @update_time
  )
  ON CONFLICT(id) DO UPDATE SET
    box_id=excluded.box_id,
    goods_name=excluded.goods_name,
    name_en=excluded.name_en,
    name_es=excluded.name_es,
    goods_image=excluded.goods_image,
    image=excluded.image,
    goods_level=excluded.goods_level,
    rate=excluded.rate,
    demo_rate=excluded.demo_rate,
    star_rate=excluded.star_rate,
    probability=excluded.probability,
    odds_group_id=excluded.odds_group_id,
    probability_version_id=excluded.probability_version_id,
    value=excluded.value,
    quantity=excluded.quantity,
    sold=excluded.sold,
    is_guarantee=excluded.is_guarantee,
    is_guaranteed=excluded.is_guaranteed,
    is_lucky=excluded.is_lucky,
    sort=excluded.sort,
    status=excluded.status,
    animation_type=excluded.animation_type
`);

/* ---------- 主流程 ---------- */
const tx = db.transaction(() => {
  for (const r of rows) {
    let sd = r.snapshot_data;
    let sdObj;
    try { sdObj = typeof sd === 'string' ? JSON.parse(sd) : sd; }
    catch { R.skipped++; continue; }
    if (!sdObj) { R.skipped++; continue; }

    // 哈希校验：原站 snapshot_hash vs 本地重算
    const raw = typeof r.snapshot_data === 'string' ? r.snapshot_data : JSON.stringify(sdObj);
    const localHash = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
    const srcHash = (r.snapshot_hash || '').toLowerCase();
    if (srcHash && localHash === srcHash) R.hashOk++;
    else if (srcHash) {
      R.hashBad++;
      hashReport.push({ id: r.id, src: srcHash.slice(0, 16), local: localHash.slice(0, 16) });
    }

    const boxId = r.blind_box_id || sdObj?.blind_box?.id || 0;
    const groupId = r.odds_group_id || sdObj?.odds_group_id || 0;
    const odds = sdObj?.odds || [];
    const totalRate = r.total_rate ?? sdObj?.total_rate ?? 0;

    // 3. probability_version
    try {
      insPv.run({
        id: r.id,
        odds_group_id: groupId,
        version_code: r.version_name || `v${r.version_no}`,
        snapshot_hash: r.snapshot_hash || localHash,
        snapshot_data: typeof r.snapshot_data === 'string' ? r.snapshot_data : JSON.stringify(sdObj),
        rate_sum: totalRate,
        is_active: r.status === 1 ? 1 : 0,
        box_id: boxId,
        version: String(r.version_no ?? ''),
        name: r.version_name || '',
        operator: r.source || '',
        effective_time: r.effective_time_text || r.effective_time || '',
        remark: r.blind_box_title || '',
        created_at: r.create_time_text || r.create_time || null,
      });
      R.pv++;
    } catch (e) { R.skipped++; continue; }

    // 4. 奖品池
    for (const o of odds) {
      const img = localUrl(o.image);
      const imgBg = localUrl(o.image_bg);
      const lotteryBg = localUrl(o.lottery_bg);
      if (o.image && img.startsWith('/assets/')) R.imgOk++;
      else if (o.image) { R.imgMiss++; missImg.add(o.image); }

      // 等级：从标题/ID 推断（SSR/SR/R/N）
      const level = String(o.title || '').match(/SSR|UR|SR|R\b|N\b/i)?.[0] || null;

      try {
        insGoods.run({
          id: o.id,
          box_id: boxId,
          goods_name: o.title || '',
          name_en: o.title_en || '',
          name_es: o.title_es || '',
          goods_image: img,
          image: img,
          goods_level: level || '',
          level: level || '',
          rate: o.rate ?? 0,
          demo_rate: o.demo_rate ?? 0,
          star_rate: o.star_rate ?? 0,
          probability: o.active_rate ?? o.rate ?? 0,
          odds_group_id: o.group_id || groupId,
          probability_version_id: r.id,
          value: 0,
          stock: -1,
          quantity: 0,
          sold: 0,
          is_guarantee: 0,
          is_guaranteed: 0,
          is_lucky: 0,
          sort: o.sort ?? 0,
          status: 1,
          animation_type: imgBg ? 'bg' : 'default',
          create_time: null,
          update_time: o.update_time ? new Date(o.update_time * 1000).toISOString() : null,
        });
        R.goods++;
      } catch (e) {
        // 外键等约束失败时降级：box_id 置 0 仍写入奖品（奖品可挂多个盒）
        try {
          insGoods.run({
            id: o.id, box_id: 0,
            goods_name: o.title || '', name_en: o.title_en || '', name_es: o.title_es || '',
            goods_image: img, image: img, goods_level: level || '', level: level || '',
            rate: o.rate ?? 0, demo_rate: o.demo_rate ?? 0, star_rate: o.star_rate ?? 0,
            probability: o.active_rate ?? o.rate ?? 0,
            odds_group_id: o.group_id || groupId, probability_version_id: r.id,
            value: 0, stock: -1, quantity: 0, sold: 0,
            is_guarantee: 0, is_guaranteed: 0, is_lucky: 0,
            sort: o.sort ?? 0, status: 1, animation_type: 'default',
            create_time: null, update_time: null,
          });
          R.goods++;
        } catch (e2) { /* 跳过该奖品 */ }
      }
    }
  }
});
tx();

console.log('\n=== 导入结果 ===');
console.log('probability_version :', R.pv);
console.log('blind_box_goods     :', R.goods);
console.log('哈希校验 一致/不一致 :', R.hashOk, '/', R.hashBad);
console.log('奖品图 已本地化/缺图  :', R.imgOk, '/', R.imgMiss);
console.log('跳过                 :', R.skipped);

if (hashReport.length) {
  console.log('\n哈希不一致样例:');
  hashReport.slice(0, 5).forEach(h => console.log(`  id=${h.id} src=${h.src}… local=${h.local}…`));
}
if (missImg.size) {
  console.log(`\n缺图 ${missImg.size} 张（采样）:`);
  [...missImg].slice(0, 6).forEach(u => console.log('   ', u.slice(0, 110)));
}

const counts = {};
for (const t of ['probability_version', 'blind_box_goods', 'blind_box', 'odds_group']) {
  counts[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
}
console.log('\n库内统计:', JSON.stringify(counts));
db.close();
