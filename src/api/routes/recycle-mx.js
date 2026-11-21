// 回购路由（任务卡 J16 / API规格 §2）：POST /api/recycle + GET /api/user/prize_items
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const recycleLib = require('../lib/recycle');
const capi = require('../services/capi');
const engine = require('../lib/campaign-engine');

const router = express.Router();

// GET /api/user/prize_items — 可回收物品列表（含实时报价）
router.get('/api/user/prize_items', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const prizes = db
      .prepare('SELECT id FROM prize_record WHERE member_id = ? AND status = 0 ORDER BY id DESC LIMIT 200')
      .all(req.user.id);
    const data = prizes.map((p) => {
      const params = recycleLib.loadRecycleParams(db, p.id, req.user.id);
      if (params.error) return { prize_id: p.id, error: params.error };
      return {
        prize_id: params.prize_id,
        goods_id: params.goods_id,
        title: params.title,
        value_basis: params.value_basis,
        cashout: recycleLib.quote(params),
        rate: params.rate_bps / 10000,
        fulfill_type: params.fulfill_type,
        deliverable_countries: params.deliverable_countries,
      };
    }).filter((x) => !x.error);
    return res.json({ code: 200, msg: 'success', data: { items: data } });
  } catch (e) {
    console.error('[recycle/items]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// POST /api/recycle — 回购（红线：现金出口唯一入口之一）
router.post('/api/recycle', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const r = recycleLib.recycle(db, req.user.id, (req.body || {}).items);
    // 钩子（try/catch 不阻塞）：Recycle 事件 + 回收再开活动计数
    try {
      capi.emit(db, 'Recycle', { member_id: req.user.id, value: r.prize_cash_added, currency: 'MXN' });
    } catch (e) { console.error('[recycle] capi:', e.message); }
    try {
      if (engine.isEnabled(db, 'recycle_reopen')) {
        engine.join(db, 'recycle_reopen', req.user.id, null, { frequency: null });
      }
    } catch (e) { console.error('[recycle] campaign:', e.message); }
    return res.json({ code: 200, msg: 'success', data: r });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[recycle]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
