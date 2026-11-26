// admin 素材生成（任务卡 K12 / M20+M22 素材位）
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const creative = require('../services/creative-templates');
const { buildZip } = require('../lib/zip-lite');

const router = express.Router();

router.get('/creative/sizes', adminAuth, requirePermission('list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: { sizes: creative.SIZES.map((s) => s.name), templates: ['t1', 't2', 't3', 'br_eliminated', 'br_survivor', 'br_pot'] } });
});

router.post('/creative/generate', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  try {
    const db = getDB();
    const { campaign_key, template, sizes } = req.body || {};
    const entries = creative.generate(db, campaign_key || 'general', template || 't1', sizes);
    const zip = buildZip(entries);
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="creative_${template}_${Date.now().toString(36)}.zip"`);
    return res.send(zip);
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[creative/generate]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
