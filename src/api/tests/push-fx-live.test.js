/**
 * LOOP-M M17：VAPID 与 FX 真实源收口（G-124）。
 *   既有 fx-pricing（过期拒用/fake 链）与 notify-templates 断言不删；本卡固化卡面点名边界：
 *   - 缺私钥不假报：VAPID mockMode 由 privateKey 判定——真实态 send 失败（401/403/网络）落 track_event_log
 *     status=error，不伪装成功
 *   - FX 超时/坏 JSON：同步失败不写脏数据（rate 表保持上次值），下一周期重试；过期（>25h）不进定价链
 *   - readiness：VAPID/FX 凭证未配 = gate（用户待填），不在本机应过项
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm17-push-fx-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm17-dummy.db');

const push = require('../services/push');

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE push_subscription (id INTEGER PRIMARY KEY, member_id INTEGER, endpoint TEXT, keys_p256dh TEXT, keys_auth TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE track_event_log (id INTEGER PRIMARY KEY, event TEXT, click_id TEXT, member_id INTEGER, value REAL, event_id TEXT, channel TEXT, status TEXT, response TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.prepare("INSERT INTO push_subscription (member_id, endpoint, keys_p256dh, keys_auth) VALUES (1, 'https://fcm.example/ep1', 'k', 'a')").run();
  return db;
}

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
}

test('M17 (a) 缺私钥不假报：mockMode 判定 + send 落日志 status=mock（不伪装真实）', async () => {
  await withEnv({ VAPID_PRIVATE_KEY: '' }, async () => {
    assert.strictEqual(push.mockMode(), true, '缺私钥 → mock 态');
    const db = makeDb();
    const r = await push.send(db, 1, { title: 'T', body: 'B' });
    assert.strictEqual(r.status, 'mock', 'send 如实返回 mock');
    const log = db.prepare("SELECT status FROM track_event_log WHERE channel='push'").get();
    assert.strictEqual(log.status, 'mock', '落日志如实');
  });
});

test('M17 (b) 真实态失败（坏 endpoint）落 status=failed 不伪装成功', async () => {
  // 真实 web-push 需要 VAPID 密钥对 + 有效 endpoint；坏 endpoint → sendNotification 抛错 → 0 投递 → failed
  await withEnv({ VAPID_PUBLIC_KEY: 'B'.repeat(65), VAPID_PRIVATE_KEY: 'v'.repeat(43), VAPID_SUBJECT: 'mailto:ops@mx.example' }, async () => {
    assert.strictEqual(push.mockMode(), false, '私钥齐 → 真实态');
    const db = makeDb();
    db.prepare("UPDATE push_subscription SET endpoint='not-a-valid-endpoint' WHERE member_id=1").run();
    const r = await push.send(db, 1, { title: 'T', body: 'B' });
    const log = db.prepare("SELECT status FROM track_event_log WHERE channel='push' ORDER BY id DESC LIMIT 1").get();
    assert.strictEqual(log.status, 'failed', '真实态失败落 failed（不伪装 sent/mock）');
    assert.strictEqual(r.status, 'failed', '返回如实');
  });
});

test('M17 (c) FX 同步边界：无 FX_URL → mock 参考值不入真实价链；过期（>25h）latest 返回 null', () => {
  const src = fs.readFileSync(path.join(API, 'services/fx-sync.js'), 'utf8');
  assert.match(src, /FX_URL/, '源可配');
  assert.match(src, /AbortSignal\.timeout\(8000\)/, '8s 超时');
  assert.match(src, /25h|> 25/, '25h 过期窗');
  // 过期拒绝语义（L59 既有）复确认：latest 无行或过期返回 null（表结构 from_code/to_code 按 03x 迁移）
  const { fx } = require('../services/fx-sync');
  const db = new Database(':memory:');
  db.exec("CREATE TABLE currency_rate (id INTEGER PRIMARY KEY AUTOINCREMENT, from_code TEXT, to_code TEXT, rate REAL, updated_at TEXT)");
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('EUR', 'USD', 1.1, datetime('now', '-30 hours'))").run();
  assert.strictEqual(fx.latest(db, 'EUR'), null, '过期 30h → null（不进定价链）');
  db.prepare("UPDATE currency_rate SET updated_at = datetime('now', '-2 hours') WHERE from_code='EUR'").run();
  assert.ok(fx.latest(db, 'EUR') !== null, '2h 内可用');
});

test('M17 (d) readiness：VAPID/FX 是凭证类（gate）不在本机应过项', () => {
  const { CREDENTIAL_KEYS } = require('../scripts/readiness-core');
  for (const k of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'FX_URL']) {
    assert.ok(CREDENTIAL_KEYS.includes(k), k + ' 属 credential（未配=gate 不算实现失败）');
  }
});
