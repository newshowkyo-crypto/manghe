/**
 * 地址管理路由
 * 从 member-ext.js 中分离出来，避免路由冲突
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// 地址列表
router.get('/list', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const addresses = db.prepare('SELECT * FROM member_address WHERE member_id = ? ORDER BY is_default DESC, id DESC').all(memberId);
  res.json({ code: 200, msg: 'success', data: addresses });
});

// 地址详情
router.get('/detail/:id', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const address = db.prepare('SELECT * FROM member_address WHERE id = ? AND member_id = ?').get(req.params.id, memberId);
  if (!address) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  res.json({ code: 200, msg: 'success', data: address });
});

// 创建地址
router.post('/create', (req, res) => {
  const memberId = req.user.id;
  const { name, phone, province, city, district, detail, is_default } = req.body;
  const db = getDB();
  
  if (!name || !phone || !detail) {
    return res.json({ code: 400, msg: '收货人、手机号、详细地址不能为空', data: null });
  }
  
  const result = db.prepare(`
    INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(memberId, name, phone, province, city, district, detail, is_default || 0);
  
  res.json({ code: 200, msg: '创建成功', data: { id: result.lastInsertRowid } });
});

// 更新地址
router.put('/update/:id', (req, res) => {
  const memberId = req.user.id;
  const { name, phone, province, city, district, detail, is_default } = req.body;
  const db = getDB();
  
  if (!name || !phone || !detail) {
    return res.json({ code: 400, msg: '收货人、手机号、详细地址不能为空', data: null });
  }
  
  const result = db.prepare(`
    UPDATE member_address SET consignee = ?, mobile = ?, province = ?, city = ?, district = ?, detail = ?, is_default = ?
    WHERE id = ? AND member_id = ?
  `).run(name, phone, province, city, district, detail, is_default || 0, req.params.id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  
  res.json({ code: 200, msg: '更新成功', data: null });
});

// 删除地址
router.delete('/delete/:id', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  
  const result = db.prepare('DELETE FROM member_address WHERE id = ? AND member_id = ?').run(req.params.id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  
  res.json({ code: 200, msg: '删除成功', data: null });
});

module.exports = router;
