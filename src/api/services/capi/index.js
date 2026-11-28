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

  // 归因编排（026）：点击级平台参数（click_id → attribution 行：pixel_id/ad_type/callback_url）
  // 投放系统链接形态 ?pixel_ID=&adType=&random=&callback= —— 多 BM 并投时每链接像素不同，
  // adType 指定则只回传对应平台；callback 存在则走联盟动态回传（postback-out 宏 {random}）
  let click = {};
  if (ctx.click_id) {
    try {
      click = db.prepare('SELECT pixel_id, ad_type, random_click, callback_url, ttclid FROM attribution WHERE click_id = ?').get(ctx.click_id) || {};
    } catch { /* 存量库 026 未跑（缺列）→ 退回 settings 级行为 */ }
  }
  const ectx = {
    ...ctx,
    pixel_id: ctx.pixel_id || click.pixel_id || null,
    ad_type: click.ad_type || ctx.ad_type || null,
    random_click: click.random_click || null,
    callback_url: click.callback_url || null,
    ttclid: ctx.ttclid || click.ttclid || null,
  };
  const wantMeta = !ectx.ad_type || ['facebook', 'fb', 'meta'].includes(ectx.ad_type);
  const wantTT = !ectx.ad_type || ['tiktok', 'tt'].includes(ectx.ad_type);

  const mapping = settings.events && settings.events[event];
  const dispatched = [];

  if (!mapping || !mapping.on) {
    insertLog(db, {
      event, click_id: ctx.click_id || null, member_id: ctx.member_id || null,
      value: ctx.value || 0, event_id: eventId, channel: 'disabled',
      status: 'disabled', response: 'event off by settings',
    });
    // 出站 S2S postback（J32：RichAds/Pop 自建回传；026：+ 点击级联盟 callback 动态规则）
  try { await postbackOut.dispatch(db, event, ectx, eventId); } catch (e) { console.error('[capi] postback_out:', e.message); }
  return { event_id: eventId, dispatched, deduped: false };
  }

  const useMockMeta = settings.track_mock || !(settings.meta.access_token || '').trim() || !(ectx.pixel_id || settings.meta.pixel_id) || !wantMeta;
  const useMockTT = settings.track_mock || !(settings.tiktok.access_token || '').trim() || !(ectx.pixel_id || settings.tiktok.pixel_id) || !wantTT;
  const platformResults = {};

  if (!useMockMeta) platformResults.meta = await meta.send(settings, event, mapping.meta, ectx, eventId);
  if (!useMockTT) platformResults.tiktok = await tiktok.send(settings, event, mapping.tt, ectx, eventId);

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

  // 出站 S2S postback（含点击级 callback_url）
  try { await postbackOut.dispatch(db, event, ectx, eventId); } catch (e) { console.error('[capi] postback_out:', e.message); }

  return { event_id: eventId, dispatched, deduped: false };
}

/**
 * L50（G-85）：失败回传重试——按 track_event_log.id 重发（仅 channel='capi' 且 status='failed' 可重试）。
 * 用与原行相同的事件/上下文（response 里留存的平台结果不携带 ctx → 从原行取 event/click_id/member_id/value/event_id）。
 * 新落一行 channel='capi_retry'（原行不动——审计保留失败现场）；成功 status=sent。
 */
async function retryDispatch(db, logId) {
  const row = db.prepare("SELECT * FROM track_event_log WHERE id = ? AND channel = 'capi' AND status = 'failed'").get(logId);
  if (!row) {
    const e = new Error('ERR_CAPI_RETRY_NOT_ELIGIBLE');
    e.code = 'ERR_CAPI_RETRY_NOT_ELIGIBLE';
    e.businessCode = 422;
    throw e;
  }
  const settings = getSettings(db);
  const mapping = settings.events && settings.events[row.event];
  if (!mapping || !mapping.on) {
    const e = new Error('ERR_CAPI_RETRY_EVENT_OFF');
    e.code = 'ERR_CAPI_RETRY_EVENT_OFF';
    e.businessCode = 422;
    throw e;
  }
  const results = {};
  const canMeta = !(settings.track_mock) && (settings.meta.access_token || '').trim() && settings.meta.pixel_id;
  const canTT = !(settings.track_mock) && (settings.tiktok.access_token || '').trim() && settings.tiktok.pixel_id;
  if (canMeta) results.meta = await meta.send(settings, row.event, mapping.meta, { member_id: row.member_id, value: row.value, click_id: row.click_id }, row.event_id);
  if (canTT) results.tiktok = await tiktok.send(settings, row.event, mapping.tt, { member_id: row.member_id, value: row.value, click_id: row.click_id }, row.event_id);
  const worst = Object.values(results).some((r) => r && r.status === 'failed') ? 'failed' : 'sent';
  const logId2 = insertLog(db, {
    event: row.event, click_id: row.click_id, member_id: row.member_id,
    value: row.value, event_id: row.event_id + ':retry', channel: 'capi_retry', status: worst,
    response: JSON.stringify(results),
  });
  return { status: worst, log_id: logId2, results };
}

module.exports = { emit, retryDispatch, getSettings, setSettings, defaultSettings, SETTINGS_KEY };
