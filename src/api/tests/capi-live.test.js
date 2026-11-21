// CAPI 真发请求体断言 + 心跳幂等（任务卡 J31）
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const capi = require('../services/capi');
const heartbeat = require('../services/capi/roas-heartbeat');

// fetch 捕获层（不外发；断言请求体）
let captured = [];
function installFetchMock() {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    captured.push({ url, body: opts && opts.body ? JSON.parse(opts.body) : null, headers: opts && opts.headers });
    return { ok: true, text: async () => '{"mock":true}', status: 200 };
  };
  return () => { globalThis.fetch = orig; };
}

function memDb(withCreds) {
  const db = new Database(':memory:');
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  const s = capi.defaultSettings();
  s.track_mock = !withCreds;
  if (withCreds) {
    s.meta = { pixel_id: 'PIXEL123', access_token: 'EAA-token-xyz9876', test_event_code: 'TESTCODE1' };
    s.tiktok = { pixel_id: 'TTPIXEL', access_token: 'TTtoken-abc9876', test_event: 'TTTEST1' };
  }
  capi.setSettings(db, s);
  return db;
}

test('真发请求体：Meta Graph（event_id/test_code/value 口径）', async () => {
  const restore = installFetchMock();
  captured = [];
  const db = memDb(true);
  const r = await capi.emit(db, 'FirstDeposit', { click_id: 'c_z_c_1732180000', member_id: 1, value: 40000, currency: 'MXN', ip: '1.2.3.4', ua: 'UA1' });
  restore();
  assert.strictEqual(r.dispatched.filter((d) => d.status === 'sent').length, 2);
  const meta = captured.find((c) => c.url.includes('graph.facebook.com'));
  assert.ok(meta, 'Meta 请求已发');
  assert.ok(meta.url.includes('PIXEL123') && meta.url.includes('access_token=EAA-token-xyz9876'));
  assert.strictEqual(meta.body.data[0].event_id, r.event_id);
  assert.strictEqual(meta.body.data[0].event_name, 'Purchase'); // FirstDeposit → Meta 'Purchase' 映射
  assert.strictEqual(meta.body.data[0].custom_data.value, 400); // 分 → 主单位
  assert.strictEqual(meta.body.data[0].custom_data.currency, 'MXN');
  assert.strictEqual(meta.body.data[0].action_source, 'website');
  assert.strictEqual(meta.body.test_event_code, 'TESTCODE1');
});

test('真发请求体：TikTok（ttclid callback_url 原值透传）', async () => {
  const restore = installFetchMock();
  captured = [];
  const db = memDb(true);
  const r = await capi.emit(db, 'FirstOpen', { click_id: 'tt_z_c_99_1732180099', ttclid: 'TTCLID-RAW-99', member_id: 1, value: 9900 });
  restore();
  const tt = captured.find((c) => c.url.includes('business-api.tiktok.com'));
  assert.ok(tt, 'TikTok 请求已发');
  assert.strictEqual(tt.headers['X-Access-Token'], 'TTtoken-abc9876');
  assert.strictEqual(tt.body.event_source_id, 'TTPIXEL');
  assert.strictEqual(tt.body.data[0].event, 'FirstOpen'); // 主转化不可改名
  assert.strictEqual(tt.body.data[0].event_id, r.event_id);
  assert.strictEqual(tt.body.data[0].context.ad.callback_url, 'tt_z_c_99_1732180099');
  assert.strictEqual(tt.body.data[0].properties.value, 99);
  assert.strictEqual(tt.body.test_event, 'TTTEST1');
});

test('event_id 双回传去重（同一 event_id 两次 emit 只发一轮）', async () => {
  const restore = installFetchMock();
  captured = [];
  const db = memDb(true);
  const fixed = crypto.randomUUID();
  await capi.emit(db, 'Purchase', { member_id: 1, value: 10000, event_id: fixed });
  const n1 = captured.length;
  await capi.emit(db, 'Purchase', { member_id: 1, value: 10000, event_id: fixed });
  restore();
  assert.strictEqual(n1, 2);
  assert.strictEqual(captured.length, n1); // 第二轮零请求
});

test('ROAS 心跳：T+1h 到点聚合净充值 + 幂等', async () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  capi.setSettings(db, capi.defaultSettings());
  db.prepare("INSERT INTO member (id, status) VALUES (1, 1)").run();
  db.prepare(`INSERT INTO attribution (click_id, member_id, landing, created_at)
              VALUES ('roas_c_z_c_1732180000', 1, 'main', datetime('now', '-2 hours'))`).run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, provider_txn_id)
              VALUES ('PR1', 1, 'spei', 50000, 10000, 'paid', 'TXNROAS1')`).run();
  const sent1 = await heartbeat.sweep(db);
  assert.strictEqual(sent1.length, 1); // 仅 T+1h 到点
  assert.strictEqual(sent1[0].net, 40000); // 净充值口径（amount−bonus）
  const sent2 = await heartbeat.sweep(db);
  assert.strictEqual(sent2.length, 0); // 幂等：event_id 已记录
  const log = db.prepare("SELECT event, value FROM track_event_log WHERE event LIKE 'ROAS_UPDATE'").all();
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0].value, 40000);
});

test('Register 事件映射（hash(phone) 语义字段位）', () => {
  const s = capi.defaultSettings();
  assert.ok(s.events.Register.on);
  assert.strictEqual(s.events.Register.meta, 'CompleteRegistration');
});
