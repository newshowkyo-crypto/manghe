const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// 商品分类
router.get('/categories', (req, res) => {
  const db = getDB();
  const list = db.prepare(`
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
  
  const list = db.prepare(sql).all(...params);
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
  const rows = db.prepare(`
    SELECT bg.box_id, b.name AS box_name, bg.mx_meta, bg.goods_level
    FROM blind_box_goods bg
    JOIN blind_box b ON b.id = bg.box_id
    WHERE bg.status = 1 AND bg.box_id >= 8001 AND b.status = 1
    ORDER BY bg.box_id ASC
  `).all();
  const boxes = [];
  for (const row of rows) {
    let mx;
    try { mx = JSON.parse(row.mx_meta); } catch { continue; }
    if (Number(mx.goods_id) !== goodsId) continue;
    boxes.push({ box_id: row.box_id, box_name: row.box_name, odds_bps: Number(mx.odds_bps) || 0, value_cents: Number(mx.value_cents) || 0, goods_level: row.goods_level });
  }
  if (!boxes.length) return res.json({ code: 404, msg: 'Premio no encontrado', data: null });
  return res.json({ code: 200, data: { goods: { id: goods.id, name: goods.name, cover: goods.cover_image || goods.cover, msrp_mx: require('../lib/msrp-source').publicMsrp(db, goodsId), fulfill_type: goods.fulfill_type ?? null }, boxes } });
});

module.exports = router;
