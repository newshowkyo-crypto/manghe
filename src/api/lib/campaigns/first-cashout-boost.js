// first_cashout_boost（v2 D#9；D06 时机修正）：
//   preApply —— 申请时只判定（首单 + 活动开启），返回 {feeWaived, firstBoost}，**不发钱**
//   settle   —— paid 终态（lib/cashout.js transition paid 分支事务内）发放 MX$20 加成
//               （engine.grant → balance 不可提池，红线 A1）；预算尽/停用不阻断 paid
const engine = require('../campaign-engine');

async function preApply(ctx) {
  const { db, memberId } = ctx;
  const cfg = engine.getConfig(db, 'first_cashout_boost');
  if (!cfg || !cfg.enabled) return { feeWaived: false, firstBoost: false };
  const prior = db.prepare('SELECT count(*) c FROM cashout WHERE member_id = ?').get(memberId).c;
  if (prior > 0) return { feeWaived: false, firstBoost: false };
  return { feeWaived: true, firstBoost: true };
}

// 兼容别名：routes/cashout.js 与既有测试经 modules.first_cashout_boost.handler 调用（语义=preApply，只判定不发钱）
async function handler(ctx) {
  return preApply(ctx);
}

/** paid 终态发放（单次：paid→paid 非法迁移天然幂等）；bizRef 带 cashout_id 可溯 */
function settle(db, cashoutRow) {
  const cfg = engine.getConfig(db, 'first_cashout_boost');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled_or_missing' };
  const bonus = (cfg.config && cfg.config.bonus_cents) || 2000;
  return engine.grant(db, 'first_cashout_boost', cashoutRow.member_id, bonus, { bizRef: 'first_cashout:' + cashoutRow.cashout_id });
}

module.exports = { key: 'first_cashout_boost', preApply, settle, handler, joinable: false };
