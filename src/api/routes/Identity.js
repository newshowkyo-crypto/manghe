/**
 * 原版 H5 Identity 路由
 * 覆盖 Identity 组静态解析补充端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 身份验证 ====================
router.post('/verify', (req, res) => {
  const memberId = req.user.id;
  const { real_name, id_card } = req.body;
  const db = getDB();
  
  db.prepare('UPDATE member SET real_name = ?, id_card = ?, is_real_name = 1 WHERE id = ?').run(real_name, id_card, memberId);
  
  res.json({ code: 200, msg: '认证成功', data: null });
});

module.exports = router;
