// CPA 守门测试（任务卡 J32）：超阈值停链接 / 无花费不动作
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const guard = require('../lib/channel-guard');
const capi = require('../services/capi');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  capi.setSettings(db, capi.defaultSettings());
  // 两个渠道链接
  db.prepare("INSERT INTO track_link (slug, target_url, status) VALUES ('richads_c1', 'http://x/1', 'active')").run();
  db.prepare("INSERT INTO track_link (slug, target_url, status) VALUES ('pop_c1', 'http://x/2', 'active')").run();
  // 归因：richads_c1 1 次首开（member 1 关联 campaign 归因），pop_c1 也有 1 开
  db.prepare("INSERT INTO member (id, status) VALUES (1, 1)").run();
  db.prepare("INSERT INTO member (id, status) VALUES (2, 1)").run();
  db.prepare("INSERT INTO attribution (click_id, campaign, member_id, landing) VALUES ('c_richads', 'richads_c1', 1, 'short_link')").run();
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id) VALUES ('F1', 1, 8009, 1, 'c', 1, 5, 1)").run();
  db.prepare("INSERT INTO attribution (click_id, campaign, member_id, landing) VALUES ('c_pop', 'pop_c1', 2, 'short_link')").run();
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id) VALUES ('F2', 2, 8009, 1, 'c', 1, 6, 1)").run();
  return db;
}

test('超阈值渠道：链接全 paused + guard 事件落库', async () => {
  const db = memDb();
  // richads_c1：花费 200000 分（MX$2,000）/ 1 首开 → CPA=200000 > 80000 阈值
  capi.setSettings(db, { ...capi.getSettings(db), channel_spend: { richads_c1: 200000 } });
  const actions = await guard.run(db, '2000-01-01', '2099-12-31');
  assert.strictEqual(actions.length, 1);
  assert.strictEqual(actions[0].campaign, 'richads_c1');
  assert.strictEqual(actions[0].cpa_mx, 200000);
  assert.strictEqual(actions[0].links, 1);
  assert.strictEqual(db.prepare("SELECT status FROM track_link WHERE slug = 'richads_c1'").get().status, 'paused');
  assert.strictEqual(db.prepare("SELECT status FROM track_link WHERE slug = 'pop_c1'").get().status, 'active'); // 无花费渠道不动
  const guardLog = db.prepare("SELECT value, response FROM track_event_log WHERE channel = 'channel_guard'").all();
  assert.strictEqual(guardLog.length, 1);
  assert.strictEqual(guardLog[0].value, 200000);
});

test('无花费录入渠道不判定', async () => {
  const db = memDb();
  const actions = await guard.run(db, '2000-01-01', '2099-12-31');
  assert.strictEqual(actions.length, 0);
  assert.strictEqual(db.prepare("SELECT status FROM track_link WHERE slug = 'pop_c1'").get().status, 'active');
});

test('CPA 低于阈值不动作', async () => {
  const db = memDb();
  capi.setSettings(db, { ...capi.getSettings(db), channel_spend: { richads_c1: 50000 } }); // CPA=50000 < 80000
  const actions = await guard.run(db, '2000-01-01', '2099-12-31');
  assert.strictEqual(actions.length, 0);
});
