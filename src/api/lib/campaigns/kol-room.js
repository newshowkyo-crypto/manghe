// kol_room（常驻 #5）：盒配置 owner_kol_code → 该 ref_code 邀来的用户开此盒加成 bps
// 钩子：fair open 后调 onOpen（读 attribution.ref_code）
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, boxId, boxPriceCents } = ctx;
  const cfg = engine.getConfig(db, 'kol_room');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const boostBps = (cfg.config && cfg.config.boost_bps) || 300;
  // 盒主 KOL 码（mx config 或 extra_config.kol_room.ref_code）
  const box = db.prepare('SELECT extra_config FROM blind_box WHERE id = ?').get(boxId);
  let ownerCode = null;
  try { ownerCode = (JSON.parse(box.extra_config || '{}').kol_room || {}).ref_code || null; } catch { ownerCode = null; }
  if (!ownerCode) return { ok: false, reason: 'box_not_kol' };
  // 该用户归因 ref_code
  const attr = db.prepare('SELECT ref_code FROM attribution WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(memberId);
  if (!attr || attr.ref_code !== ownerCode) return { ok: false, reason: 'not_kol_traffic' };
  const amount = Math.floor(((boxPriceCents || 0) * boostBps) / 10000);
  if (amount <= 0) return { ok: false, reason: 'zero' };
  const g = engine.grant(db, 'kol_room', memberId, amount, { bizRef: 'kol_room:' + boxId });
  return { ok: g.ok, granted: g.ok ? amount : 0 };
}

async function onOpen(db, memberId, count, results, boxPriceCents, boxId) {
  return handler({ db, memberId, boxId, boxPriceCents });
}

module.exports = { key: 'kol_room', handler, joinable: false, onOpen };
