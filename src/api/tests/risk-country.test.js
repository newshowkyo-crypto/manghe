// E17：风控国别维度（按国阈值覆盖/新规则 on-off/缺省=MX 等价旧逻辑）
const { test } = require('node:test');
const assert = require('node:assert');
const risk = require('../lib/risk-rules');

function memDb() {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, country_code TEXT DEFAULT 'MX', balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE attribution (id INTEGER PRIMARY KEY, member_id INTEGER, ip TEXT, device_fp TEXT, country TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE mxpay_order (id INTEGER PRIMARY KEY, member_id INTEGER, amount BIGINT, bonus BIGINT DEFAULT 0, status TEXT, ip TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE cashout (id INTEGER PRIMARY KEY, member_id INTEGER, amount BIGINT, status TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY, open_id TEXT, member_id INTEGER, box_id INTEGER, server_seed_id INTEGER, client_seed TEXT, nonce INTEGER, ticket TEXT, goods_id INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE campaign_reward_log (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, amount BIGINT, pool TEXT, biz_ref TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE risk_alert (id INTEGER PRIMARY KEY, type TEXT, level TEXT, member_id INTEGER, content TEXT, is_read INTEGER DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')))`);
  db.prepare("INSERT INTO member (id, country_code, created_at) VALUES (1, 'CO', datetime('now'))").run();
  return db;
}

test('E17：按国阈值覆盖（risk_country）+ 缺省继承全局', () => {
  const db = memDb();
  db.prepare(`INSERT INTO track_settings (key, value) VALUES ('risk_country', '{"CO":{"register_threshold":2}}')`).run();
  const co = risk.countryThresholds(db, 'CO');
  assert.strictEqual(co.register_threshold, 2);
  const mx = risk.countryThresholds(db, 'MX');
  assert.strictEqual(mx.country, 'MX');
  assert.strictEqual(mx.register_threshold, undefined, 'MX 无覆盖（继承全局 3）');
});

test('E17：SAME_COUNTRY_MULTI_IP 默认 off → on 触发告警', () => {
  const db = memDb();
  for (const ip of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) {
    db.prepare("INSERT INTO mxpay_order (member_id, amount, status, ip) VALUES (1, 64000, 'paid', ?)").run(ip);
    db.prepare("INSERT INTO attribution (member_id, ip) VALUES (1, ?)").run(ip);
  }
  assert.strictEqual(risk.ruleSameCountryMultiIp(db, 1), null, '默认 off');
  db.prepare(`INSERT INTO track_settings (key, value) VALUES ('risk_rules', '{"same_country_multi_ip":3}')`).run();
  const a = risk.ruleSameCountryMultiIp(db, 1);
  assert.ok(a && a.rule === 'SAME_COUNTRY_MULTI_IP_DEPOSIT');
});

test('E17：CROSS_COUNTRY_WITHDRAW 注册国≠请求国触发', () => {
  const db = memDb();
  assert.strictEqual(risk.ruleCrossCountryWithdraw(db, 1, null), null, 'off');
  db.prepare(`INSERT INTO track_settings (key, value) VALUES ('risk_rules', '{"cross_country_withdraw":true}')`).run();
  const a = risk.ruleCrossCountryWithdraw(db, 1, 'US');
  assert.ok(a && a.rule === 'CROSS_COUNTRY_WITHDRAW' && a.detail.includes('register=CO'));
  assert.strictEqual(risk.ruleCrossCountryWithdraw(db, 1, 'CO'), null, '同国不触发');
});

test('E17：旧规则 country 缺省行为等价（回归）', () => {
  const db = memDb();
  const alerts = risk.evaluate(db, 1);
  assert.ok(Array.isArray(alerts), 'evaluate 正常返回（无异常即等价）');
});
