// Battles 路由（任务卡 K07 / API-B §2.2；K09 PVP 复用）
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const battleService = require('../services/fair/battle-service');

const router = express.Router();

router.post('/api/battle/create', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { box_id, rounds } = req.body || {};
    const r = battleService.createRoom(db, req.user.id, Number(box_id), Number(rounds) || 3);
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[battle/create]', e.message);
    return res.json({ code: 500, msg: '服务器内部错误', data: null });
  }
});

router.post('/api/battle/join', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const r = battleService.joinRoom(db, req.user.id, String((req.body || {}).room_id || ''));
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[battle/join]', e.message);
    return res.json({ code: 500, msg: '服务器内部错误', data: null });
  }
});

router.get('/api/battle/:id', authMiddleware, (req, res) => {
  const db = getDB();
  const state = battleService.roomState(db, req.params.id);
  if (!state) return res.json({ code: 404, msg: '房间不存在', data: null });
  return res.json({ code: 200, msg: 'success', data: state });
});

module.exports = router;
