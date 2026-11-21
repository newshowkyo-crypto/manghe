// comeback_bomb（v2 D#5）：7 天未登录回访 → MX$30 券（一次/30 天）
// 钩子：登录路由在更新 last_login_at 前调用 onLogin（prev 值判定）
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, prevLastLoginAt } = ctx;
  const cfg = engine.getConfig(db, 'comeback_bomb');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const c = cfg.config || {};
  const inactiveDays = c.inactive_days || 7;
  if (!prevLastLoginAt) return { ok: false, reason: 'first_login' };
  const days = (Date.now() - new Date(prevLastLoginAt + 'Z').getTime()) / 86400000;
  if (days < inactiveDays) return { ok: false, reason: 'not_inactive' };
  // 30 天一次
  const since = db.prepare(`SELECT count(*) c FROM campaign_reward_log
    WHERE config_key = 'comeback_bomb' AND member_id = ? AND created_at >= datetime('now', '-30 days')`).get(memberId).c;
  if (since > 0) return { ok: false, reason: 'cooldown_30d' };
  const amount = c.cash_cents || 3000;
  const g = engine.grant(db, 'comeback_bomb', memberId, amount, { bizRef: 'comeback' });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

module.exports = { key: 'comeback_bomb', handler, joinable: false };
