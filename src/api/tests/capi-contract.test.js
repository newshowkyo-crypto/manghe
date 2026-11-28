/**
 * LOOP-L L50：CAPI 配置与回传队列契约（G-85）。
 *   ①关闭不外发：event off / track_mock=true → 零 HTTP 外发，日志 disabled/mock；
 *   ②脱敏 payload：fake Meta endpoint 收到的 user_data.em/ph 为 SHA-256 hex（小写化/数字归一），明文 PII 不出网；
 *   ③重复 event_id 幂等（双回传去重单元不变）；
 *   ④失败重试：429/网络失败 → failed 落日志；retryDispatch 重发成功 → sent（channel=capi_retry，原行不动）。
 *   fake endpoint：本地 http server 顶替 graph.facebook.com（settings.meta.api_base 注入——生产缺省不设）。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'l50-capi-'));
process.env.MX_DB_PATH = path.join(TMP, 'capi.db');
process.env.JWT_SECRET = 'l50-capi-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
const capi = require('../services/capi');
const meta = require('../services/capi/meta');

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---- fake Meta endpoint：记录 payload，可编程响应码 ----
const hits = [];
let respondStatus = 200;
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    hits.push({ url: req.url, body: body ? JSON.parse(body) : null });
    res.statusCode = respondStatus;
    res.end(respondStatus === 200 ? JSON.stringify({ event_id: 'x', message: 'ok' }) : JSON.stringify({ error: { message: 'rate limited', code: 4 } }));
  });
});

test.before(async () => { await new Promise((r) => fake.listen(0, '127.0.0.1', r)); });
const fakeBase = () => 'http://127.0.0.1:' + fake.address().port;

const noMock = () => capi.setSettings(db, {
  track_mock: false,
  meta: { pixel_id: 'PX-L50', access_token: 'tk-l50', test_event_code: '', api_base: fakeBase() },
});

test('L50 (a) 关闭不外发：event off → 零外发，日志 disabled', async () => {
  noMock();
  capi.setSettings(db, { events: { ...capi.getSettings(db).events, Register: { on: false, meta: 'CompleteRegistration', tt: 'Register' } } });
  hits.length = 0;
  const r = await capi.emit(db, 'Register', { member_id: 9001, value: 0 });
  assert.strictEqual(hits.length, 0, '零外发');
  const log = db.prepare("SELECT * FROM track_event_log WHERE event_id = ?").get(r.event_id);
  assert.strictEqual(log.status, 'disabled');
});

test('L50 (b) track_mock=true 不外发（联调期默认）', async () => {
  capi.setSettings(db, { track_mock: true });
  hits.length = 0;
  await capi.emit(db, 'Purchase', { member_id: 9001, value: 50000 });
  assert.strictEqual(hits.length, 0);
  const log = db.prepare("SELECT status FROM track_event_log ORDER BY id DESC LIMIT 1").get();
  assert.strictEqual(log.status, 'mock');
});

test('L50 (c) fake endpoint 收到脱敏 payload：em/ph 为 SHA-256，明文 PII 不出网', async () => {
  noMock();
  hits.length = 0;
  const r = await capi.emit(db, 'FirstDeposit', {
    member_id: 9001, value: 100000, currency: 'MXN',
    email: '  User@Example.COM ', phone: '+52 55 1234 5678', ip: '203.0.113.9', ua: 'l50-agent',
  });
  assert.strictEqual(hits.length, 1, '恰一次外发：' + hits.length);
  const ud = hits[0].body.data[0].user_data;
  assert.strictEqual(ud.em, sha256('user@example.com'), 'email 小写化后哈希');
  assert.strictEqual(ud.ph, sha256('525512345678'), 'phone 归一数字后哈希');
  assert.ok(!JSON.stringify(hits[0].body).includes('User@Example'), '明文 email 不出网');
  assert.ok(!JSON.stringify(hits[0].body).includes('+52 55'), '明文 phone 不出网');
  assert.strictEqual(hits[0].body.data[0].event_id, r.event_id, 'event_id 双回传去重单元');
  const log = db.prepare("SELECT status FROM track_event_log WHERE event_id = ?").get(r.event_id);
  assert.strictEqual(log.status, 'sent');
});

test('L50 (d) 重复 event_id 幂等：deduped 不外发', async () => {
  noMock();
  hits.length = 0;
  const fixed = crypto.randomUUID();
  await capi.emit(db, 'Purchase', { member_id: 9001, value: 100, event_id: fixed });
  const n = hits.length;
  const r2 = await capi.emit(db, 'Purchase', { member_id: 9001, value: 100, event_id: fixed });
  assert.strictEqual(r2.deduped, true);
  assert.strictEqual(hits.length, n, '外发次数不变');
});

test('L50 (e) 429/token 失效 → failed 落日志；retry 重发成功 sent', async () => {
  noMock();
  hits.length = 0;
  respondStatus = 429;
  const r = await capi.emit(db, 'Purchase', { member_id: 9001, value: 70000 });
  const failedRow = db.prepare("SELECT id, status FROM track_event_log WHERE event_id = ? AND channel = 'capi'").get(r.event_id);
  assert.strictEqual(failedRow.status, 'failed', '429 → failed');
  // 重试：恢复 200
  respondStatus = 200;
  const rr = await capi.retryDispatch(db, failedRow.id);
  assert.strictEqual(rr.status, 'sent', JSON.stringify(rr));
  const retryRow = db.prepare("SELECT status, channel FROM track_event_log WHERE id = ?").get(rr.log_id);
  assert.strictEqual(retryRow.channel, 'capi_retry');
  assert.strictEqual(retryRow.status, 'sent');
  assert.ok(hits.length >= 2, 'fake endpoint 至少收到首试+重试');
  // 非 failed 行不可重试
  let threw = false;
  try { await capi.retryDispatch(db, 999999); } catch (e) { threw = true; }
  assert.ok(threw, '不存在的日志重试 → 报错');
});

test('L50 (f) 网络失败容错：不可达 endpoint → failed 且不崩', async () => {
  capi.setSettings(db, { meta: { pixel_id: 'PX-L50', access_token: 'tk-l50', test_event_code: '', api_base: 'http://127.0.0.1:9' } });
  const r = await capi.emit(db, 'Recycle', { member_id: 9001, value: 3000 });
  const log = db.prepare("SELECT status, response FROM track_event_log WHERE event_id = ? AND channel = 'capi'").get(r.event_id);
  assert.strictEqual(log.status, 'failed');
  assert.ok(log.response.length > 0, 'response 留诊断');
});

test.after(async () => { try { fake.close(); } catch { /* 清理 */ } });
