/**
 * 原版 H5 complaint_api 路由
 * 覆盖 complaint_api 组全部 4 个端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 投诉详情 ====================
// R22-P1-01: 补归属校验。原实现仅按 id 查询，已登录用户可遍历读取他人投诉
// （含 content/images 等敏感信息），属水平越权（IDOR）。
router.get('/detail', (req, res) => {
  const { id } = req.query;
  const db = getDB();

  const complaintId = Number(id);
  if (!Number.isInteger(complaintId) || complaintId < 1) {
    return res.json({ code: 400, msg: 'ID de queja no válido.', data: null });
  }

  const complaint = db.prepare('SELECT * FROM complaint WHERE id = ? AND member_id = ?')
    .get(complaintId, req.user.id);
  if (!complaint) {
    return res.json({ code: 404, msg: 'La queja no existe.', data: null });
  }

  res.json({ code: 200, msg: 'success', data: complaint });
});

// ==================== 投诉配置 ====================
router.get('/get_complaint_config', (req, res) => {
  const db = getDB();
  
  const reasons = db.prepare('SELECT * FROM complaint_reason WHERE status = 1').all();
  res.json({ code: 200, msg: 'success', data: reasons });
});

// ==================== 我的投诉列表 ====================
router.get('/my_list', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 20 } = req.query;
  const db = getDB();
  
  const list = db.prepare('SELECT * FROM complaint WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: list });
});

// ==================== 可投诉订单列表 ====================
// R22-P2-01: 移除重复注册（原文件同一函数注册两次，Express 只保留第一个，
// 第二个是死代码且误导维护者）。
router.get('/order_list', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 100 } = req.query;
  const db = getDB();
  
  const list = db.prepare('SELECT * FROM blind_box_order WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: list });
});

// ==================== 额外端点 ====================
router.post('/cancel', (req, res) => {
  const memberId = req.user.id;
  const { id } = req.body;
  const db = getDB();
  
  const result = db.prepare('UPDATE complaint SET status = 3 WHERE id = ? AND member_id = ?').run(id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: 'La queja no existe.', data: null });
  }
  
  res.json({ code: 200, msg: 'Cancelado correctamente.', data: null });
});

router.post('/send_message', (req, res) => {
  const memberId = req.user.id;
  const { complaint_id, content } = req.body;
  const db = getDB();
  
  db.prepare('INSERT INTO complaint_message (complaint_id, member_id, content, created_at) VALUES (?, ?, ?, datetime(\'now\'))')
    .run(complaint_id, memberId, content);
  
  res.json({ code: 200, msg: 'Enviado correctamente.', data: null });
});

// R4-P1-06: complaint 表使用 order_no, type，不是 order_id, reason_id
// order_no 可选：意见反馈不一定针对某个订单（前台表单本来就不带订单号，此前必然 400）；带了就照旧校验归属。
// images 只收本站上传接口返回的地址（/uploads/…），最多 3 张，存 JSON 数组。
router.post('/submit', (req, res) => {
  const memberId = req.user.id;
  const { order_no, type, content, images } = req.body;
  const db = getDB();
  
  if (!type || !content) {
    return res.json({ code: 400, msg: 'Completa todos los datos.', data: null });
  }
  
  // 验证订单归属
  const order = db.prepare('SELECT id FROM blind_box_order WHERE order_no = ? AND member_id = ?').get(order_no, memberId);
  if (order_no && !order) {
    return res.json({ code: 404, msg: 'El pedido no existe.', data: null });
  }
  
  const urls = (Array.isArray(images) ? images : []).filter((u) => typeof u === 'string' && /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 3);
  const result = db.prepare(`
    INSERT INTO complaint (member_id, order_no, type, content, images, status, created_at)
    VALUES (?, ?, ?, ?, ?, 0, datetime(\'now\'))
  `).run(memberId, order_no || null, String(type).slice(0, 50), String(content).slice(0, 500), urls.length ? JSON.stringify(urls) : '');
  
  res.json({ code: 200, msg: 'Enviado correctamente.', data: { id: result.lastInsertRowid } });
});

module.exports = router;
