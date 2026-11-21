// first_cashout_boost（v2 D#9）：首次提现免手续费 + MX$20 加成（加成入 balance，绝不入 prize_cash——红线 A1）
// 钩子：routes/cashout.js 申请事务前调 preApply（fee 减免 + 发放）
const engine = require('../campaign-engine');
const wallet = require('../wallet');

async function handler(ctx) {
  const { db, memberId } = ctx;
  const cfg = engine.getConfig(db, 'first_cashout_boost');
  if (!cfg || !cfg.enabled) return { feeWaived: false, bonus: 0 };
  const prior = db.prepare('SELECT count(*) c FROM cashout WHERE member_id = ?').get(memberId).c;
  if (prior > 0) return { feeWaived: false, bonus: 0 };
  const bonus = (cfg.config && cfg.config.bonus_cents) || 2000;
  const g = engine.grant(db, 'first_cashout_boost', memberId, bonus, { bizRef: 'first_cashout' });
  return { feeWaived: g.ok, bonus: g.ok ? bonus : 0 };
}

module.exports = { key: 'first_cashout_boost', handler, joinable: false };
