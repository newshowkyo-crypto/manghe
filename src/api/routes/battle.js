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
    const pricing = require('../lib/pricing');
    const r = battleService.createRoom(db, req.user.id, Number(box_id), Number(rounds) || 3, pricing.countryOf(db, req.user.id)); // E09 房间币种锁
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[battle/create]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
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
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.get('/api/battle/:id', authMiddleware, (req, res) => {
  const db = getDB();
  const state = battleService.roomState(db, req.params.id);
  if (!state) return res.json({ code: 404, msg: 'Sala no encontrada', data: null });
  return res.json({ code: 200, msg: 'success', data: state });
});

// ==================== PVP 拆红包（任务卡 K09 / M19#7）====================
const pvp = require('../services/fair/pvp');

router.post('/api/battle/pvp/create', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const pricing = require('../lib/pricing');
    const r = pvp.createRoom(db, req.user.id, Number((req.body || {}).box_id) || 8009, pricing.countryOf(db, req.user.id));
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[pvp/create]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.post('/api/battle/pvp/join', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const r = pvp.joinRoom(db, req.user.id, String((req.body || {}).room_id || ''));
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[pvp/join]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
