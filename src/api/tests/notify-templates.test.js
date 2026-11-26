// LOOP-K N34：通知模板（西语+G-63）入库测试。
// ① 模拟态（push.send 真实 mock 分支）不外发：fetch/web-push 桩 0 调用、track_event_log mock 行、返回形状不变；
// ② 短信 mock 与真实通道缺凭证 → fetch 0 调用、provider mock；
// ③ 推送真实态失败 → 不抛、failed 日志落库；
// ④ 四处模板（flash/追回×2/OXXO/smsText）+ welcome_stack 弹窗文字逐条无汉字、findBannedWording 无命中。
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n34-'));
process.env.MX_DB_PATH = path.join(TMP, 'notify.db');
const { findBannedWording } = require('./helpers/banned-wording');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE mxpay_order (pay_id TEXT PRIMARY KEY, member_id INTEGER, channel TEXT, amount BIGINT, bonus BIGINT DEFAULT 0, status TEXT DEFAULT 'pending', provider_txn_id TEXT, voucher_json TEXT, country_code TEXT, created_at TEXT, expires_at TEXT, paid_at TEXT, response TEXT, reminded_at DATETIME NULL)`);
  db.exec(`CREATE TABLE campaign_config (id INTEGER PRIMARY KEY, key TEXT UNIQUE, name TEXT, category TEXT, enabled INTEGER DEFAULT 0, config TEXT, budget_total BIGINT DEFAULT 0, budget_used BIGINT DEFAULT 0, start_at TEXT, end_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE campaign_participation (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, device_fp TEXT, joined_at TEXT)`);
  db.exec(`CREATE TABLE campaign_reward_log (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, amount BIGINT, pool TEXT, biz_ref TEXT, created_at TEXT)`);
  db.exec(`CREATE TABLE push_subscription (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER, endpoint TEXT, created_at TEXT)`);
  db.exec(`CREATE TABLE recall_touch (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER, touch_no INTEGER, channel TEXT, status TEXT, sent_at TEXT)`);
  db.exec(`CREATE TABLE track_event_log (id INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT, click_id TEXT, member_id INTEGER, value NUMERIC, event_id TEXT, channel TEXT, status TEXT, response TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE track_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, value TEXT, updated_at TEXT)`);
  return db;
}

let fetchCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (...a) => { fetchCalls.push(String(a[0])); return { ok: true, status: 200, json: async () => ({}) }; };

after(() => {
  globalThis.fetch = realFetch;
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('N34 ① 推送模拟态（真实 mock 分支）：fetch 桩 0 调用、mock 日志一行、返回 {status:"mock"}', async () => {
  fetchCalls = [];
  delete process.env.VAPID_PRIVATE_KEY;
  const db = memDb();
  const push = require('../services/push');
  assert.ok(push.mockMode(), '无 VAPID_PRIVATE_KEY = mock 态');
  const r = await push.send(db, 1, { title: 'Bonus por apertura activo', body: 'Por tiempo limitado…' });
  assert.deepStrictEqual(r, { status: 'mock' }, '返回形状不变');
  assert.strictEqual(fetchCalls.length, 0, '模拟态不产生任何外部请求');
  const row = db.prepare("SELECT member_id, status, response FROM track_event_log WHERE status = 'mock'").get();
  assert.ok(row, 'track_event_log 有 mock 行');
  assert.ok(row.response.includes('Bonus por apertura activo'), '负载在日志里');
});

test('N34 ② 短信：mock 与真实通道缺凭证 → fetch 0 调用、provider mock', async () => {
  fetchCalls = [];
  const sms = require('../services/sms');
  process.env.SMS_PROVIDER = 'mock';
  const r1 = await sms.send('5215512345678', '123456');
  assert.strictEqual(fetchCalls.length, 0, 'mock 态 fetch 0 调用');
  assert.strictEqual(r1.provider, 'mock');
  process.env.SMS_PROVIDER = 'twilio';
  delete process.env.TWILIO_ACCOUNT_SID;
  const r2 = await sms.send('5215512345678', '123456');
  assert.strictEqual(fetchCalls.length, 0, '凭证不齐 fetch 0 调用');
  assert.strictEqual(r2.provider, 'mock');
  delete process.env.SMS_PROVIDER;
});

test('N34 ③ 推送真实态失败：私钥配了公钥空 → 不抛、failed 日志落库；完整密钥+sendNotification 抛错 → 同样 failed 不抛', async () => {
  const db = memDb();
  db.prepare("INSERT INTO push_subscription (member_id, endpoint) VALUES (1, '{\"endpoint\":\"https://ep/2\"}')").run();
  const push = require('../services/push');
  const wp = require('web-push'); // api 自带依赖（K11）
  const origSend = wp.sendNotification;
  process.env.VAPID_PRIVATE_KEY = 'test-private-key-for-n34-01';
  delete process.env.VAPID_PUBLIC_KEY;
  let r = await push.send(db, 1, { title: 'T', body: 'B' });
  assert.strictEqual(r.status, 'failed', '公钥空 → failed');
  assert.ok(db.prepare("SELECT count(*) c FROM track_event_log WHERE status = 'failed'").get().c >= 1, 'failed 日志已落库');
  process.env.VAPID_PUBLIC_KEY = 'test-public-key-for-n34-B';
  process.env.VAPID_SUBJECT = 'mailto:test@example.com';
  wp.sendNotification = async () => { throw new Error('n34 injected failure'); };
  r = await push.send(db, 1, { title: 'T', body: 'B' });
  assert.strictEqual(r.status, 'failed', 'send 抛错 → failed 不上抛');
  assert.ok(db.prepare("SELECT count(*) c FROM track_event_log WHERE status = 'failed'").get().c >= 2, '发送异常也落 failed 日志（per-subscription 内部捕获后 ok=0）');
  wp.sendNotification = origSend;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_SUBJECT;
});

test('N34 ④ 四处模板 + welcome_stack 弹窗文字逐条无汉字、findBannedWording 无命中', async () => {
  const sms = require('../services/sms');
  // (a) flash-window sweepNotify 模板（源码提取——模拟态 push.send 落日志取真实负载）
  const db = memDb();
  delete process.env.VAPID_PRIVATE_KEY;
  const push = require('../services/push');
  const payloads = [];
  const flash = require('../lib/campaigns/flash-window');
  // sweepNotify 的模板在 push.send 调用参数里——mock 态 send 只落日志；改从源码正则提取 title/body 常量
  const flashSrc = fs.readFileSync(path.join(__dirname, '../lib/campaigns/flash-window.js'), 'utf8');
  const flashM = flashSrc.match(/title:\s*'([^']+)',\s*body:\s*'([^']+)'/);
  assert.ok(flashM, 'flash 模板提取');
  payloads.push({ src: 'flash', title: flashM[1], body: flashM[2] });
  // (b) 追回两触点
  const recallSrc = fs.readFileSync(path.join(__dirname, '../lib/recall-sequence.js'), 'utf8');
  for (const m of recallSrc.matchAll(/title:\s*'([^']+)',\s*body:\s*'([^']+)'/g)) {
    payloads.push({ src: 'recall', title: m[1], body: m[2] });
  }
  // (c) OXXO 提醒
  const oxxoSrc = fs.readFileSync(path.join(__dirname, '../routes/callback-mx.js'), 'utf8');
  const oxxoM = oxxoSrc.match(/title:\s*'([^']+)',\s*body:\s*`([^`]+)`/);
  assert.ok(oxxoM, 'OXXO 模板提取');
  payloads.push({ src: 'oxxo', title: oxxoM[1], body: oxxoM[2].replace(/\$\{tail\}/, '1234').replace(/\$\{mins\}/, '15') });
  // 断言
  assert.ok(payloads.length >= 4, '模板条数：' + payloads.length);
  for (const p of payloads) {
    for (const field of ['title', 'body']) {
      assert.ok(!/[\u3400-\u4DBF\u4E00-\u9FFF]/.test(p[field]), p.src + '.' + field + ' 无汉字：' + p[field]);
      assert.deepStrictEqual(findBannedWording(p[field]), [], p.src + '.' + field + ' 禁词 0：' + p[field]);
    }
  }
  const all = payloads.map((p) => p.title + ' ' + p.body).join(' | ');
  assert.ok(all.includes('Bonus por apertura activo'), '闪电窗新文案');
  assert.ok(all.includes('cupón de MX$20'), '追回触点 1 文案（券概念，非必得承诺）');
  assert.ok(all.includes('Pago OXXO pendiente'), 'OXXO 提醒保留');
  // (d) smsText
  const text = sms.smsText('123456');
  assert.ok(!/[\u3400-\u4DBF\u4E00-\u9FFF]/.test(text), 'smsText 无汉字');
  assert.deepStrictEqual(findBannedWording(text), [], 'smsText 禁词 0');
  assert.ok(text.includes('código'), '重音符号写对');
  // (e) welcome_stack 弹窗文字（子进程种子后读库）
  const { execFileSync } = require('child_process');
  const cfgDb = new Database(process.env.MX_DB_PATH);
  cfgDb.exec(`CREATE TABLE IF NOT EXISTS campaign_config (id INTEGER PRIMARY KEY, key TEXT UNIQUE, name TEXT, category TEXT, enabled INTEGER DEFAULT 0, config TEXT, budget_total BIGINT DEFAULT 0, budget_used BIGINT DEFAULT 0, start_at TEXT, end_at TEXT, updated_at TEXT)`);
  cfgDb.close();
  execFileSync(process.execPath, ['scripts/seed-campaign-defaults.js'], { env: { ...process.env }, cwd: path.join(__dirname, '..') });
  const fileDb = new Database(process.env.MX_DB_PATH);
  const row = fileDb.prepare("SELECT config FROM campaign_config WHERE key = 'welcome_stack'").get();
  fileDb.close();
  assert.ok(row, 'welcome_stack 已灌');
  const popups = JSON.parse(row.config).popups || [];
  assert.ok(popups.length >= 4, '弹窗数：' + popups.length);
  for (const p of popups) {
    for (const field of ['text', 'cta']) {
      if (typeof p[field] !== 'string') continue;
      assert.ok(!/[\u3400-\u4DBF\u4E00-\u9FFF]/.test(p[field]), '弹窗文字无汉字：' + p[field]);
      assert.deepStrictEqual(findBannedWording(p[field]), [], '弹窗文字禁词 0：' + p[field]);
    }
  }
});
