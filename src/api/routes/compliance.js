/**
 * 原版 H5 compliance 路由
 * 覆盖 compliance 组静态解析补充端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 年龄确认 ====================
router.post('/age_confirm', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  
  db.prepare('UPDATE member SET age_confirmed = 1 WHERE id = ?').run(memberId);
  
  res.json({ code: 200, msg: '确认成功', data: null });
});

module.exports = router;
