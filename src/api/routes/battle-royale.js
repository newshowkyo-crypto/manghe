// 大逃杀 BR 路由（任务卡 K15 / API-B §2.9）
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const adminAuth = require('../middleware/admin-auth').adminAuth;
const br = require('../services/fair/br-engine');

const router = express.Router();

router.get('/api/br/list', (req, res) => {
  const db = getDB();
  const status = req.query.status || 'enrolling';
  const rows = db.prepare('SELECT room_id, box_id, n_players, entry_fee_cents, pool_cents, status FROM mx_br_room WHERE status = ? ORDER BY id DESC LIMIT 50').all(String(status));
  return res.json({ code: 200, msg: 'success', data: { rooms: rows.map((r) => ({ ...r, joined: db.prepare('SELECT count(*) c FROM mx_br_entry WHERE room_id = ?').get(r.room_id).c })) } });
});

router.post('/api/br/create', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const pricing = require('../lib/pricing');
    const r = br.createRoom(db, req.user.id, Number((req.body || {}).box_id) || 8001, Number((req.body || {}).n) || 8, pricing.countryOf(db, req.user.id)); // E09 房间币种锁
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[br/create]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.post('/api/br/join', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const r = br.joinRoom(db, req.user.id, String((req.body || {}).room_id || ''));
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[br/join]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// 逐轮推进（满员后由前端/定时触发；服务端幂等）
router.post('/api/br/:id/round', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const r = br.playRound(db, String(req.params.id));
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[br/round]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.get('/api/br/:id/state', authMiddleware, (req, res) => {
  const db = getDB();
  const st = br.state(db, String(req.params.id));
  if (!st) return res.json({ code: 404, msg: 'Sala no encontrada', data: null });
  return res.json({ code: 200, msg: 'success', data: st });
});

router.get('/api/br/:id/spectate', (req, res) => {
  const db = getDB();
  const st = br.state(db, String(req.params.id));
  if (!st) return res.json({ code: 404, msg: 'Sala no encontrada', data: null });
  return res.json({ code: 200, msg: 'success', data: { ...st, spectate: true, join_cta: st.status === 'enrolling' } });
});

router.get('/admin/br/config', adminAuth, (req, res) => {
  const db = getDB();
  const rows = db.prepare('SELECT * FROM mx_br_room ORDER BY id DESC LIMIT 50').all();
  return res.json({ code: 200, msg: 'success', data: { rooms: rows } });
});

// ==================== 周末生存赛（任务卡 K17 / M22-E）====================
const tournament = require('../lib/tournament');

router.get('/api/br/tournament', authMiddleware, (req, res) => {
  const db = getDB();
  return res.json({ code: 200, msg: 'success', data: tournament.info(db) });
});

router.post('/api/br/tournament/enroll', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const r = tournament.enroll(db, req.user.id, Number((req.body || {}).box_id) || 8001);
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[trn/enroll]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.post('/admin/br/tournament/champion-prize', adminAuth, (req, res) => {
  try {
    const db = getDB();
    const r = tournament.grantChampionPrize(db, String((req.body || {}).room_id || ''), Number((req.body || {}).hero_goods_bg_id) || 0);
    return res.json({ code: 200, msg: 'success', data: { granted_id: r } });
  } catch (e) {
    console.error('[trn/champ]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
