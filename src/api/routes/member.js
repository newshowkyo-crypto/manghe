const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// 获取用户资产（LOOP-K N02 / G-01：四个冻结字段恒返回 0，字段名保留以不破坏调用方）
router.get('/balance', (req, res) => {
  const db = getDB();
  const user = db.prepare(`
    SELECT balance, freeze_balance, integral, commission_income, currency_code
    FROM member WHERE id = ?
  `).get(req.user.id);

  const data = user ? { ...user, currency: user.currency_code || 'CNY', amount_unit: 'minor' } : null;
  if (data) { data.balance = 0; data.freeze_balance = 0; data.integral = 0; data.commission_income = 0; }
  res.json({ code: 200, data });
});

// 资金记录
router.get('/money_log', (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  
  const db = getDB();
  const logs = db.prepare(`
    SELECT * FROM money_log
    WHERE member_id = ?
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).all(req.user.id, limit, offset);
  
  const total = db.prepare('SELECT COUNT(*) as count FROM money_log WHERE member_id = ?')
    .get(req.user.id).count;
  
  res.json({
    code: 200,
    data: {
      list: logs,
      total,
      page: parseInt(page),
      limit: parseInt(limit)
    }
  });
});

// 提现（已废弃，使用 member-ext.js 中的版本）
// 此路由仅作为兼容，实际提现逻辑在 member-ext.js 中实现

// 邀请记录
router.get('/invite/record', (req, res) => {
  const db = getDB();
  const list = db.prepare(`
    SELECT m.id, m.mobile, m.nickname, m.created_at,
           COALESCE(p.earn_amount, 0) as earn_amount
    FROM member m
    LEFT JOIN popularize_log p ON p.invitee_id = m.id
    WHERE m.inviter_id = ?
    ORDER BY m.created_at DESC
  `).all(req.user.id);
  
  res.json({ code: 200, data: { list } });
});

module.exports = router;
