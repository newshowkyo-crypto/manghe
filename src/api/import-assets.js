/**
 * 素材填充器：把采集到的图片 + 目标站真实业务数据 upsert 进数据库
 *
 * 数据来源：
 *   assets/data/image_map.json   采集图片 URL → 本地路径
 *   admin_pages/盲盒列表.html    44 条盲盒
 *   admin_pages/admin_compliance_probability_version.html  概率版本
 *   admin_pages/admin_general_website.html / _overseas.html  站点配置
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const ROOT = 'E:/逆向/1';
const ADMIN = 'E:/逆向/github/v6max-probe/admin_pages';
const db = new Database(path.join(ROOT, 'database/v6max.db'));
db.pragma('journal_mode = WAL');

const imageMap = fs.existsSync(path.join(ROOT, 'assets/data/image_map.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/image_map.json'), 'utf8'))
  : {};

/** 远端 URL → 本地素材路径 */
function localUrl(u) {
  if (!u) return '';
  if (u.startsWith('/')) return u;
  const hit = imageMap[u];
  if (!hit) return u;
  const rel = typeof hit === 'string' ? hit : hit.webp;
  if (!rel) return u;
  return '/assets/' + String(rel).replace(/\\/g, '/');
}

function readJson(fn) {
  const p = path.join(ADMIN, fn);
  if (!fs.existsSync(p)) { console.log('   [缺失]', fn); return null; }
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').trim());
  } catch (e) {
    console.log('   [解析失败]', fn, e.message);
    return null;
  }
}

const R = { boxes: 0, boxesImg: 0, config: 0, prob: 0, goods: 0, missingImg: 0 };
const missingImages = new Set();

/* ================= 1. 盲盒 ================= */
function importBoxes() {
  const j = readJson('盲盒列表.html');
  if (!j?.data?.length) { console.log('  blind boxes: 源缺失'); return; }

  const ins = db.prepare(`
    INSERT INTO blind_box (
      id, name, title, title_en, title_es, cover_image, image, footer_image,
      label, label_en, label_es, price, integral_price, integral2_dikou_rmb,
      value_range, sort, odds_group_id, is_hot, freight_merge, status,
      lottery_rules, info, info_en, info_es, xiaoliang, baodi, baodi_data,
      a_type, type, pk_integer, queue_mode, open_animation,
      match_accumulate_enabled, match_accumulate_threshold,
      match_accumulate_min, match_accumulate_max,
      lock_enabled, lock_duration, lock_trigger_percent, tower_play_mode,
      total_box_count, is_new_user_discount, lord_reward,
      buy_data, create_time, update_time
    ) VALUES (
      @id,@name,@title,@title_en,@title_es,@cover_image,@image,@footer_image,
      @label,@label_en,@label_es,@price,@integral_price,@integral2_dikou_rmb,
      @value_range,@sort,@odds_group_id,@is_hot,@freight_merge,@status,
      @lottery_rules,@info,@info_en,@info_es,@xiaoliang,@baodi,@baodi_data,
      @a_type,@type,@pk_integer,@queue_mode,@open_animation,
      @match_accumulate_enabled,@match_accumulate_threshold,
      @match_accumulate_min,@match_accumulate_max,
      @lock_enabled,@lock_duration,@lock_trigger_percent,@tower_play_mode,
      @total_box_count,@is_new_user_discount,@lord_reward,
      @buy_data,@create_time,@update_time
    )
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name, title=excluded.title, title_en=excluded.title_en, title_es=excluded.title_es,
      cover_image=excluded.cover_image, image=excluded.image, footer_image=excluded.footer_image,
      label=excluded.label, label_en=excluded.label_en, label_es=excluded.label_es,
      price=excluded.price, integral_price=excluded.integral_price,
      value_range=excluded.value_range, sort=excluded.sort,
      odds_group_id=excluded.odds_group_id, is_hot=excluded.is_hot,
      freight_merge=excluded.freight_merge, status=excluded.status,
      lottery_rules=excluded.lottery_rules,
      info=excluded.info, info_en=excluded.info_en, info_es=excluded.info_es,
      xiaoliang=excluded.xiaoliang, baodi=excluded.baodi, baodi_data=excluded.baodi_data,
      a_type=excluded.a_type, type=excluded.type, pk_integer=excluded.pk_integer,
      queue_mode=excluded.queue_mode, open_animation=excluded.open_animation,
      match_accumulate_enabled=excluded.match_accumulate_enabled,
      match_accumulate_threshold=excluded.match_accumulate_threshold,
      match_accumulate_min=excluded.match_accumulate_min,
      match_accumulate_max=excluded.match_accumulate_max,
      lock_enabled=excluded.lock_enabled, lock_duration=excluded.lock_duration,
      lock_trigger_percent=excluded.lock_trigger_percent, tower_play_mode=excluded.tower_play_mode,
      total_box_count=excluded.total_box_count, buy_data=excluded.buy_data
  `);

  const tx = db.transaction(rows => {
    for (const b of rows) {
      const img = localUrl(b.image);
      const foot = localUrl(b.footer_image);
      if (b.image && img !== b.image) R.boxesImg++;
      if (b.image && !img.startsWith('/assets/')) { R.missingImg++; missingImages.add(b.image); }
      ins.run({
        id: b.id,
        name: b.title || `box-${b.id}`,
        title: b.title ?? '', title_en: b.title_en ?? '', title_es: b.title_es ?? '',
        cover_image: img, image: img, footer_image: foot,
        label: b.label ?? '1', label_en: b.label_en ?? '', label_es: b.label_es ?? '',
        price: b.price ?? 0, integral_price: b.integral_price ?? 0, integral2_dikou_rmb: b.integral2_dikou_rmb ?? 0,
        value_range: b.value_range ?? '', sort: b.sort ?? 0,
        odds_group_id: b.odds_group_id ?? 0,
        is_hot: b.is_hot ?? 0, freight_merge: b.freight_merge ?? 0, status: b.status ?? 0,
        lottery_rules: b.lottery_rules == null ? '' : JSON.stringify(b.lottery_rules),
        info: b.info ?? '', info_en: b.info_en ?? '', info_es: b.info_es ?? '',
        xiaoliang: b.xiaoliang ?? 0, baodi: b.baodi ?? 0, baodi_data: b.baodi_data ?? '',
        a_type: b.a_type ?? 1, type: b.type ?? 7,
        pk_integer: String(b.pk_integer ?? 0),
        queue_mode: b.queue_mode ?? 1, open_animation: b.open_animation ?? 'flip',
        match_accumulate_enabled: b.match_accumulate_enabled ?? 0,
        match_accumulate_threshold: b.match_accumulate_threshold ?? 0,
        match_accumulate_min: b.match_accumulate_min ?? 0,
        match_accumulate_max: b.match_accumulate_max ?? 0,
        lock_enabled: b.lock_enabled ?? 0, lock_duration: b.lock_duration ?? 0,
        lock_trigger_percent: b.lock_trigger_percent ?? 0, tower_play_mode: b.tower_play_mode ?? 1,
        total_box_count: b.total_box_count ?? 0,
        is_new_user_discount: b.is_new_user_discount ?? 0,
        lord_reward: b.lord_reward ?? 0,
        buy_data: b.buy_data ? JSON.stringify(b.buy_data) : '',
        create_time: b.create_time ?? null, update_time: b.update_time ?? null,
      });
      R.boxes++;
    }
  });
  tx(j.data);
  console.log(`  blind_box: ${R.boxes} 条（${R.boxesImg} 张图已本地化，${R.missingImg} 张缺图）`);
}

/* ================= 2. 概率分组 ================= */
function importOddsGroups() {
  const j = readJson('盲盒列表.html');
  if (!j?.data?.length) return;
  const ids = [...new Set(j.data.map(b => b.odds_group_id).filter(Boolean))];
  const ins = db.prepare(`
    INSERT INTO odds_group (id, name, desc_text, status, odds_group_name, remark)
    VALUES (?, ?, ?, 1, ?, '')
    ON CONFLICT(id) DO UPDATE SET odds_group_name=excluded.odds_group_name
  `);
  const tx = db.transaction(list => {
    for (const id of list) {
      const boxes = j.data.filter(b => b.odds_group_id === id);
      const name = boxes[0]?.title || `odds-${id}`;
      ins.run(id, name, '', name);
    }
  });
  tx(ids);
  console.log(`  odds_group: ${ids.length} 个`);
}

/* ================= 3. 站点配置 ================= */
function importConfig() {
  const upsert = db.prepare(`
    INSERT INTO sys_config (key, value, group_name, label, updated_at)
    VALUES (@k, @v, @g, @n, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value=excluded.value, group_name=excluded.group_name,
      label=excluded.label, updated_at=excluded.updated_at
  `);
  const SECRET = /(_key$|_secret|password|appid|app_id|privatekey|private_key|mch_id|api_key|^token$|pay_key|smtp_pass)/i;
  let n = 0;

  const apply = (fn, group) => {
    const p = path.join(ADMIN, fn);
    if (!fs.existsSync(p)) return;
    const html = fs.readFileSync(p, 'utf8');
    const seen = new Set();
    for (const m of html.matchAll(/<(input|textarea|select)\b[^>]*>/g)) {
      const tag = m[0];
      const name = (tag.match(/\bname="([^"]+)"/) || [])[1];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      let val = (tag.match(/\bvalue="([^"]*)"/) || [])[1] ?? '';
      if (m[1] === 'textarea') {
        const start = html.indexOf('>', m.index) + 1;
        const end = html.indexOf('</textarea>', m.index);
        if (end > start) val = html.slice(start, end).replace(/<[^>]+>/g, '').trim();
      }
      if (SECRET.test(name)) val = '';
      upsert.run({ k: name, v: String(val), g: group, n: name });
      n++;
    }
  };

  apply('admin_general_website.html', 'website');
  apply('admin_general_overseas.html', 'overseas');
  apply('admin_security_protect_settings.html', 'security');
  R.config = n;
  console.log(`  sys_config: ${n} 项（密钥类已置空）`);
}

/* ================= 4. 概率版本 ================= */
function importProbVersions() {
  const j = readJson('admin_compliance_probability_version.html');
  const rows = Array.isArray(j?.data) ? j.data : (Array.isArray(j) ? j : null);
  if (!rows?.length) { console.log('  probability_version: 源缺失'); return; }

  const cols = db.prepare('PRAGMA table_info(probability_version)').all().map(c => c.name);
  const keys = cols.filter(c => c !== 'id');
  const ins = db.prepare(
    `INSERT INTO probability_version (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})` +
    ` ON CONFLICT(id) DO UPDATE SET snapshot_hash=excluded.snapshot_hash, snapshot_data=excluded.snapshot_data, version=excluded.version`
  );

  const tx = db.transaction(list => {
    for (const r of list) {
      const vals = keys.map(k => {
        let v = r[k];
        if (v === undefined || v === null) return null;
        if (typeof v === 'object') return JSON.stringify(v);
        return v;
      });
      try { ins.run(...vals); R.prob++; } catch (e) { /* 列不匹配则跳过 */ }
    }
  });
  tx(rows);
  console.log(`  probability_version: ${R.prob} 条`);
}

/* ================= 执行 ================= */
console.log('=== 素材填充 ===');
importOddsGroups();  // 先建概率分组，满足外键
importBoxes();
importConfig();
importProbVersions();

const counts = {};
for (const t of ['blind_box', 'blind_box_goods', 'odds_group', 'sys_config', 'probability_version', 'goods', 'goods_category']) {
  counts[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
}
console.log('\n库内统计:', JSON.stringify(counts, null, 1));
if (missingImages.size) {
  console.log(`\n缺图 ${missingImages.size} 张（采样）:`);
  [...missingImages].slice(0, 5).forEach(u => console.log('   ', u.slice(0, 100)));
}
db.close();
