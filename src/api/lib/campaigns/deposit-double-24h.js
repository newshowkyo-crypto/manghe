// deposit_double_24h（冷启动 #4）：注册 24h 内首充额外 +50%（上限配置）
// 钩子：充值回调后调 onDepositPaid（与 first_deposit_bonus 同一触发链）
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, depositAmount } = ctx;
  const cfg = engine.getConfig(db, 'deposit_double_24h');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const c = cfg.config || {};
  const member = db.prepare('SELECT created_at FROM member WHERE id = ?').get(memberId);
  if (!member) return { ok: false, reason: 'no_member' };
  const ageHours = (Date.now() - new Date(member.created_at + 'Z').getTime()) / 3600000;
  if (ageHours > (c.window_hours || 24)) return { ok: false, reason: 'window_expired' };
  if (depositAmount < 10000) return { ok: false, reason: 'amount_below_min' };
  const extra = Math.min(Math.floor((depositAmount * (c.extra_rate_bps || 5000)) / 10000), c.max_extra_cents || 5000);
  if (extra <= 0) return { ok: false, reason: 'zero' };
  const g = engine.grant(db, 'deposit_double_24h', memberId, extra, { bizRef: 'deposit24h' });
  return { ok: g.ok, granted: g.ok ? extra : 0 };
}

/** 充值回调钩子（首充时触发；与其他充值活动共用 onDepositPaid 分发） */
async function onDepositPaid(db, memberId, netAmount, isFirstDeposit) {
  if (!isFirstDeposit) return null;
  return handler({ db, memberId, depositAmount: netAmount });
}

module.exports = { key: 'deposit_double_24h', handler, joinable: false, onDepositPaid };
