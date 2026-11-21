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
  let sql = 'SELECT * FROM goods WHERE status = 1';
  const params = [];
  
  if (category_id) {
    sql += ' AND category_id = ?';
    params.push(category_id);
  }
  
  sql += ' ORDER BY sort DESC, id DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  
  const list = db.prepare(sql).all(...params);
  
  res.json({ code: 200, data: { list } });
});

// 商品详情
router.get('/detail/:id', (req, res) => {
  const db = getDB();
  const goods = db.prepare('SELECT * FROM goods WHERE id = ? AND status = 1').get(req.params.id);
  
  if (!goods) {
    return res.json({ code: 404, msg: '商品不存在' });
  }
  
  res.json({ code: 200, data: goods });
});

module.exports = router;
