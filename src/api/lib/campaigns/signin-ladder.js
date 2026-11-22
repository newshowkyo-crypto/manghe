// signin_ladder（v2 D#1）：连续 7 天签到，第 7 天必中 ≥MX$50 现金券；中断清零；补签不做
const engine = require('../campaign-engine');

const DAY_MS = 24 * 3600 * 1000;

// DB 时间双态归一：ISO（带 T/Z）与 SQLite datetime('now')（'YYYY-MM-DD HH:MM:SS' UTC 无时区）
function parseDbTime(v) {
  if (!v) return null;
  if (v.includes('T')) return new Date(v);
  return new Date(v.replace(' ', 'T') + 'Z');
}

async function handler(ctx) {
  const { db, memberId } = ctx;
  const cfg = engine.getConfig(db, 'signin_ladder');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const days = (cfg.config && cfg.config.days) || 7;
  const day7 = (cfg.config && cfg.config.day7_cash_cents) || 5000;

  const today = new Date().toISOString().slice(0, 10);
  const last = db.prepare("SELECT joined_at FROM campaign_participation WHERE config_key = 'signin_ladder' AND member_id = ? ORDER BY id DESC LIMIT 1").get(memberId);
  if (last && last.joined_at.slice(0, 10) === today) return { ok: false, reason: 'already_today' };
  // 连击判定：昨日有签 → streak+1；否则清零
  // gapDays 用日历日差（UTC 日期相减），不用毫秒差——毫秒差在 UTC 午前时段会把
  // 「昨天 12:00Z 后签到」误判 gap=0 清零连击（J28 缺陷，LOOP-D 终审白天复跑抓到）
  let streak = 1;
  if (last) {
    const lastDay = parseDbTime(last.joined_at).toISOString().slice(0, 10);
    const gapDays = Math.round((new Date(today + 'T00:00:00Z') - new Date(lastDay + 'T00:00:00Z')) / DAY_MS);
    const prev = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key = 'signin_ladder' AND member_id = ? AND biz_ref LIKE 'signin:%'").get(memberId).c;
    streak = gapDays === 1 ? (prev % days) + 1 : 1;
  }
  db.prepare("INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES ('signin_ladder', ?, NULL, datetime('now'))").run(memberId);
  const bizRef = 'signin:' + today;
  db.prepare(`INSERT INTO campaign_reward_log (config_key, member_id, amount, pool, biz_ref, created_at)
              VALUES ('signin_ladder', ?, 0, 'balance', ?, datetime('now'))`).run(memberId, bizRef);
  if (streak >= days) {
    const g = engine.grant(db, 'signin_ladder', memberId, day7, { bizRef: 'signin_day7:' + today });
    return { ok: g.ok, streak, day7_granted: g.ok ? day7 : 0 };
  }
  return { ok: true, streak, day7_granted: 0 };
}

module.exports = { key: 'signin_ladder', handler, joinable: true };
