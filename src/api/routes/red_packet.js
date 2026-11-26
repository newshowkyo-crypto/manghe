/**
 * 原版 H5 red_packet 路由
 * LOOP-K N02：use_code/claim 写冻结字段已关停（G-22）；列表类查询保留
 */
const express = require('express');
const { getDB } = require('../lib/db');
const operations = require('../lib/operations');

const router = express.Router();

operations.ensureSchema(getDB());

// ==================== 红包列表 ====================
router.get('/list', (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const db = getDB();
  const packets = db.prepare('SELECT * FROM red_packet WHERE status = 1 ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(limit, (page - 1) * limit);
  res.json({ code: 200, msg: 'success', data: packets });
});

// ==================== 红包信息 ====================
router.get('/get_info', (req, res) => {
  const { code } = req.query;
  const db = getDB();
  
  const packet = db.prepare('SELECT * FROM red_packet WHERE code = ?').get(code);
  if (!packet) {
    return res.json({ code: 404, msg: 'El sobre rojo no existe.', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: packet });
});

// ==================== 红包日志 ====================
router.get('/get_log', (req, res) => {
  const memberId = req.user.id;
  const { code } = req.query;
  const db = getDB();
  
  const logs = db.prepare('SELECT * FROM red_packet_claim_log WHERE member_id = ? AND code = ?').all(memberId, code);
  res.json({ code: 200, msg: 'success', data: logs });
});

// ==================== 使用红包码 ====================
router.post('/use_code', require('../lib/feature-retired').featureRetired); // LOOP-K N02：红包奖励写冻结字段，G-22 关停
router.post('/claim', require('../lib/feature-retired').featureRetired); // LOOP-K N02：红包奖励写冻结字段，G-22 关停

module.exports = router;
