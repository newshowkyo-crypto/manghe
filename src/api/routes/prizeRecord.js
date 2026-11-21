/**
 * 原版 H5 prizeRecord 路由
 * 覆盖 prizeRecord 组全部 1 个端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 最新奖品记录 ====================
router.get('/get_latest_prize_records', (req, res) => {
  const db = getDB();
  
  const records = db.prepare(`
    SELECT pr.*, m.nickname, m.avatar, b.name as box_name
    FROM prize_record pr
    LEFT JOIN member m ON pr.member_id = m.id
    LEFT JOIN blind_box b ON pr.box_id = b.id
    ORDER BY pr.id DESC LIMIT 20
  `).all();
  
  res.json({ code: 200, msg: 'success', data: records });
});

module.exports = router;
