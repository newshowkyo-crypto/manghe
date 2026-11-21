// 注册前弹窗配置（任务卡 J25 / M17）
// GET /api/popup/config（匿名）— welcome_stack（campaign_config，J11 种子）按登录态裁剪
// 大奖流数据源 = 真实开盒流水（fair_open_record×prize 价值）；无真实数据 → winners_toast enabled:false（红线 C12：不造假）
const express = require('express');
const { getDB } = require('../lib/db');
const engine = require('../lib/campaign-engine');

const router = express.Router();

router.get('/api/popup/config', (req, res) => {
  try {
    const db = getDB();
    const cfg = engine.getConfig(db, 'welcome_stack');
    if (!cfg || !cfg.enabled) {
      return res.json({ code: 200, msg: 'success', data: { enabled: false, popups: [], winners: [] } });
    }
    // 大奖流（真实流水，脱敏 M***a R.）：近 24h 高额开盒 top8
    let winners = [];
    try {
      winners = db.prepare(`
        SELECT f.goods_id, pr.goods_name, pr.value_basis
        FROM fair_open_record f
        JOIN prize_record pr ON pr.goods_id = f.goods_id AND pr.member_id = f.member_id
        WHERE f.created_at >= datetime('now', '-24 hours')
        ORDER BY pr.value_basis DESC LIMIT 8`).all()
        .map((r) => ({
          who: 'M***a R.',
          prize: r.goods_name,
          amount_mx: r.value_basis || 0,
        }));
    } catch { winners = []; }

    // 登录态裁剪：已登录全组关闭（注册前序列）
    const authHeader = req.headers.authorization || '';
    let loggedIn = false;
    if (authHeader.startsWith('Bearer ')) {
      try {
        const jwt = require('jsonwebtoken');
        const decoded = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET);
        loggedIn = !!decoded.id;
      } catch { loggedIn = false; }
    }

    const popups = loggedIn ? [] : (cfg.config.popups || []).map((p) => ({
      ...p,
      enabled: p.key !== 'winners_toast' || winners.length > 0, // 无真实数据自动隐藏
    }));

    return res.json({
      code: 200, msg: 'success',
      data: { enabled: popups.length > 0, popups, winners },
    });
  } catch (e) {
    console.error('[popup/config]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
