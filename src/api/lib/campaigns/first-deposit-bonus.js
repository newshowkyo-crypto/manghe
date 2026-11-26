// first_deposit_bonus（冷启动 #2）：首充 MX$100+ 送等额 balance（上限配置），仅一次
// 发放路径已在 routes/callback-mx.js（J14）实现（engine.grant）；此处注册 handler 供列表与审计
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId } = ctx;
  const cfg = engine.getConfig(db, 'first_deposit_bonus');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const log = db.prepare("SELECT amount FROM campaign_reward_log WHERE config_key = 'first_deposit_bonus' AND member_id = ?").get(memberId);
  return { ok: true, already: !!log, granted: log ? log.amount : 0, note: 'grant se dispara tras la transacción del callback de recarga (J14)' };
}

module.exports = { key: 'first_deposit_bonus', handler, joinable: false };
