// 分渠道 CPA 守门（任务卡 J32 / v2 F 节）
// CPA(FirstOpen) = 渠道花费 / 该渠道首开数；花费 = track_settings.channel_spend.{campaign}（admin 可编辑，J30 settings 旁挂）
// CPA > 阈值 → 该 campaign 名下 track_link 全部 paused + guard 事件落日志；花费未录入的渠道不判定
const capi = require('../services/capi');

function getSettings(db) {
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'channel_guard'").get();
  const def = { cpa_threshold_cents: 80000 }; // 默认 MX$800/FirstOpen
  if (!row) return def;
  try { return { ...def, ...JSON.parse(row.value) }; } catch { return def; }
}

function setSettings(db, patch) {
  const next = { ...getSettings(db), ...patch };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('channel_guard', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(JSON.stringify(next));
  return next;
}

/** 渠道花费（admin 录入）：track_settings.channel_spend.{campaign} = 分 */
function getSpend(db) {
  const s = capi.getSettings(db);
  return (s.channel_spend && typeof s.channel_spend === 'object') ? s.channel_spend : {};
}

/** 每渠道 FirstOpen 数（attribution.campaign 分组） */
function firstOpensByCampaign(db, from, to) {
  return db.prepare(`SELECT campaign, count(*) opens FROM attribution a
    JOIN fair_open_record f ON f.member_id = a.member_id
    WHERE a.campaign IS NOT NULL AND date(a.created_at) BETWEEN ? AND ?
    GROUP BY campaign`).all(from, to);
}

/**
 * 守门扫描（每小时；guard 定时行）
 * @returns {actions:[{campaign, cpa_mx, action:'paused_links', links:n}]}
 */
async function run(db, from, to) {
  const cfg = getSettings(db);
  const spend = getSpend(db);
  const opens = firstOpensByCampaign(db, from || '2000-01-01', to || '2099-12-31');
  const actions = [];
  for (const row of opens) {
    const spent = spend[row.campaign];
    if (!spent || spent <= 0) continue; // 无花费录入不判定（卡文）
    const cpa = Math.floor(spent / Math.max(1, row.opens));
    if (cpa <= cfg.cpa_threshold_cents) continue;
    // 超阈值：该 campaign（slug）名下链接全 paused
    const links = db.prepare("SELECT id FROM track_link WHERE slug = ? AND status = 'active'").all(row.campaign);
    const tx = db.transaction(() => {
      for (const l of links) db.prepare("UPDATE track_link SET status = 'paused' WHERE id = ?").run(l.id);
      db.prepare(`INSERT INTO track_event_log
        (event, click_id, member_id, value, event_id, channel, status, response, created_at)
        VALUES ('guard', NULL, NULL, ?, ?, 'channel_guard', 'actioned', ?, datetime('now'))`)
        .run(cpa, 'guard:' + row.campaign + ':' + Date.now(),
          JSON.stringify({ campaign: row.campaign, spent, opens: row.opens, cpa, links_paused: links.length }));
    });
    tx();
    actions.push({ campaign: row.campaign, cpa_mx: cpa, action: 'paused_links', links: links.length });
  }
  return actions;
}

module.exports = { run, getSettings, setSettings, getSpend, firstOpensByCampaign };
