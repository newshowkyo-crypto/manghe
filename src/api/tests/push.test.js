// push + 追回序列测试（任务卡 K11）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const pushSvc = require('../services/push');
const recall = require('../lib/recall-sequence');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE mxpay_order (pay_id TEXT PRIMARY KEY, member_id INTEGER, channel TEXT, amount BIGINT, bonus BIGINT DEFAULT 0, status TEXT DEFAULT 'pending', provider_txn_id TEXT, voucher_json TEXT, country_code TEXT, created_at TEXT, expires_at TEXT, paid_at TEXT, response TEXT)`);
  db.exec(`CREATE TABLE campaign_config (id INTEGER PRIMARY KEY, key TEXT UNIQUE, name TEXT, category TEXT, enabled INTEGER DEFAULT 0, config TEXT, budget_total BIGINT DEFAULT 0, budget_used BIGINT DEFAULT 0, start_at TEXT, end_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE campaign_participation (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, device_fp TEXT, joined_at TEXT)`);
  db.exec(`CREATE TABLE campaign_reward_log (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, amount BIGINT, pool TEXT, biz_ref TEXT, created_at TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/014_mx_push')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.prepare(`INSERT INTO member (id, status, created_at) VALUES (1, 1, datetime('now', '-25 hours'))`).run();
  return db;
}

test('订阅幂等（endpoint 冲突 upsert）', () => {
  const db = memDb();
  for (let i = 0; i < 2; i++) {
    db.prepare(`INSERT INTO push_subscription (member_id, endpoint, keys_json, created_at)
                VALUES (?, 'https://push.example/ep1', '{}', datetime('now'))
                ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id`).run(1);
  }
  assert.strictEqual(db.prepare('SELECT count(*) c FROM push_subscription').get().c, 1);
});

test('MOCK sweep：触点1 落日志 + 券 grant（≤24h 未触发的目标）', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO push_subscription (member_id, endpoint, keys_json) VALUES (1, 'https://p/1', '{}')`).run();
  const sent = await recall.sweep(db);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].touch, 1);
  assert.strictEqual(sent[0].granted, 2000);
  const log = db.prepare("SELECT status FROM track_event_log WHERE channel = 'push'").get();
  assert.strictEqual(log.status, 'mock'); // 无 VAPID 私钥 → MOCK
  const reward = db.prepare("SELECT amount FROM campaign_reward_log WHERE config_key = 'recall_voucher'").get();
  assert.strictEqual(reward.amount, 2000);
});

test('触点幂等：重跑 sweep 不重复发', async () => {
  const db = memDb();
  await recall.sweep(db);
  const sent2 = await recall.sweep(db);
  assert.strictEqual(sent2.length, 0); // 触点1 已完成，触点2 未到时（+4h）
});

test('已充值会员不在目标集', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, status) VALUES ('PX', 1, 'spei', 50000, 'paid')`).run();
  const sent = await recall.sweep(db);
  assert.strictEqual(sent.length, 0);
});
