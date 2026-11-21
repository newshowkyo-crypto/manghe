// CAPI 事件总线（任务卡 J09 / M11）
// emit(event, ctx)：读 track_settings 事件开关/改名 → 生成/复用 event_id（browser+server 双回传去重）
// → 逐平台分发（meta/tiktok）→ track_event_log 落状态（mock|sent|failed）
// TRACK_MOCK=true（默认）或凭证缺失 → 只落日志 status=mock，绝不外发（联调期换凭证关 mock 即真发）
const crypto = require('crypto');
const meta = require('./meta');
const tiktok = require('./tiktok');
const postbackOut = require('./postback-out');

const SETTINGS_KEY = 'capi';

function defaultSettings() {
  return {
    track_mock: true,
    meta: { pixel_id: '', access_token: '', test_event_code: '' },
    tiktok: { pixel_id: '', access_token: '', test_event: '' },
    // 事件开关与改名映射（off 或缺省 = 不回传）；FirstOpen 主转化默认 on（J31 强制）
    events: {
      PageView: { on: true, meta: 'PageView', tt: 'PageView' },
      Register: { on: true, meta: 'CompleteRegistration', tt: 'Register' },
      FirstDeposit: { on: true, meta: 'Purchase', tt: 'CompletePayment' },
      FirstOpen: { on: true, meta: 'SubmitApplication', tt: 'FirstOpen' }, // 主转化：不可 off（J31 断言）
      Purchase: { on: true, meta: 'Purchase', tt: 'CompletePayment' },
      Recycle: { on: true, meta: 'Recycle', tt: 'Recycle' },
      ROAS_UPDATE: { on: true, meta: 'ROASUpdate', tt: 'ROASUpdate' },
    },
    s2s_secret: 'dev-s2s-secret-change-me',
  };
}

function getSettings(db) {
  const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(SETTINGS_KEY);
  if (!row) return defaultSettings();
  try {
    return { ...defaultSettings(), ...JSON.parse(row.value) };
  } catch {
    return defaultSettings();
  }
}

function setSettings(db, patch) {
  const cur = getSettings(db);
  const next = { ...cur, ...patch };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

function insertLog(db, fields) {
  const info = db.prepare(`INSERT INTO track_event_log
    (event, click_id, member_id, value, event_id, channel, status, response, created_at)
    VALUES (@event, @click_id, @member_id, @value, @event_id, @channel, @status, @response, datetime('now'))`)
    .run(fields);
  return info.lastInsertRowid;
}

/**
 * 事件出口（唯一入口）
 * @param db SQLite
 * @param event string 逻辑事件名（Register/FirstDeposit/FirstOpen/Purchase/Recycle/ROAS_UPDATE/PageView）
 * @param ctx {click_id, member_id, value, currency, event_id, ip, ua}
 * @returns Promise<{event_id, dispatched: [{platform, status}], deduped: bool}>
 */
async function emit(db, event, ctx = {}) {
  const settings = getSettings(db);
  const eventId = ctx.event_id || crypto.randomUUID();

  // event_id 全局唯一 = 双回传去重（浏览器像素 + 服务端 CAPI 用同一 event_id）
  const dup = db.prepare('SELECT id FROM track_event_log WHERE event_id = ?').get(eventId);
  if (dup) return { event_id: eventId, dispatched: [], deduped: true };

  const mapping = settings.events && settings.events[event];
  const dispatched = [];

  if (!mapping || !mapping.on) {
    insertLog(db, {
      event, click_id: ctx.click_id || null, member_id: ctx.member_id || null,
      value: ctx.value || 0, event_id: eventId, channel: 'disabled',
      status: 'disabled', response: 'event off by settings',
    });
    // 出站 S2S postback（J32：RichAds/Pop 自建回传，MOCK 跟随总线）
  try { await postbackOut.dispatch(db, event, ctx, eventId); } catch (e) { console.error('[capi] postback_out:', e.message); }
  return { event_id: eventId, dispatched, deduped: false };
  }

  const useMockMeta = settings.track_mock || !(settings.meta.access_token || '').trim();
  const useMockTT = settings.track_mock || !(settings.tiktok.access_token || '').trim();
  const platformResults = {};

  if (!useMockMeta) platformResults.meta = await meta.send(settings, event, mapping.meta, ctx, eventId);
  if (!useMockTT) platformResults.tiktok = await tiktok.send(settings, event, mapping.tt, ctx, eventId);

  // 一逻辑事件一行（event_id UNIQUE=去重单元），平台结果进 response JSON
  const worst = Object.values(platformResults).some((r) => r && r.status === 'failed') ? 'failed'
    : Object.keys(platformResults).length ? 'sent'
    : (useMockMeta && useMockTT) ? 'mock' : 'pending';
  insertLog(db, {
    event, click_id: ctx.click_id || null, member_id: ctx.member_id || null,
    value: ctx.value || 0, event_id: eventId, channel: 'capi', status: worst,
    response: Object.keys(platformResults).length ? JSON.stringify(platformResults) : 'mock:no-dispatch',
  });
  dispatched.push({ platform: 'meta', status: useMockMeta ? 'mock' : (platformResults.meta || {}).status || 'skipped', log_id: null });
  dispatched.push({ platform: 'tiktok', status: useMockTT ? 'mock' : (platformResults.tiktok || {}).status || 'skipped', log_id: null });

  return { event_id: eventId, dispatched, deduped: false };
}

module.exports = { emit, getSettings, setSettings, defaultSettings, SETTINGS_KEY };
