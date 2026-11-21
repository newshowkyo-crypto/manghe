// 风控规则测试（任务卡 K13）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const risk = require('../lib/risk-rules');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now', '-1 day')), updated_at TEXT)`);
  db.exec(`CREATE TABLE mxpay_order (pay_id TEXT PRIMARY KEY, member_id INTEGER, channel TEXT, amount BIGINT, bonus BIGINT DEFAULT 0, status TEXT DEFAULT 'pending', provider_txn_id TEXT, voucher_json TEXT, country_code TEXT, created_at TEXT, expires_at TEXT, paid_at TEXT, response TEXT)`);
  db.exec(`CREATE TABLE cashout (id INTEGER PRIMARY KEY, cashout_id TEXT UNIQUE, member_id INTEGER, amount BIGINT, fee BIGINT, clabe TEXT, clabe_name TEXT, status TEXT DEFAULT 'review', kyc_ok INTEGER DEFAULT 0, uif_report_required INTEGER DEFAULT 0, uma_snapshot REAL, audit_admin_id INTEGER, audit_note TEXT, spei_ref TEXT, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE attribution (id INTEGER PRIMARY KEY, click_id TEXT, ref_code TEXT, campaign TEXT, ad_id TEXT, zone TEXT, creative TEXT, ttclid TEXT, fbclid TEXT, gclid TEXT, utm_source TEXT, utm_medium TEXT, ip TEXT, ua TEXT, device_fp TEXT, member_id INTEGER, landing TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, updated_at TEXT)`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY, open_id TEXT, member_id INTEGER, box_id INTEGER, server_seed_id INTEGER, client_seed TEXT, nonce INTEGER, ticket INTEGER, goods_id INTEGER, created_at TEXT)`);
  db.exec(`CREATE TABLE campaign_reward_log (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, amount BIGINT, pool TEXT, biz_ref TEXT, created_at TEXT)`);
  db.exec(`CREATE TABLE risk_alert (id INTEGER PRIMARY KEY, type TEXT, level TEXT DEFAULT 'warning', member_id INTEGER, content TEXT, is_read INTEGER DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.prepare('INSERT INTO member (id, status) VALUES (1, 1)').run();
  return db;
}

test('规则1：新号首提比例超阈值告警', () => {
  const db = memDb();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status) VALUES ('P1', 1, 'spei', 50000, 0, 'paid')`).run();
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('C1', 1, 49000, 1500, '002180000000000009', 'X', 'paid')`).run();
  const a = risk.ruleFirstWithdraw(db, 1);
  console.log('DBG rule1:', JSON.stringify(a), 'th:', JSON.stringify(risk.thresholds(db)));
  assert.ok(a && a.rule === 'first_withdraw_ratio' && a.severity === 'high');
  // 老号（>7d）不告警
  db.prepare(`UPDATE member SET created_at = datetime('now', '-30 days') WHERE id = 1`).run();
  assert.strictEqual(risk.ruleFirstWithdraw(db, 1), null);
});

test('规则2：同源多号图（≥3 号且有充值）告警', () => {
  const db = memDb();
  for (let i = 0; i < 3; i++) {
    db.prepare(`INSERT INTO attribution (click_id, ip, device_fp, member_id) VALUES ('k${i}', '9.9.9.9', 'fpX', ${10 + i})`).run();
    db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, status) VALUES ('PK${i}', ${10 + i}, 'spei', 50000, 'paid')`).run();
  }
  db.prepare(`INSERT INTO attribution (click_id, ip, device_fp, member_id) VALUES ('self', '9.9.9.9', 'fpX', 1)`).run();
  const a = risk.ruleSameSourceGraph(db, 1);
  assert.ok(a && a.rule === 'same_source_graph');
});

test('规则3：24h 回购次数超阈值告警', () => {
  const db = memDb();
  for (let i = 0; i < 16; i++) {
    db.prepare(`INSERT INTO prize_record (id, order_no, member_id, status, value_basis, updated_at) VALUES (${100 + i}, 'O${i}', 1, 1, 1000, datetime('now', '-1 hour'))`).run();
  }
  const a = risk.ruleRecycleAbnormal(db, 1);
  assert.ok(a && a.rule === 'recycle_count_24h');
});

test('evaluate 幂等（当日同规则只写一次）', () => {
  const db = memDb();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status) VALUES ('P1', 1, 'spei', 50000, 0, 'paid')`).run();
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('C1', 1, 49000, 1500, '002180000000000009', 'X', 'paid')`).run();
  const a1 = risk.evaluate(db, 1);
  const a2 = risk.evaluate(db, 1);
  assert.ok(a1.length > 0);
  assert.strictEqual(a2.length, 0); // 幂等
  assert.strictEqual(db.prepare('SELECT count(*) c FROM risk_alert').get().c, a1.length);
});
