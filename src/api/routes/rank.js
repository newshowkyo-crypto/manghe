/**
 * 原版 H5 Rank 路由
 * 覆盖 Rank 组全部 1 个端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 排行榜信息 ====================
router.get('/get_rank_info', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const { interval = 'daily', uid } = req.query;
  const db = getDB();
  
  let ranks;
  if (interval === 'daily') {
    ranks = db.prepare(`
      SELECT m.id, m.nickname, m.avatar, COALESCE(SUM(ml.amount), 0) as total
      FROM member m
      LEFT JOIN money_log ml ON m.id = ml.member_id AND ml.created_at LIKE date('now') || '%'
      GROUP BY m.id
      ORDER BY total DESC
      LIMIT 20
    `).all();
  } else {
    ranks = db.prepare(`
      SELECT m.id, m.nickname, m.avatar, COALESCE(SUM(ml.amount), 0) as total
      FROM member m
      LEFT JOIN money_log ml ON m.id = ml.member_id
      GROUP BY m.id
      ORDER BY total DESC
      LIMIT 20
    `).all();
  }
  
  res.json({ code: 200, msg: 'success', data: ranks });
});

// ==================== 额外端点 ====================
router.get('/get_rank_prize_info', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  const prizes = db.prepare('SELECT * FROM rank_prize_log ORDER BY id DESC LIMIT 10').all();
  res.json({ code: 200, msg: 'success', data: prizes });
});

module.exports = router;
