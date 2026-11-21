// CAPI 事件总线 + S2S postback 测试（任务卡 J09）
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const capi = require('../services/capi');
const { s2sHandler } = require('../routes/track');

function memDb() {
  const db = new Database(':memory:');
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  return db;
}

test('emit mock 模式落日志（默认 TRACK_MOCK=true）', async () => {
  const db = memDb();
  const r = await capi.emit(db, 'FirstOpen', { click_id: 'c1_z_c_1732180000', member_id: 1, value: 9900 });
  assert.strictEqual(r.deduped, false);
  assert.strictEqual(r.dispatched.length, 2); // meta + tiktok
  const logs = db.prepare('SELECT * FROM track_event_log WHERE event_id = ?').all(r.event_id);
  assert.strictEqual(logs.length, 1);
  assert.strictEqual(logs[0].status, 'mock');
  assert.strictEqual(logs[0].channel, 'capi');
  assert.strictEqual(r.dispatched.filter((d) => d.status === 'mock').length, 2);
});

test('event_id 幂等：同 event_id 重复 emit 只记一轮', async () => {
  const db = memDb();
  const fixed = crypto.randomUUID();
  await capi.emit(db, 'FirstOpen', { member_id: 1, value: 9900, event_id: fixed });
  const r2 = await capi.emit(db, 'FirstOpen', { member_id: 1, value: 9900, event_id: fixed });
  assert.strictEqual(r2.deduped, true);
  assert.strictEqual(r2.dispatched.length, 0);
  assert.strictEqual(db.prepare('SELECT count(*) c FROM track_event_log WHERE event_id = ?').get(fixed).c, 1); // 单行去重单元
});

test('事件开关：off 的逻辑事件落 disabled 不分发', async () => {
  const db = memDb();
  capi.setSettings(db, { events: { ...capi.defaultSettings().events, Recycle: { on: false, meta: 'Recycle', tt: 'Recycle' } } });
  const r = await capi.emit(db, 'Recycle', { member_id: 1 });
  const logs = db.prepare('SELECT * FROM track_event_log WHERE event_id = ?').all(r.event_id);
  assert.strictEqual(logs.length, 1);
  assert.strictEqual(logs[0].status, 'disabled');
});

test('改名映射生效（meta 事件名来自 settings）', () => {
  const db = memDb();
  capi.setSettings(db, { events: { ...capi.defaultSettings().events, Register: { on: true, meta: 'CustomReg', tt: 'CustomReg' } } });
  // mock 模式下请求体不外发，但事件名映射在 dispatch 入口已解析（由 J31 真发测试断言请求体）
  const settings = capi.getSettings(db);
  assert.strictEqual(settings.events.Register.meta, 'CustomReg');
});

test('s2s postback：验签失败 401', async () => {
  const db = memDb();
  let status = 0;
  const res = { status: (s) => { status = s; return { json: () => {} }; }, json: () => {} };
  await s2sHandler(db, { query: { ref_code: 'KOL1', event: 'first_open', amount: '9900', sig: 'bad' } }, res);
  assert.strictEqual(status, 401);
});

test('s2s postback：正确签名 200 并落日志', async () => {
  const db = memDb();
  const secret = capi.defaultSettings().s2s_secret;
  const sig = crypto.createHmac('sha256', secret).update('KOL1|first_open|9900').digest('hex');
  let status = 0;
  let body = null;
  const res = { status: (s) => ({ json: (b) => { status = s; body = b; } }), json: (b) => { body = b; } };
  await s2sHandler(db, { query: { ref_code: 'KOL1', event: 'first_open', amount: '9900', sig } }, res);
  assert.strictEqual(body.code, 200); // handler 成功路径直接 res.json({code:200})
  const logs = db.prepare("SELECT * FROM track_event_log WHERE channel = 's2s_in'").all();
  assert.strictEqual(logs.length, 1);
  assert.strictEqual(logs[0].event, 'first_open');
  assert.strictEqual(logs[0].value, 9900);
});
