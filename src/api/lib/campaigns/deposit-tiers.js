// deposit_tiers（常驻 #1）：充 100/300/500 → 送 10%/15%/20%（每档每日一次）
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, depositAmount } = ctx;
  const cfg = engine.getConfig(db, 'deposit_tiers');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const tiers = (cfg.config && cfg.config.tiers) || [];
  // 取满足条件的最高档
  const hit = [...tiers].filter((t) => depositAmount >= t.min_cents).sort((a, b) => b.min_cents - a.min_cents)[0];
  if (!hit) return { ok: false, reason: 'no_tier' };
  const dayKey = new Date().toISOString().slice(0, 10);
  const dup = db.prepare(`SELECT id FROM campaign_reward_log WHERE config_key = 'deposit_tiers'
    AND member_id = ? AND date(created_at) = ? AND biz_ref = ?`).get(memberId, dayKey, 'tier:' + hit.min_cents);
  if (dup) return { ok: false, reason: 'daily_tier_limit' };
  const amount = Math.floor((depositAmount * hit.rate_bps) / 10000);
  const g = engine.grant(db, 'deposit_tiers', memberId, amount, { bizRef: 'tier:' + hit.min_cents });
  return { ok: g.ok, granted: g.ok ? amount : 0, tier_min: hit.min_cents };
}

/** 充值回调钩子（每笔充值都查档） */
async function onDepositPaid(db, memberId, netAmount, isFirstDeposit) {
  void isFirstDeposit;
  return handler({ db, memberId, depositAmount: netAmount });
}

module.exports = { key: 'deposit_tiers', handler, joinable: false, onDepositPaid };
