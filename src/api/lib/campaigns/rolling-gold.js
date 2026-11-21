// rolling_gold（v2 D#4）：充值后 5 分钟内开盒奖励 x1.5（加成以 bonus 进 balance，上限配置）
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, prizeValueCents } = ctx;
  const cfg = engine.getConfig(db, 'rolling_gold');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const c = cfg.config || {};
  const windowMs = (c.window_minutes || 5) * 60000;
  const lastPaid = db.prepare("SELECT paid_at FROM mxpay_order WHERE member_id = ? AND status = 'paid' ORDER BY paid_at DESC LIMIT 1").get(memberId);
  if (!lastPaid || !lastPaid.paid_at) return { ok: false, reason: 'no_recent_deposit' };
  const ago = Date.now() - new Date(lastPaid.paid_at + 'Z').getTime();
  if (ago > windowMs) return { ok: false, reason: 'window_expired' };
  const boostBps = c.boost_bps || 5000;
  const amount = Math.min(Math.floor(((prizeValueCents || 0) * boostBps) / 10000), c.max_bonus_cents || 10000);
  if (amount <= 0) return { ok: false, reason: 'zero' };
  const g = engine.grant(db, 'rolling_gold', memberId, amount, { bizRef: 'rolling_gold' });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

async function onOpen(db, memberId, count, results, boxPriceCents, boxId) {
  void count; void results; void boxPriceCents; void boxId;
  // 取本次最大奖品价值作加成基数（results 由分发器传入时可得）
  const maxVal = (results && results.length) ? Math.max(...results.map((r) => r.value_cents || 0)) : (boxPriceCents || 0);
  return handler({ db, memberId, prizeValueCents: maxVal });
}

module.exports = { key: 'rolling_gold', handler, joinable: false, onOpen };
