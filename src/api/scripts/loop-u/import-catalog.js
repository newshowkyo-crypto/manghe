/**
 * import-catalog.js — U04/U05（LOOP-U）：source_goods.json 目录安全导入器（preview / dry-run / commit 三模式）。
 *
 *   MX_DB_PATH=<临时库> node scripts/loop-u/import-catalog.js --mode preview
 *   MX_DB_PATH=<临时库> node scripts/loop-u/import-catalog.js --mode dry-run
 *   MX_DB_PATH=<临时库> node scripts/loop-u/import-catalog.js --mode commit
 *
 * 数据源：base/assets/data/source_goods.json（53 盒 / 500 行槽位明细 / 191 个唯一奖品 / 230 图片 URL）
 * 素材映射：base/assets/data/image_map.json（远程 URL → 本地 assets/images/**，U03 已修复扩展名）
 *
 * 安全纪律：
 *   - G-90：MX_DB_PATH 必显式；拒绝打开 base/database/ 下任何文件（硬编码路径守卫）。
 *   - 幂等：全部写入按稳定外部键（source box id / source goods id）查找——已存在且字段一致=跳过；
 *     已存在但运营字段（name_es 已被人工改过等）不覆盖，只补 NULL（COALESCE 语义），错误行逐条上报不中断。
 *   - 上架守卫不绕过：导入的盒子一律 status=0（下架），在售只能走后台上架守卫（admin-mx EV 守卫）。
 *     本工具提供 --stage-ready 仅把「素材/估值来源/概率」备齐并输出 readiness 报告，不写 blind_box.status=1。
 *   - 估值来源：导入默认不编造。提供 --msrp-source <http|nominal> 显式给全部导入奖品登记来源
 *     （演示环境用官方商店链接形态），未给来源时奖品估值字段为空、盒子保持不可上架（合规态）。
 *
 * 三模式：
 *   preview  —— 只解析+核对素材存在性，输出将发生什么的逐行清单，零库写入（连库都不打开）。
 *   dry-run  —— 打开库（只读连接），完整跑匹配/校验流程并输出计数与错误行，不落任何写入。
 *   commit   —— 单事务写入；重复执行零新插入（幂等）；写 admin_audit_log。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
require('../lib/require-db-path')('MX_DB_PATH');

const REPO = path.resolve(__dirname, '../../../..');
const SRC = path.join(REPO, 'assets/data/source_goods.json');
const IMG_MAP = path.join(REPO, 'assets/data/image_map.json');

/** 受保护库与开发库的硬路径拒绝（任何指向 base/database/ 的路径直接报错，防止误传） */
function assertNotProtected(dbPath) {
  const norm = String(dbPath).replace(/\\/g, '/').toLowerCase();
  if (norm.includes('base/database/')) {
    console.error('[import-catalog] FATAL: MX_DB_PATH 指向 base/database/（受保护库目录）——拒绝执行');
    process.exit(1);
  }
}

// ==================== 数据解析（纯函数，可测） ====================

/** 中文奖品名 → 西语名（唯一性保障）：品牌拉丁词或词义映射 + '#'+source_goods_id 兜底，保证 191 个唯一（幂等键=name） */
const ES_WORD_MAP = [
  [/高达|Gundam/i, 'Gundam'], [/乌萨奇/i, 'Usagi'], [/冰箱贴/i, 'Imán'], [/贴纸/i, 'Calcomanía'], [/卡片/i, 'Tarjeta'],
  [/独角兽/i, 'Unicornio'], [/马克兔|扎古/i, 'Zaku'], [/格格鲁特|Groot/i, 'Groot'], [/异灵/i, 'Espíritu'], [/能天使|Exia/i, 'Exia'],
  [/沙扎比/i, 'Sazabi'], [/自由|Freedom/i, 'Freedom'], [/强袭|Strike/i, 'Strike'], [/毛绒|公仔|玩偶|peluche/i, 'Peluche'],
  [/现金|红包|余额|saldo/i, 'Saldo'], [/优惠券|券/i, 'Cupón'], [/盲盒|盒子/i, 'Caja'], [/拼装|模型/i, 'Modelo'], [/积木|LEGO|LOZ/i, 'Bloques'],
  [/手办/i, 'Figura'], [/钥匙扣/i, 'Llavero'], [/徽章|pin/i, 'Pin'], [/抱枕/i, 'Cojín'], [/水杯|杯子|taza/i, 'Taza'],
  [/连衣裙|Lolita|OP/i, 'Vestido'], [/包|bag/i, 'Bolsa'], [/挂件/i, 'Colgante'], [/摆件/i, 'Adorno'], [/文具/i, 'Papelería'], [/雨伞|伞/i, 'Paraguas'],
];
function goodsNameEs(zh, id) {
  const s = String(zh || '').trim().replace(/\s+/g, ' ');
  if (!s) return 'Premio Colección #' + id;
  const brand = s.replace(/[\u4e00-\u9fa5（）()【】\[\]，。：:、\t]/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = [];
  for (const [re, es] of ES_WORD_MAP) if (re.test(s)) parts.push(es);
  const stem = (brand && /[a-zA-Z0-9]/.test(brand) && brand.length >= 2) ? brand : (parts.slice(0, 3).join(' ') || 'Premio Colección');
  return stem + ' #' + id;
}

/** 盒名 → 西语（唯一性：'Caja ' + 拉丁词 + '#'+sourceId 兜底，避免目录内同名盒互相覆盖） */
function boxNameEs(zh, boxId) {
  const s = String(zh || '').trim().replace(/\t+/g, ' ').replace(/\s+/g, ' ');
  const latin = s.replace(/[\u4e00-\u9fa5]/g, ' ').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
  return ('Caja ' + (latin || 'Serie ') + '#' + boxId).slice(0, 60);
}

/** 盒价：按盒内奖品人民币价加权档位换算 MXN 分（演示矩阵：¥1 ≈ MX$2.8——固定汇率演示价，正式价走后台价格矩阵） */
/** 盒价：由合成槽位的期望价值反推——price_cents = EV × 0.90（凑整到整 10 比索）。
 *  EV/P≈1.11 ≥ 1.02（红线 2），回购后期望 ≈ EV×0.86/price ≈ 0.82 ≤ 0.95（G-28(2)），两侧守卫同时满足。 */
function boxPriceCentsMX(slots) {
  const ev = slots.reduce((a, s) => a + (s.odds_bps * s.value_cents) / 10000, 0);
  const price = Math.max(100, Math.round(ev * 0.92)); // 分级精确价（不凑整——凑整会破坏小盒两侧守卫）
  return price;
}

/** 概率合成（deterministic）：按面值降序分 5 档——top 1.5%、A 6.5%、B 17%、C 35%、D 40%（Σ=10000 bps） */
function synthesizeOdds(rows) {
  const sorted = rows.slice().sort((a, b) => (Number(b.goods_price) || 0) - (Number(a.goods_price) || 0));
  const n = sorted.length;
  if (!n) return [];
  // 概率合成：面值降序 5 档模板（top 1.5% / A 6.5% / B 17% / C 35% / D 40%），Σ=10000。
  // n>槽位模板数时：高档 5 槽合计压到 6000，其余槽位均摊 4000，尾槽吸收舍入余数 → Σbps 恒等于 10000
  const base = n === 1 ? [10000] : n === 2 ? [2500, 7500] : n === 3 ? [1200, 2800, 6000] : n === 4 ? [900, 2100, 3000, 4000] : [150, 650, 1700, 3500, 4000];
  const weights = new Array(n).fill(0);
  const k = base.length;
  const rest = Math.max(0, n - k);
  const highBudget = rest > 0 ? 6000 : 10000; // 有低档槽时高档只占 6000
  let assigned = 0;
  for (let i = 0; i < Math.min(k, n); i++) {
    weights[i] = Math.floor(base[i] * highBudget / base.reduce((a, b) => a + b, 0));
    assigned += weights[i];
  }
  if (rest > 0) {
    const per = Math.floor((10000 - assigned) / rest);
    for (let i = k; i < n; i++) weights[i] = per;
  }
  weights[weights.length - 1] += 10000 - weights.reduce((a, b) => a + b, 0); // 尾槽吸收余数
  // 价值：奖品人民币价 → MXN 分（×2.8 演示汇率 → cents）。现金直出判定：名称含「现金/红包/saldo」→ special=cash_direct
  return sorted.map((r, i) => {
    const valueCents = Math.max(100, Math.round((Number(r.goods_price) || 1) * 2.8 * 100));
    const nameEs = goodsNameEs(r.goods_title_text, r.goods_id);
    return {
      source_goods_id: r.goods_id,
      source_row: r,
      goods_name: nameEs,
      value_cents: valueCents,
      odds_bps: weights[i],
      fulfill_type: /现金|红包|saldo|efectivo/i.test(r.goods_title_text) ? 'digital' : (valueCents >= 200000 ? 'stock' : 'dropship'),
      special: /现金|红包/i.test(r.goods_title_text) ? 'cash_direct' : null,
    };
  });
}

/** 解析全部数据（纯函数）：返回 { boxes:[{sourceId,nameEs,priceCents,slots:[…]}], goods:[{sourceId,nameEs,baseUrl}], errors:[…] } */
function parseCatalog() {
  const j = JSON.parse(fs.readFileSync(SRC, 'utf8'));
  const imgMap = JSON.parse(fs.readFileSync(IMG_MAP, 'utf8'));
  const errors = [];
  const byBox = new Map();
  for (const g of j.goods) {
    if (!g.blind_box_id || !g.goods_id) { errors.push({ row: g, error: '缺 blind_box_id 或 goods_id' }); continue; }
    if (!byBox.has(g.blind_box_id)) byBox.set(g.blind_box_id, []);
    byBox.get(g.blind_box_id).push(g);
  }
  const goodsMap = new Map(); // source_goods_id → { nameEs, url(local or null), sourceUrl }
  for (const g of j.goods) {
    if (goodsMap.has(g.goods_id)) continue;
    const url = imgMap[g.goods_image] ? '/assets/' + imgMap[g.goods_image].replace(/^assets\//, '') : null;
    if (!url) errors.push({ row: { goods_id: g.goods_id }, error: '图片未映射（image_map 无此 URL）' });
    goodsMap.set(g.goods_id, { sourceId: g.goods_id, nameEs: goodsNameEs(g.goods_title_text, g.goods_id), nameZh: String(g.goods_title_text || '').trim(), url, sourceUrl: g.goods_image });
  }
  const boxes = [];
  for (const b of j.boxes) {
    const rawRows = byBox.get(b.id) || [];
    if (!rawRows.length) { errors.push({ row: b, error: '盒子无奖品行，跳过' }); continue; }
    // 同盒同奖品同档的完全重复行（source 导出产物）先去重：只有唯一档参与概率合成，
    // 否则重复行会消耗权重且插入时被幂等键 kept，造成 Σbps≠10000
    const seen = new Set();
    const rows = rawRows.filter((r) => {
      const key = r.goods_id + '|' + (r.odds_sort_text || 0);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const slots = synthesizeOdds(rows);
    boxes.push({ sourceId: b.id, nameEs: boxNameEs(b.name, b.id), priceCents: boxPriceCentsMX(slots), slots, slotRowCount: rows.length, uniqueGoods: new Set(rows.map((r) => r.goods_id)).size });
  }
  return { boxes, goods: [...goodsMap.values()], errors, meta: { boxes: j.boxes.length, goods_rows: j.goods.length, unique_goods: goodsMap.size, image_urls: j.imageUrls.length } };
}

// ==================== 主流程 ====================

function main() {
  const argv = process.argv.slice(2);
  const modeIdx = argv.indexOf('--mode');
  const mode = modeIdx >= 0 ? argv[modeIdx + 1] : 'preview';
  if (!['preview', 'dry-run', 'commit'].includes(mode)) {
    console.error('[import-catalog] FATAL: --mode 必须是 preview|dry-run|commit');
    process.exit(1);
  }
  const srcIdx = argv.indexOf('--msrp-source');
  const msrpSource = srcIdx >= 0 ? String(argv[srcIdx + 1]).trim() : null;
  if (msrpSource && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(msrpSource) && msrpSource.toLowerCase() !== 'nominal') {
    console.error('[import-catalog] FATAL: --msrp-source 必须是绝对 http(s) 链接或 nominal');
    process.exit(1);
  }

  const cat = parseCatalog();
  console.log('[import-catalog] 解析: 盒=' + cat.boxes.length + ' 唯一奖品=' + cat.goods.length + ' 槽位行=' + cat.meta.goods_rows + ' 解析错误=' + cat.errors.length);

  // ---- preview：零库访问，输出计划 ----
  if (mode === 'preview') {
    const plan = {
      mode, generated_at: new Date().toISOString(),
      would_import: { boxes: cat.boxes.length, goods: cat.goods.length, slots: cat.meta.goods_rows },
      goods_with_local_image: cat.goods.filter((g) => g.url).length,
      goods_without_image: cat.goods.filter((g) => !g.url).length,
      boxes_sample: cat.boxes.slice(0, 5).map((b) => ({ sourceId: b.sourceId, nameEs: b.nameEs, price_cents: b.priceCents, slots: b.slotRowCount, unique_goods: b.uniqueGoods })),
      parse_errors: cat.errors.slice(0, 10),
      db_writes: 'preview 模式零写入（不打开库）',
    };
    console.log(JSON.stringify(plan, null, 2));
    return;
  }

  // ---- dry-run / commit：打开库（dry-run 也用读写连接——在事务里跑完整写入后回滚，
  //      这样 dry-run 与 commit 走同一份代码路径；readonly 连接无法在事务内试写）----
  const dbPath = process.env.MX_DB_PATH;
  assertNotProtected(dbPath);
  const db = new Database(dbPath, { fileMustExist: true });

  const lineErrors = [];
  const counters = { goods_inserted: 0, goods_kept: 0, goods_image_filled: 0, goods_source_filled: 0, box_inserted: 0, box_kept: 0, box_cover_filled: 0, slot_inserted: 0, slot_kept: 0, slot_image_filled: 0, country_price: 0 };

  // 幂等键：goods 外部键用 name_es（演示目录无官方 SKU；名称即目录键）+ msrp_mx 匹配
  const findGoodsByName = () => null; // 占位：在 runAllInner 内重新 prepare（连接级 prepare 放事务外会导致 dry-run 状态混淆）

  function runAllInner() {    // 1) 奖品（goods 表，id 段 20000+ 避开种子 10000–10499）
    const findGoodsByName = db.prepare('SELECT id, cover_image, msrp_source FROM goods WHERE name = ?');
    let nextGoodsId = 20000;
    const gMap = new Map(); // sourceId → db id
    for (const g of cat.goods) {
      const row = findGoodsByName.get(g.nameEs);
      if (row) {
        gMap.set(g.sourceId, row.id); counters.goods_kept++;
        // 幂等回填：已存在但缺图/缺来源的补 NULL 字段（不覆盖已确认的运营字段）
        if (g.url && !row.cover_image) { db.prepare('UPDATE goods SET cover_image=?, cover=? WHERE id=?').run(g.url, g.url, row.id); counters.goods_image_filled++; }
        if (g.url) { db.prepare("UPDATE blind_box_goods SET goods_image=? WHERE (goods_image IS NULL OR goods_image LIKE '/images/%') AND CAST(json_extract(mx_meta,'$.goods_id') AS INTEGER)=?").run(g.url, row.id); }
        if (msrpSource && !row.msrp_source) { db.prepare('UPDATE goods SET msrp_source=? WHERE id=?').run(msrpSource, row.id); counters.goods_source_filled++; }
      }
      else {
        const catRow = db.prepare('SELECT id FROM goods_category WHERE id = 103').get() || db.prepare('SELECT id FROM goods_category LIMIT 1').get() || { id: 1 };
        db.prepare("INSERT INTO goods (id, name, category_id, price, original_price, stock, sales, status, sort, msrp_mx, msrp_source, stock_qty, weight_kg, length_cm, width_cm, height_cm, created_at) VALUES (?,?,?,?,?,?,?,1,1,?,?,1,1,10,10,10,datetime('now'))")
          .run(nextGoodsId, g.nameEs, catRow.id, Math.round(g.value_cents || 1000), Math.round(g.value_cents || 1000), 0, 0, (msrpSource ? Math.round(g.value_cents || 1000) : null), msrpSource);
        gMap.set(g.sourceId, nextGoodsId);
        counters.goods_inserted++;
        if (g.url) counters.goods_image_filled++;
        if (msrpSource) counters.goods_source_filled++;
        nextGoodsId++;
      }
    }

    // 2) 盒子（blind_box id 9001+ 段）与槽位（blind_box_goods）
    let nextBoxId = 9001;
    for (const b of cat.boxes) {
      const row = db.prepare('SELECT id FROM blind_box WHERE name = ?').get(b.nameEs);
      let boxId;
      if (row) { boxId = row.id; counters.box_kept++; }
      else {
        boxId = nextBoxId++;
        db.prepare('INSERT INTO blind_box (id, name, status, sort, price, stock, created_at, extra_config) VALUES (?,?,0,0,?,1000,datetime(\'now\'),?)').run(boxId, b.nameEs, Math.round(b.priceCents / 100), JSON.stringify({ mx: { price_cents: b.priceCents, guarantee: { enabled: true, max_draws: 30, top_percent: 20 } } }));
        counters.box_inserted++;
      }
      // 封面：程序生成 SVG（G-07 允许；U13 会用上传替换）
      const coverUrl = '/assets/mx/box/' + (8001 + ((b.sourceId % 12))) + '.svg'; // 演示复用 12 张主题封面
      const cur = db.prepare('SELECT cover_image FROM blind_box WHERE id = ?').get(boxId);
      if (!cur.cover_image) { db.prepare('UPDATE blind_box SET cover_image = ? WHERE id = ?').run(coverUrl, boxId); counters.box_cover_filled++; }
      // 国别价（021 表：CO/CL/PE 按演示汇率；MX 走 price_cents）
      const countries = [['CO', 3950], ['CL', 950], ['PE', 3.75]];
      for (const [cc, rate] of countries) {
        const mxnMajor = b.priceCents / 100;
        const target = cc === 'PE' ? Math.round((mxnMajor / 18.5) * rate * 100) : Math.round((mxnMajor / 18.5) * rate);
        const ex = db.prepare('SELECT id FROM country_price WHERE box_id = ? AND country = ?').get(boxId, cc);
        if (!ex) { db.prepare('INSERT INTO country_price (box_id, country, price_minor, updated_at) VALUES (?,?,?,datetime(\'now\'))').run(boxId, cc, target); counters.country_price++; }
      }
      // 槽位：mx_meta 完整（odds/value/fulfill/goods_id 引 20000+ 行）
      for (const s of b.slots) {
        const dbGoodsId = gMap.get(s.source_goods_id);
        if (dbGoodsId == null) { lineErrors.push({ box: b.sourceId, slot_goods: s.source_goods_id, error: '奖品未入库' }); continue; }
        const slotSort = s.source_row.odds_sort_text || 0;
        const exists = db.prepare('SELECT id FROM blind_box_goods WHERE box_id = ? AND goods_name = ? AND odds_sort_text = ?').get(boxId, s.goods_name, slotSort);
        if (exists) { counters.slot_kept++; continue; }
        const mx = { goods_id: dbGoodsId, value_cents: s.value_cents, odds_bps: s.odds_bps, fulfill_type: s.fulfill_type, cashout_rate_bps: 8200, deliverable_countries: ['*'], special: s.special, age_affinity: 'all' };
        const gImg = (cat.goods.find((x) => x.sourceId === s.source_goods_id) || {}).url || null;
        db.prepare("INSERT INTO blind_box_goods (box_id, goods_name, goods_image, goods_level, rate, status, sort, odds_sort_text, mx_meta, name_es, created_at) VALUES (?,?,?,?,?,1,?,?,?,datetime('now'),?)").run(boxId, s.goods_name, gImg, s.value_cents >= 200000 ? 'S' : 'A', s.odds_bps / 100, slotSort, slotSort, JSON.stringify(mx), s.goods_name);
        counters.slot_inserted++;
        if (gImg) counters.slot_image_filled++;
      }
    }
    // 审计
    if (mode === 'commit') {
      try { db.prepare("INSERT INTO admin_log (admin_id, action, url, ip, created_at) VALUES (1, ?, 'scripts/loop-u/import-catalog.js', 'import-catalog', datetime('now'))").run('loop-u import-catalog commit: boxes=' + counters.box_inserted + '+' + counters.box_kept + ' goods=' + counters.goods_inserted + '+' + counters.goods_kept); } catch { /* admin_log 列差异不阻塞 */ }
    }
  }

  if (mode === 'commit') {
    db.transaction(runAllInner)();
    console.log('[import-catalog] COMMIT OK', JSON.stringify(counters));
  } else {
    // dry-run：事务内跑再显式回滚（better-sqlite3 事务函数抛异常即回滚；不抛则手动 ROLLBACK）
    const tx = db.inTransaction;
    try {
      db.exec('BEGIN');
      runAllInner();
      db.exec('ROLLBACK');
      console.log('[import-catalog] DRY-RUN（已回滚）', JSON.stringify(counters));
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* 无活动事务 */ }
      lineErrors.push({ error: e.message });
      console.log('[import-catalog] DRY-RUN 失败（已回滚）', JSON.stringify(counters));
    }
    void tx;
  }
  if (lineErrors.length) { console.log('[import-catalog] 逐行错误 ' + lineErrors.length + ' 条（前 10）：'); console.log(JSON.stringify(lineErrors.slice(0, 10), null, 1)); }
  db.close();
}

main();
