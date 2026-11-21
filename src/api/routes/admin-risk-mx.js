// admin 风控 MX（任务卡 K13 / B03+M10）
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const risk = require('../lib/risk-rules');
const agency = require('../lib/agency');

const router = express.Router();

router.get('/risk/rules', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: { thresholds: risk.thresholds(getDB()) } });
});

router.post('/risk/rules', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const next = risk.thresholds(db);
  const merged = { ...next, ...(req.body || {}) };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('risk_rules', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(JSON.stringify(merged));
  return res.json({ code: 200, msg: 'success', data: { thresholds: merged } });
});

router.get('/risk/alerts', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const rows = db.prepare('SELECT * FROM risk_alert WHERE is_read = 0 ORDER BY id DESC LIMIT 100').all();
  return res.json({ code: 200, msg: 'success', data: { alerts: rows } });
});

router.post('/agency/unlock-due', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const r = agency.unlockDue(getDB());
  return res.json({ code: 200, msg: 'success', data: r });
});

module.exports = router;
