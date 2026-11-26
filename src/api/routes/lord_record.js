/**
 * 原版 H5 lord_record 路由
 * 覆盖 lord_record 组静态解析补充端点
 * R6-B01: GET 端点公开访问
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 霸主记录列表 ====================
router.get('/list', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const db = getDB();
  
  const list = db.prepare(`
    SELECT lr.*, m.nickname, m.avatar
    FROM lord_record lr
    LEFT JOIN member m ON lr.member_id = m.id
    ORDER BY lr.id DESC LIMIT ? OFFSET ?
  `).all(limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: list });
});

module.exports = router;
