// double_hours（v2 D#2）：每天 3 时段首充 x2（上限配置）；倒计时由 H5 组件读时段
const engine = require('../campaign-engine');

function inSlot(cfg, now) {
  const slots = (cfg.config && cfg.config.slots) || [];
  const hhmm = now.toISOString().slice(11, 16);
  return slots.some((s) => s.start <= hhmm && hhmm <= s.end);
}

async function handler(ctx) {
  const { db, memberId, depositAmount } = ctx;
  const cfg = engine.getConfig(db, 'double_hours');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  if (!inSlot(cfg, new Date())) return { ok: false, reason: 'not_in_slot' };
  const c = cfg.config || {};
  const rate = c.double_rate_bps || 10000;
  const amount = Math.min(Math.floor((depositAmount * rate) / 10000), c.max_cents || 20000);
  if (amount <= 0) return { ok: false, reason: 'zero' };
  const g = engine.grant(db, 'double_hours', memberId, amount, { bizRef: 'double_hours' });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

async function onDepositPaid(db, memberId, netAmount) {
  return handler({ db, memberId, depositAmount: netAmount });
}

module.exports = { key: 'double_hours', handler, joinable: false, onDepositPaid, inSlot };
