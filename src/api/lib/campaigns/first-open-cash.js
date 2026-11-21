// first_open_cash（冷启动 #3）：新用户首开保底 MX$20 现金券（balance 直加；once_member）
// 钩子：routes/fair.js 开盒成功后调用 onFirstOpen
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId } = ctx;
  const cfg = engine.getConfig(db, 'first_open_cash');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const j = engine.join(db, 'first_open_cash', memberId, null, { frequency: 'once_member' });
  if (!j.allowed) return { ok: false, reason: 'already' };
  const amount = (cfg.config && cfg.config.cash_cents) || 2000;
  const g = engine.grant(db, 'first_open_cash', memberId, amount, { bizRef: 'first_open' });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

/** fair open 成功钩子（仅首开触发） */
async function onFirstOpen(db, memberId) {
  const first = db.prepare('SELECT count(*) c FROM fair_open_record WHERE member_id = ?').get(memberId).c === 1;
  if (!first) return null;
  return handler({ db, memberId });
}

module.exports = { key: 'first_open_cash', handler, joinable: false, onFirstOpen };
