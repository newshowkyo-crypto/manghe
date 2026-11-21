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

module.exports = { key: 'box_rain', claim, joinable: true };
