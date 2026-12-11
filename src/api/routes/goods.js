const express = require('express');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');

const router = express.Router();

// 预编译语句复用（上线前性能优化）：better-sqlite3 的 prepare 是真的编译 SQL，CPU 剖析里 prepare 自身约占 19%。
// 按「连接 → SQL 文本」缓存语句；连接关掉重开后是另一个对象，旧缓存自然失效。
// 只对真实的 better-sqlite3 连接生效（测试里的桩对象仍每次直接 prepare，行为不变）；只用于 SQL 文本固定的语句。
const stmtCache = new WeakMap();
function prepared(db, sql) {
  if (!(db instanceof Database)) return db.prepare(sql);
  let bySql = stmtCache.get(db);
  if (!bySql) { bySql = new Map(); stmtCache.set(db, bySql); }
  let stmt = bySql.get(sql);
  if (!stmt) { stmt = db.prepare(sql); bySql.set(sql, stmt); }
  return stmt;
}

// 在售槽位：/boxes/:id 与 /on_sale 共用同一条语句，保证两处口径一致
const ON_SALE_SLOTS_SQL = `
    SELECT bg.box_id, b.name AS box_name, bg.mx_meta, bg.goods_level
    FROM blind_box_goods bg
    JOIN blind_box b ON b.id = bg.box_id
    WHERE bg.status = 1 AND bg.box_id >= 8001 AND b.status = 1
    ORDER BY bg.box_id ASC
  `;

// 商品分类
router.get('/categories', (req, res) => {
  const db = getDB();
  const list = prepared(db, `
    SELECT * FROM goods_category WHERE status = 1 ORDER BY sort DESC
  `).all();
  
  res.json({ code: 200, data: { list } });
});

// 商品列表
router.get('/list', (req, res) => {
  const { category_id, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  
  const db = getDB();
  let sql = 'SELECT *, COALESCE(cover_image, cover) AS cover FROM goods WHERE status = 1';
  const params = [];
  
  if (category_id) {
    sql += ' AND category_id = ?';
    params.push(category_id);
  }
  
  sql += ' ORDER BY sort DESC, id DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  
  const list = prepared(db, sql).all(...params);
  // N47（红线 14/G-14）：橱窗的参考价只对有合法来源的奖品可见——无来源的行 msrp_mx 置 null（列缺失时整列置 null，不抛错）
  try {
    const msrpLib = require('../lib/msrp-source');
    const map = msrpLib.sourcesForGoods(db, list.map((g) => g.id));
    for (const g of list) {
      const m = map.get(Number(g.id));
      g.msrp_mx = m && m.source && Number(m.msrp_mx) > 0 ? m.msrp_mx : null;
    }
  } catch { for (const g of list) g.msrp_mx = null; }

  res.json({ code: 200, data: { list } });
});

// 商品详情
router.get('/detail/:id', (req, res) => {
  const db = getDB();
  const goods = db.prepare('SELECT * FROM goods WHERE id = ? AND status = 1').get(req.params.id);

  if (!goods) {
    return res.json({ code: 404, msg: 'El producto no existe.' });
  }

  res.json({ code: 200, data: goods });
});

// 奖品 → 盒子反查（LOOP-K N04 / G-10：商店橱窗的「所在盒子与概率」；游客可访问，无鉴权）
router.get('/boxes/:id', (req, res) => {
  const db = getDB();
  const goodsId = Number(req.params.id);
  const goods = db.prepare('SELECT id, name, cover, cover_image, msrp_mx, fulfill_type FROM goods WHERE id = ?').get(goodsId);
  if (!goods) return res.json({ code: 404, msg: 'Premio no encontrado', data: null });
  // 在售口径与 /api/fair/list 一致：槽位 status=1、盒子 id>=8001、status=1、带 extra_config.mx.price_cents
  const rows = prepared(db, ON_SALE_SLOTS_SQL).all();
  const boxes = [];
  for (const row of rows) {
    let mx;
    try { mx = JSON.parse(row.mx_meta); } catch { continue; }
    if (!mx || typeof mx !== 'object') continue;
    if (Number(mx.goods_id) !== goodsId) continue;
    boxes.push({ box_id: row.box_id, box_name: row.box_name, odds_bps: Number(mx.odds_bps) || 0, value_cents: Number(mx.value_cents) || 0, goods_level: row.goods_level });
  }
  if (!boxes.length) return res.json({ code: 404, msg: 'Premio no encontrado', data: null });
  return res.json({ code: 200, data: { goods: { id: goods.id, name: goods.name, cover: goods.cover_image || goods.cover, msrp_mx: require('../lib/msrp-source').publicMsrp(db, goodsId), fulfill_type: goods.fulfill_type ?? null }, boxes } });
});

// 奖品在售批量查询（上线前性能优化；游客可访问，无鉴权）
// 商店橱窗此前对每个奖品各发一次 /boxes/:id（500 个奖品 = 500 次请求，生产限流每 IP 每分钟 100 次，这一页会被限流打坏）。
// 一次给出「哪些奖品至少出现在一个在售盒子里」，口径与 /boxes/:id 完全一致：同一条在售槽位语句 + 奖品须存在（不按奖品状态过滤）。
//   GET /api/goods/on_sale?ids=1,2,3  → { code: 200, data: { on_sale: [1, 3] } }（只含在售的 id，升序）
//   ids 缺失 / 为空 / 含非数字 / 超过 500 个 → code 400
router.get('/on_sale', (req, res) => {
  const db = getDB();
  const raw = req.query.ids;
  if (typeof raw !== 'string' || !raw.trim()) {
    return res.json({ code: 400, msg: 'ERR_BAD_REQUEST: ids es requerido (ids de premio separados por coma, hasta 500)', data: null });
  }
  const parts = raw.split(',').map((s) => s.trim());
  if (parts.length > 500 || !parts.every((s) => /^\d{1,15}$/.test(s))) {
    return res.json({ code: 400, msg: 'ERR_BAD_REQUEST: ids invalidos (1 a 500 ids numericos separados por coma)', data: null });
  }
  const ids = [...new Set(parts.map(Number))];
  // 与 /boxes/:id 一样不按奖品状态过滤，只要求奖品存在；用 json_each 绑定参数，语句文本固定才能复用预编译语句
  const exists = new Set(prepared(db, 'SELECT id FROM goods WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids)).map((r) => Number(r.id)));
  const onSale = new Set();
  for (const row of prepared(db, ON_SALE_SLOTS_SQL).all()) {
    let mx;
    try { mx = JSON.parse(row.mx_meta); } catch { continue; }
    if (!mx || typeof mx !== 'object') continue;
    const id = Number(mx.goods_id);
    if (exists.has(id)) onSale.add(id);
  }
  return res.json({ code: 200, data: { on_sale: [...onSale].sort((a, b) => a - b) } });
});

module.exports = router;
