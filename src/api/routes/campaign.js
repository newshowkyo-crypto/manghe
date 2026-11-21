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
    if (!mod || typeof mod.handler !== 'function') return res.json({ code: 404, msg: '活动不存在', data: null });
    if (!mod.joinable) return res.json({ code: 422, msg: 'ERR_NOT_JOINABLE: 该活动由事件自动触发', data: null });
    mod.handler({ db, memberId: req.user.id, deviceFp: device_fp || null, dwellSeconds: dwell_seconds })
      .then((r) => res.json({ code: 200, msg: 'success', data: r }))
      .catch((e) => {
        if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
        console.error('[campaign/join]', e.message);
        res.json({ code: 500, msg: '服务器内部错误', data: null });
      });
  } catch (e) {
    console.error('[campaign/join]', e.message);
    return res.json({ code: 500, msg: '服务器内部错误', data: null });
  }
});

module.exports = router;
