// Upgrade 路由（任务卡 K08 / API-B §2.3）
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const svc = require('../services/fair/upgrade-service');

const router = express.Router();

router.post('/api/upgrade/quote', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { user_goods_id, target_goods_id } = req.body || {};
    const pricing = require('../lib/pricing');
    const country = pricing.countryOf(db, req.user.id); // E09：会员币种国别
    const targets = svc.targets(db, 0, country); // 全量候选（前端按价值过滤展示）
    const q = user_goods_id && target_goods_id ? svc.quote(db, Number(user_goods_id), req.user.id, Number(target_goods_id), country) : null;
    return res.json({ code: 200, msg: 'success', data: { targets, quote: q } });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[upgrade/quote]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.post('/api/upgrade/roll', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { user_goods_id, target_goods_id, client_seed } = req.body || {};
    const pricing = require('../lib/pricing');
    const r = svc.roll(db, req.user.id, Number(user_goods_id), Number(target_goods_id), String(client_seed || 'up-' + Math.random()), pricing.countryOf(db, req.user.id));
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[upgrade/roll]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
