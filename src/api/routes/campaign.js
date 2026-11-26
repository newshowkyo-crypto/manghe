// 用户侧活动路由（任务卡 J27）：GET /api/campaign/list + POST /api/campaign/join
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const campaigns = require('../lib/campaigns');
const engine = require('../lib/campaign-engine');

const router = express.Router();

router.get('/api/campaign/list', authMiddleware, (req, res) => {
  const db = getDB();
  return res.json({ code: 200, msg: 'success', data: { campaigns: campaigns.listForUser(db, req.user.id) } });
});

router.post('/api/campaign/join', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { key, device_fp, dwell_seconds } = req.body || {};
    const mod = campaigns.modules[key];
    if (!mod || typeof mod.handler !== 'function') return res.json({ code: 404, msg: 'La promoción no existe.', data: null });
    if (!mod.joinable) return res.json({ code: 422, msg: 'ERR_NOT_JOINABLE: esta promoción se activa automáticamente por eventos', data: null });
    mod.handler({ db, memberId: req.user.id, deviceFp: device_fp || null, dwellSeconds: dwell_seconds })
      .then((r) => res.json({ code: 200, msg: 'success', data: r }))
      .catch((e) => {
        if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
        console.error('[campaign/join]', e.message);
        res.json({ code: 500, msg: 'Error interno del servidor', data: null });
      });
  } catch (e) {
    console.error('[campaign/join]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});


// ==================== v2 D 节扩展端点（任务卡 J28）====================
router.post('/api/campaign/signin', authMiddleware, (req, res) => {
  const db = getDB();
  campaigns.modules.signin_ladder.handler({ db, memberId: req.user.id })
    .then((r) => res.json({ code: 200, msg: 'success', data: r }))
    .catch((e) => { console.error('[signin]', e.message); res.json({ code: 500, msg: 'Error interno del servidor', data: null }); });
});

router.post('/api/campaign/box_rain/claim', authMiddleware, (req, res) => {
  const db = getDB();
  campaigns.modules.box_rain.claim({ db, memberId: req.user.id })
    .then((r) => res.json({ code: 200, msg: 'success', data: r }))
    .catch((e) => { console.error('[box_rain]', e.message); res.json({ code: 500, msg: 'Error interno del servidor', data: null }); });
});

router.get('/api/campaign/leaderboard', authMiddleware, (req, res) => {
  const db = getDB();
  try {
    return res.json({ code: 200, msg: 'success', data: { top: campaigns.leaderboard(db) } });
  } catch (e) { // 轮询型全局接口：异常不得抛成裸 500（sanitizeError 的中文 msg 会直弹用户）
    console.error('[campaign/leaderboard]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.get('/api/campaign/paid_today', authMiddleware, (req, res) => {
  const db = getDB();
  return res.json({ code: 200, msg: 'success', data: campaigns.paidToday(db) });
});

router.get('/api/campaign/invite_summary', authMiddleware, (req, res) => {
  const db = getDB();
  return res.json({ code: 200, msg: 'success', data: campaigns.inviteSummary(db, req.user.id) });
});

router.get('/api/campaign/double_hours', authMiddleware, (req, res) => {
  const db = getDB();
  const cfg = engine.getConfig(db, 'double_hours');
  const active = cfg && cfg.enabled ? campaigns.modules.double_hours.inSlot(cfg, new Date()) : false;
  return res.json({ code: 200, msg: 'success', data: { enabled: !!(cfg && cfg.enabled), active, slots: cfg ? (cfg.config.slots || []) : [] } });
});

router.get('/api/campaign/box_rain/schedule', authMiddleware, (req, res) => {
  const db = getDB();
  return res.json({ code: 200, msg: 'success', data: campaigns.modules.box_rain.schedule(db) });
});

router.get('/api/campaign/flash/status', authMiddleware, (req, res) => {
  const db = getDB();
  try {
    const flash = require('../lib/campaigns/flash-window');
    const cfg = require('../lib/campaign-engine').getConfig(db, 'flash_boost');
    // 修复：activeWindow(db, now) 此前漏传 db（把 Date 当 db 用 → db.prepare is not a function → 每次 500）
    const a = flash.activeWindow(db, new Date());
    return res.json({ code: 200, msg: 'success', data: { enabled: !!(cfg && cfg.enabled), today_count: flash.dayWindows(db, new Date().toISOString().slice(0, 10)).length, ...a } });
  } catch (e) {
    console.error('[campaign/flash/status]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
