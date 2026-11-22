// 归因编排测试（026：投放系统 pixel_ID/adType/random/callback 四参数全链）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { captureLanding } = require('../lib/attribution');
const capi = require('../services/capi');

let realFetch = null;
beforeEach(() => { realFetch = globalThis.fetch; });
afterEach(() => { globalThis.fetch = realFetch; });

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  return db;
}

function landingReq(url) {
  const u = new URL('http://x/main/home' + url);
  const q = {};
  for (const [k, v] of u.searchParams) q[k] = v;
  return { query: q, headers: {}, ip: '1.2.3.4' };
}

test('026 捕获：投放系统四参数落 attribution（pixel_ID/adType/random/callback 大小写变体）', () => {
  const db = memDb();
  const { row } = captureLanding(db, landingReq('?pixel_ID=123456&adType=facebook&random=hXDUAGIX6z&callback=https%3A%2F%2Fadnet.example%2Fcb%3Fuid%3D9&ttclid=TT1'), 'main');
  assert.strictEqual(row.pixel_id, '123456');
  assert.strictEqual(row.ad_type, 'facebook');
  assert.strictEqual(row.random_click, 'hXDUAGIX6z');
  assert.strictEqual(row.callback_url, 'https://adnet.example/cb?uid=9');
  assert.strictEqual(row.ttclid, 'TT1');
  // 变体：pixel_id 小写 / adtype
  const r2 = captureLanding(db, landingReq('?click_id=CK2&pixel_id=77&adtype=tiktok'), 'main');
  assert.strictEqual(r2.row.pixel_id, '77');
  assert.strictEqual(r2.row.ad_type, 'tiktok');
  // 缺省 null
  const r3 = captureLanding(db, landingReq('?click_id=CK3'), 'main');
  assert.strictEqual(r3.row.pixel_id, null);
  assert.strictEqual(r3.row.ad_type, null);
});

test('capi emit：点击级像素优先（meta URL 用 attribution.pixel_id 而非 settings 默认）+ adType=facebook 只发 meta', async () => {
  const db = memDb();
  capi.setSettings(db, { track_mock: false, meta: { pixel_id: 'SETTINGS-PX', access_token: 'tok', test_event_code: '' }, tiktok: { pixel_id: 'TT-PX', access_token: 'ttok', test_event: '' } });
  const click = captureLanding(db, landingReq('?click_id=CLICK9&pixel_ID=CLICK-PX&adType=facebook'), 'main').row;
  let metaUrl = '';
  const ttCalls = [];
  globalThis.fetch = async (url) => {
    if (String(url).includes('graph.facebook')) { metaUrl = String(url); return { ok: true, text: async () => '{"ok":true}' }; }
    if (String(url).includes('tiktok')) { ttCalls.push(String(url)); return { ok: true, text: async () => '{"ok":true}' }; }
    return { ok: true, text: async () => '{}' };
  };
  const r = await capi.emit(db, 'Register', { click_id: click.click_id, member_id: 1, value: 0 });
  assert.ok(metaUrl.includes('CLICK-PX'), 'meta URL 应含点击级像素: ' + metaUrl);
  assert.ok(!metaUrl.includes('SETTINGS-PX'));
  assert.strictEqual(ttCalls.length, 0, 'adType=facebook 时不应发 tiktok');
  const log = db.prepare('SELECT * FROM track_event_log WHERE event_id = ?').get(r.event_id);
  assert.strictEqual(log.status, 'sent');
});

test('capi emit：callback_url 动态回传（宏 {random} 替换，postback_out 追加规则）', async () => {
  const db = memDb();
  capi.setSettings(db, { track_mock: false });
  const cb = 'https://adnet.example/cb?uid=9';
  const click = captureLanding(db, landingReq(`?click_id=CLICKCB&adType=network&random=RND123&callback=${encodeURIComponent(cb + '&click={random}')}`), 'main').row;
  const called = [];
  globalThis.fetch = async (url) => { called.push(String(url)); return { ok: true, text: async () => '{}', json: async () => ({}) }; };
  await capi.emit(db, 'FirstDeposit', { click_id: click.click_id, member_id: 1, value: 50000 });
  const cbCall = called.find((u) => u.includes('adnet.example'));
  assert.ok(cbCall, 'callback URL 未被调用: ' + JSON.stringify(called));
  assert.ok(cbCall.includes('click=RND123'), '{random} 宏未替换: ' + cbCall);
  const pbLog = db.prepare("SELECT * FROM track_event_log WHERE channel='postback_out' AND event='FirstDeposit'").get();
  assert.ok(pbLog, 'postback_out 日志未落');
});

test('capi emit：存量库兼容（attribution 缺 026 列不炸，退回 settings 级像素）', async () => {
  const db = memDb();
  // 模拟存量库：重建旧结构（无 026 四列）
  db.exec('DROP TABLE attribution');
  db.exec(`CREATE TABLE attribution (id INTEGER PRIMARY KEY AUTOINCREMENT, click_id TEXT UNIQUE, campaign TEXT, ttclid TEXT, fbclid TEXT, gclid TEXT, utm_source TEXT, utm_medium TEXT, ip TEXT, ua TEXT, device_fp TEXT, member_id INTEGER, landing TEXT, country TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  capi.setSettings(db, { track_mock: false, meta: { pixel_id: 'OLD-PX', access_token: 'tok', test_event_code: '' } });
  db.prepare("INSERT INTO attribution (click_id) VALUES ('LEGACY1')").run();
  let metaUrl = '';
  globalThis.fetch = async (url) => { if (String(url).includes('graph.facebook')) { metaUrl = String(url); return { ok: true, text: async () => '{}' }; } return { ok: true, text: async () => '{}' }; };
  const r = await capi.emit(db, 'Register', { click_id: 'LEGACY1', member_id: 1, value: 0 });
  assert.ok(metaUrl.includes('OLD-PX'), '存量库应退回 settings 级像素');
  assert.strictEqual(r.deduped, false);
});
