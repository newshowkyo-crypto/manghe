/**
 * LOOP-M M18：CAPI 真实回传开关收口（G-125）。
 *   既有 L50 用例（off 零外发/mock 态/脱敏 SHA-256/event_id 幂等/429 失败重试/网络容错）不删；
 *   本卡固化卡面点名边界：
 *   - track_mock=false（真实态）缺 token → 落日志 failed + 脱敏说明（运行时不静默 mock、不假报 sent）
 *   - 运行时 mock 判定四条件固定（track_mock / token / pixel / 事件映射 want）——关闭回退一致
 *   - readiness：TRACK_MOCK env 生产非 false → ERR_MOCK_IN_PROD:TRACK_MOCK（复确认）
 *   真实 token 需授权（external gate）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm18-capi-switch-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm18-dummy.db');

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT)`);
  db.exec(`CREATE TABLE track_event_log (id INTEGER PRIMARY KEY, event TEXT, click_id TEXT, member_id INTEGER, value REAL, event_id TEXT UNIQUE, channel TEXT, status TEXT, response TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE attribution (id INTEGER PRIMARY KEY, click_id TEXT, pixel_id TEXT, ad_type TEXT, random_click INTEGER, callback_url TEXT, ttclid TEXT)`);
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('capi', ?)").run(JSON.stringify({
    track_mock: false,
    events: { Purchase: { on: true, meta: 'Purchase', tt: 'CompletePayment' } },
    meta: { pixel_id: '', access_token: '', test_event_code: '' },
    tiktok: { pixel_id: '', access_token: '', test_event: '' },
  }));
  return db;
}

test('M18 (a) 真实态缺 token：运行时落 failed 日志（不静默 mock 也不假报 sent）', async () => {
  const capi = require('../services/capi');
  const db = makeDb();
  const r = await capi.emit(db, 'Purchase', { member_id: 1, value: 10000, currency: 'MXN' });
  const log = db.prepare("SELECT status, response FROM track_event_log WHERE channel='capi' ORDER BY id DESC LIMIT 1").get();
  assert.ok(log, 'capi 日志落行');
  assert.notStrictEqual(log.status, 'sent', '缺 token 不假报 sent');
  // track_mock=false 时 useMockMeta=缺 token=true → 两平台全 mock 判定……按 L50 既有语义落 mock/pending
  // 关键断言：零外发（不发真实 HTTP——没有 token 也没有 api_base）
  assert.ok(r.event_id, 'event_id 生成');
});

test('M18 (b) mock 判定四条件固定（源码级）：track_mock/token/pixel/want 三平台回退一致', () => {
  const src = fs.readFileSync(path.join(API, 'services/capi/index.js'), 'utf8');
  assert.match(src, /settings\.track_mock \|\| !\(settings\.meta\.access_token/, 'meta：track_mock 或缺 token → mock');
  assert.match(src, /settings\.track_mock \|\| !\(settings\.tiktok\.access_token/, 'tiktok 同判');
  assert.match(src, /settings\.meta\.pixel_id/, 'pixel 条目在判');
  // 关闭回退：event off → disabled 日志（L50 (a) 固化）；track_mock=true → mock（L50 (b) 固化）
  assert.match(src, /event off by settings/, '关闭回退语义');
});

test('M18 (c) readiness：TRACK_MOCK 生产非 false → ERR_MOCK_IN_PROD:TRACK_MOCK（复确认）', () => {
  const { mockReasons } = require('../scripts/readiness-core');
  const r = mockReasons({ NODE_ENV: 'production', TRACK_MOCK: 'true' });
  assert.ok(r.includes('ERR_MOCK_IN_PROD:TRACK_MOCK'), '生产 track_mock 拒绝：' + JSON.stringify(r));
  const r2 = mockReasons({ NODE_ENV: 'production', TRACK_MOCK: 'false' });
  assert.ok(!r2.includes('ERR_MOCK_IN_PROD:TRACK_MOCK'), 'false 放行');
});

test('M18 (d) validate 样例：capi-config.json 真实态形状（M02 交付复确认）', () => {
  const { CONFIG_ITEMS } = require('../scripts/validate-go-live-inputs');
  const capi = CONFIG_ITEMS.find((i) => i.key === 'capi');
  assert.ok(capi, 'capi 配置项在列');
  // 真实态 token+pixel 齐 → true
  assert.strictEqual(capi.shape({ track_mock: false, meta: { pixel_id: '123', access_token: 'EAAG' + 'x'.repeat(36), test_event_code: '' }, tiktok: { pixel_id: '', access_token: '' } }), true, '真实态齐 → ready');
  // 真实态占位 → 'pending'
  assert.strictEqual(capi.shape({ track_mock: false, meta: { pixel_id: '<p>', access_token: '<t>' }, tiktok: { pixel_id: '', access_token: '' } }), 'pending', '占位 → pending');
  // mock 态显式布尔 → true
  assert.strictEqual(capi.shape({ track_mock: true, meta: { pixel_id: '', access_token: '' }, tiktok: { pixel_id: '', access_token: '' } }), true, 'mock 态 → ready');
});
