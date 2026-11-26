// 推送订阅（任务卡 K11 / B07）
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const pushSvc = require('../services/push');

const router = express.Router();

router.get('/api/push/vapid-key', (req, res) => {
  const v = pushSvc.getVapid();
  return res.json({ code: 200, msg: 'success', data: { public_key: v.publicKey || null, mock: pushSvc.mockMode() } });
});

router.post('/api/push/subscribe', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { endpoint, keys } = req.body || {};
    if (!endpoint || !keys) return res.json({ code: 400, msg: 'endpoint/keys son obligatorios.', data: null });
    db.prepare(`INSERT INTO push_subscription (member_id, endpoint, keys_json, created_at)
                VALUES (?, ?, ?, datetime('now'))
                ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, keys_json = excluded.keys_json`)
      .run(req.user.id, endpoint, JSON.stringify(keys));
    return res.json({ code: 200, msg: 'success', data: { subscribed: true } });
  } catch (e) {
    console.error('[push/subscribe]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
