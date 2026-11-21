// recycle_reopen（常驻 #3）：回收所得当日再开盒 +5%（等值 bonus 回馈 balance，10 分钟窗）
// J16 回收时已 join 参与记录；此处开盒时查最近回收时间窗
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, boxPriceCents } = ctx;
  const cfg = engine.getConfig(db, 'recycle_reopen');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const c = cfg.config || {};
  const windowMs = (c.window_minutes || 10) * 60000;
  const lastRecycle = db.prepare(`SELECT joined_at FROM campaign_participation
    WHERE config_key = 'recycle_reopen' AND member_id = ? ORDER BY id DESC LIMIT 1`).get(memberId);
  if (!lastRecycle) return { ok: false, reason: 'no_recent_recycle' };
  const ago = Date.now() - new Date(lastRecycle.joined_at + 'Z').getTime();
  if (ago > windowMs) return { ok: false, reason: 'window_expired' };
  const rateBps = c.bonus_rate_bps || 500;
  const amount = Math.floor(((boxPriceCents || 0) * rateBps) / 10000);
  if (amount <= 0) return { ok: false, reason: 'zero' };
  const g = engine.grant(db, 'recycle_reopen', memberId, amount, { bizRef: 'recycle_reopen' });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

async function onOpen(db, memberId, count, results, boxPriceCents) {
  return handler({ db, memberId, boxPriceCents });
}

module.exports = { key: 'recycle_reopen', handler, joinable: true, onOpen };
