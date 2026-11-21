// box_rain（v2 D#3）：整点掉 20 个免费盒名额，先到先得（JSON1 原子扣减防超发）
const engine = require('../campaign-engine');
const crypto = require('crypto');

async function claim(ctx) {
  const { db, memberId } = ctx;
  const cfg = engine.getConfig(db, 'box_rain');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const perRound = (cfg.config && cfg.config.per_round) || 20;
  const valueCents = (cfg.config && cfg.config.value_cents) || 9900;
  // 当前小时轮次（惰性创建）
  const round = 'rain:' + new Date().toISOString().slice(0, 13);
  const dup = db.prepare('SELECT id FROM campaign_participation WHERE config_key = ? AND member_id = ?').get(round, memberId);
  if (dup) return { ok: false, reason: 'already_claimed' };
  // K14 资格：正常期需当日 ≥1 次开盒（防白嫖号）；乱斗期（掉落后 60s）仅需登录
  const nowMin = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  void nowMin;
  const opensToday = db.prepare("SELECT count(*) c FROM fair_open_record WHERE member_id = ? AND date(created_at) = date('now')").get(memberId).c;
  const brawl = isBrawl(db, round);
  if (!brawl && opensToday < 1) return { ok: false, reason: 'no_open_today' };
  const claimed = db.prepare(`UPDATE campaign_config SET config = json_set(config, '$.remaining', json_extract(config, '$.remaining') - 1)
    WHERE key = ? AND json_extract(config, '$.remaining') > 0`).run(round);
  if (!claimed.changes) {
    // 本轮未建或已抢完
    const row = db.prepare('SELECT config FROM campaign_config WHERE key = ?').get(round);
    if (!row) {
      db.prepare(`INSERT OR IGNORE INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used)
                  VALUES (?, 'Lluvia de cajas ' || ?, 'extension', 1, ?, 0, 0)`)
        .run(round, round.slice(5), JSON.stringify({ remaining: perRound, value_cents: valueCents }));
      // 重试一次扣减
      const retry = db.prepare(`UPDATE campaign_config SET config = json_set(config, '$.remaining', json_extract(config, '$.remaining') - 1)
        WHERE key = ? AND json_extract(config, '$.remaining') > 0`).run(round);
      if (!retry.changes) return { ok: false, reason: 'round_empty' };
    } else {
      return { ok: false, reason: 'round_empty' };
    }
  }
  db.prepare("INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES (?, ?, NULL, datetime('now'))").run(round, memberId);
  const g = engine.grant(db, 'box_rain', memberId, valueCents, { bizRef: round });
  return { ok: g.ok, granted: g.ok ? valueCents : 0, round };
}

// K14 / M22-D FOMO 升级：半随机时刻（日期 seed）+ 当日开盒资格 + 60s 乱斗期
const crypto2 = require('crypto');

/** 当日掉落时刻（日期 seed 确定性；只下发 next_in_seconds 不下发绝对时刻） */
function schedule(db, now = new Date()) {
  const cfg = engine.getConfig(db, 'box_rain');
  const times = (cfg && cfg.config && cfg.config.at_minutes) || [0, 30];
  const jitter = (cfg && cfg.config && cfg.config.jitter_minutes) || 7; // ±7 分钟半随机
  const daySeed = crypto2.createHash('sha256').update('rain-' + now.toISOString().slice(0, 10)).digest();
  const slots = times.map((m, i) => {
    const offset = (daySeed[i] % (jitter * 2 + 1)) - jitter; // -7..+7
    return m + offset;
  });
  const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const future = slots.filter((s) => s > nowMin).sort((a, b) => a - b);
  const nextAbsMin = future.length ? future[0] : slots[0] + 1440;
  return { next_in_seconds: (nextAbsMin - nowMin) * 60, today_total: slots.length };
}

/** 乱斗期：轮次行创建后 60s 内未领完 → open_brawl（任何登录用户可抢） */
function isBrawl(db, round) {
  const row = db.prepare('SELECT config FROM campaign_config WHERE key = ?').get(round);
  if (!row) return false;
  try {
    const c = JSON.parse(row.config);
    return c.state === 'open_brawl';
  } catch { return false; }
}

function markBrawl(db, round) {
  db.prepare("UPDATE campaign_config SET config = json_set(config, '$.state', 'open_brawl') WHERE key = ?").run(round);
}

module.exports = { key: 'box_rain', claim, schedule, isBrawl, markBrawl, joinable: true };
