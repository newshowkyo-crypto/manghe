// L08：OXXO 未付挽留提醒测试（窗口命中/一次性/非命中路径/push MOCK 不外发）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { runOxxoReminderTick } = require('../routes/callback-mx');
const runMigration025 = require('../migrations/025_mxpay_reminded_at');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  require('../migrations/003_mx_funds_prizes')(db);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  const r = runMigration025(db);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(runMigration025(db).ok, true); // 迁移幂等
  return db;
}

function addOrder(db, { payId, channel = 'oxxo', status = 'pending', minsToExpire = 20, reminded = false }) {
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at, reminded_at)
    VALUES (?, 1, ?, ?, 0, ?, datetime('now'), datetime('now', ?), ?)`)
    .run(payId, channel, 50000, status, `+${minsToExpire} minutes`, reminded ? new Date().toISOString() : null);
}

test('窗口内 pending OXXO：提醒一次 + reminded_at 落库 + push MOCK 落日志不外发', () => {
  const db = memDb();
  addOrder(db, { payId: 'POXXO-AB12', minsToExpire: 20 });
  const n = runOxxoReminderTick(db);
  assert.strictEqual(n, 1);
  assert.ok(db.prepare("SELECT reminded_at FROM mxpay_order WHERE pay_id='POXXO-AB12'").get().reminded_at);
  const log = db.prepare("SELECT * FROM track_event_log WHERE event='push' AND member_id=1").get();
  assert.ok(log, 'push mock 日志未落');
  assert.strictEqual(log.status, 'mock');
  assert.ok(log.response.includes('AB12'), '文案含券号尾号 4 位');
  assert.strictEqual(runOxxoReminderTick(db), 0); // 重复跑不重复提醒
});

test('窗口外/已付/已过期/非 OXXO 不提醒', () => {
  const db = memDb();
  addOrder(db, { payId: 'P-EXPIRED', minsToExpire: -5 });     // 已过期（窗口条件 expires_at > now 不含）
  addOrder(db, { payId: 'P-PAID', status: 'paid' });          // 已付
  addOrder(db, { payId: 'P-SPEI', channel: 'spei' });         // 非 OXXO
  addOrder(db, { payId: 'P-NOWIN', minsToExpire: 29, reminded: false });
  // P-NOWIN 在 30 分钟券 + 默认 2h 窗口内会命中——用配置收窄窗口验证「窗口外不提醒」
  db.prepare("INSERT OR REPLACE INTO track_settings (key, value, updated_at) VALUES ('mxpay', '{\"reminder_window_hours\":0.1}', datetime('now'))").run();
  const n = runOxxoReminderTick(db);
  assert.strictEqual(n, 0, JSON.stringify(db.prepare("SELECT pay_id, channel, status, expires_at FROM mxpay_order").all()));
});

test('窗口收窄后：剩余 ≤ 窗口的单命中，剩余 > 窗口的不命中', () => {
  const db = memDb();
  db.prepare("INSERT OR IGNORE INTO track_settings (key, value, updated_at) VALUES ('mxpay', '{\"reminder_window_hours\":0.2}', datetime('now'))").run();
  addOrder(db, { payId: 'P-NEAR', minsToExpire: 10 });  // 10min ≤ 12min 窗口 → 提醒
  addOrder(db, { payId: 'P-FAR', minsToExpire: 25 });   // 25min > 12min → 不提醒
  const n = runOxxoReminderTick(db);
  assert.strictEqual(n, 1);
  assert.ok(db.prepare("SELECT reminded_at FROM mxpay_order WHERE pay_id='P-NEAR'").get().reminded_at);
  assert.strictEqual(db.prepare("SELECT reminded_at FROM mxpay_order WHERE pay_id='P-FAR'").get().reminded_at, null);
});

test('无 push 订阅（MOCK 态）也标记 reminded_at（防反复扫）', () => {
  const db = memDb();
  addOrder(db, { payId: 'P-NOSUB', minsToExpire: 15 });
  runOxxoReminderTick(db); // 无 push_subscription 行
  assert.ok(db.prepare("SELECT reminded_at FROM mxpay_order WHERE pay_id='P-NOSUB'").get().reminded_at);
});
