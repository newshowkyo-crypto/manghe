// admin 活动后台（任务卡 J29 / API规格 §8 + §12）
// /admin/campaign/*：列表 / 配置编辑 / 启停 / 参与报表（FirstOpen 关联）/ CSV 导出
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const engine = require('../lib/campaign-engine');

const router = express.Router();

router.get('/campaign/list', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const rows = db.prepare('SELECT * FROM campaign_config ORDER BY category, key').all();
  const data = rows.map((r) => {
    let cfg = {};
    try { cfg = JSON.parse(r.config || '{}'); } catch { cfg = {}; }
    const participants = db.prepare('SELECT count(*) c FROM campaign_participation WHERE config_key = ?').get(r.key).c;
    const granted = db.prepare('SELECT COALESCE(SUM(amount),0) s FROM campaign_reward_log WHERE config_key = ?').get(r.key).s;
    const budgetPct = r.budget_total > 0 ? Math.round((r.budget_used / r.budget_total) * 100) : null;
    return {
      key: r.key, name: r.name, category: r.category, enabled: !!r.enabled,
      config: cfg, budget_total: r.budget_total, budget_used: r.budget_used, budget_pct: budgetPct,
      participants, granted_mx: granted,
      first_open_count: db.prepare(`SELECT count(*) c FROM campaign_participation p
        JOIN fair_open_record f ON f.member_id = p.member_id WHERE p.config_key = ?`).get(r.key).c,
    };
  });
  return res.json({ code: 200, msg: 'success', data: { campaigns: data } });
});

router.post('/campaign/update', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { key, enabled, config_patch } = req.body || {};
  if (!key || !engine.getConfig(db, key)) return res.json({ code: 404, msg: 'La promoción no existe.', data: null });
  const updated = engine.setConfig(db, key, { enabled, config: config_patch });
  return res.json({ code: 200, msg: 'success', data: updated });
});

router.get('/campaign/report.csv', adminAuth, requirePermission('export'), audit('export'), (req, res) => {
  const db = getDB();
  const rows = db.prepare(`SELECT config_key, count(*) participants, COALESCE(SUM(amount),0) granted
    FROM campaign_reward_log GROUP BY config_key`).all();
  const csv = ['config_key,participants,granted_mx']
    .concat(rows.map((r) => `${r.config_key},${r.participants},${r.granted}`)).join('\n');
  res.set('Content-Type', 'text/csv');
  res.set('Content-Disposition', 'attachment; filename="campaign_report.csv"');
  return res.send(csv);
});

module.exports = router;
