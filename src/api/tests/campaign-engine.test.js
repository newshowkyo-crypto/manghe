// 活动引擎测试（任务卡 J11）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const engine = require('../lib/campaign-engine');

function memDb() {
  const db = new Database(':memory:');
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT DEFAULT (datetime('now')))`);
  db.prepare('INSERT INTO member (id, balance, status) VALUES (1, 0, 1)').run();
  db.prepare(`INSERT INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used)
              VALUES ('test_act', '测试活动', 'evergreen', 1, '{"amount_cents": 500}', 2000, 0)`).run();
  return db;
}

test('开关关闭时 isEnabled=false，grant 拒绝', () => {
  const db = memDb();
  assert.strictEqual(engine.isEnabled(db, 'test_act'), true);
  engine.setConfig(db, 'test_act', { enabled: false });
  assert.strictEqual(engine.isEnabled(db, 'test_act'), false);
  const r = engine.grant(db, 'test_act', 1, 500);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'disabled_or_budget');
});

test('预算耗尽 grant 拒绝并自动停', () => {
  const db = memDb();
  assert.strictEqual(engine.grant(db, 'test_act', 1, 1500).ok, true); // budget 2000
  const r2 = engine.grant(db, 'test_act', 1, 1000); // 剩 500 < 1000
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.reason, 'budget_exhausted_auto_stopped');
  assert.strictEqual(engine.getConfig(db, 'test_act').enabled, 0); // 自动停
  assert.strictEqual(engine.rewardToday(db, 'test_act'), 1500);
});

test('grant 只进 balance（红线 A1）+ 流水与预算累计', () => {
  const db = memDb();
  const r = engine.grant(db, 'test_act', 1, 500, { pool: 'prize_cash' });
  assert.strictEqual(r.ok, false);
  assert.ok(r.reason.includes('FORBIDDEN_POOL'));
  const ok = engine.grant(db, 'test_act', 1, 500);
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id = 1').get().balance, 500);
  const log = db.prepare("SELECT * FROM campaign_reward_log WHERE config_key = 'test_act'").get();
  assert.strictEqual(log.pool, 'balance');
  assert.strictEqual(log.amount, 500);
  assert.strictEqual(engine.getConfig(db, 'test_act').budget_used, 500);
  // prize_cash 全程为零
  const src = fs.readFileSync(path.resolve(__dirname, '../lib/campaign-engine.js'), 'utf-8');
  assert.ok(!/SET\s+prize_cash|INTO\s+prize_cash/.test(src));
});

test('免费类活动 device 频控（单设备 1 次/日）', () => {
  const db = memDb();
  const j1 = engine.join(db, 'test_act', 1, 'deviceA', { frequency: 'daily_device' });
  assert.strictEqual(j1.allowed, true);
  const j2 = engine.join(db, 'test_act', 2, 'deviceA', { frequency: 'daily_device' });
  assert.strictEqual(j2.allowed, false);
  assert.strictEqual(j2.reason, 'daily_device_limit');
  const j3 = engine.join(db, 'test_act', 2, 'deviceB', { frequency: 'daily_device' });
  assert.strictEqual(j3.allowed, true);
});

test('registerHandler + noop 示例机制', async () => {
  const db = memDb();
  assert.ok(engine.HANDLERS.freebox, 'freebox noop 已注册');
  const out = await engine.HANDLERS.freebox({ member_id: 1, db });
  assert.strictEqual(out.ok, true);
});

test('budgetLeft：0=不封顶', () => {
  const db = memDb();
  engine.setConfig(db, 'test_act', { budget_total: 0 });
  assert.strictEqual(engine.budgetLeft(db, 'test_act'), Infinity);
});
