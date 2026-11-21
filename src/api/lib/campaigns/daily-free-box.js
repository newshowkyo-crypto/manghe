// daily_free_box（常驻 #4）：登录+停留 30s → 1 免费抽等额奖励（每用户每日 1 次）
// 前端上报停留时长；后端做合理区间校验（30s..600s）
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, dwellSeconds } = ctx;
  const cfg = engine.getConfig(db, 'daily_free_box');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const c = cfg.config || {};
  const dwell = Number(dwellSeconds) || 0;
  const min = c.require_dwell_seconds || 30;
  if (dwell < min || dwell > 600) return { ok: false, reason: 'dwell_invalid' };
  const j = engine.join(db, 'daily_free_box', memberId, null, { frequency: 'daily_member' });
  if (!j.allowed) return { ok: false, reason: j.reason };
  const amount = c.value_cents || 500;
  const g = engine.grant(db, 'daily_free_box', memberId, amount, { bizRef: 'daily_free' });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

module.exports = { key: 'daily_free_box', handler, joinable: true };
