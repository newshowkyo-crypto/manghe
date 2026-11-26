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

// LOOP-K N02（G-22）：/api/prizeRecord 前缀下的进阶兑换同样退役（写冻结字段）——
// 该前缀挂载的是本文件（无 advanced_exchange），补 410 以保证该路径在任何挂载形态下都不是活路由
router.post('/advanced_exchange', require('../lib/feature-retired').featureRetired);
// LOOP-K N04（G-11）：/api/prizeRecord 前缀下的仓库页上游入口同样退役（与 routes/prize_record.js 的处置一致）
router.post('/apply_deliver', require('../lib/feature-retired').featureRetired);
router.post('/prize_give', require('../lib/feature-retired').featureRetired);
router.get('/prize_give_log', require('../lib/feature-retired').featureRetired);
router.post('/move_to_safe_box', require('../lib/feature-retired').featureRetired);
router.post('/move_out_safe_box', require('../lib/feature-retired').featureRetired);

module.exports = router;
