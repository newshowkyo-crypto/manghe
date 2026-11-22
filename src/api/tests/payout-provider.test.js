// L05：出金 Provider 抽象测试（mock 原样迁入零回归 / real 未实现回滚 / 生产禁 mock）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const cashoutLib = require('../lib/cashout');
const payoutSvc = require('../services/payout');

const ENV_KEYS = ['NODE_ENV', 'PAYOUT_MODE', 'ALLOW_MOCK_IN_PROD'];
let saved = {};
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; });
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/007_mx_kyc')(db);
  require('../migrations/016_mx_cashout_boost')(db);
  require('../migrations/023_cashout_country')(db); // E13：country/currency 列
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 0, 100000, 1)').run();
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at)
              VALUES ('CO-L5', 1, 50000, 1500, '002180000000000009', 'TEST', 'approved', 'MX', 'MXN', datetime('now'), datetime('now'))`).run();
  return db;
}

test('缺省 mock 态（非生产）：payout CX 前缀 + transition paid 正常（零回归主证据）', () => {
  delete process.env.PAYOUT_MODE;
  delete process.env.NODE_ENV;
  assert.strictEqual(payoutSvc.mode(), 'mock');
  const r = payoutSvc.payout(null, { id: 1, country: 'MX' });
  assert.ok(r.spei_ref.startsWith('CX'));
  assert.strictEqual(r.provider, 'MOCK_STP');
  const db = memDb();
  cashoutLib.transition(db, 'CO-L5', 'paid', { admin_id: 9 });
  const row = db.prepare("SELECT status, spei_ref FROM cashout WHERE cashout_id='CO-L5'").get();
  assert.strictEqual(row.status, 'paid');
  assert.ok(row.spei_ref.startsWith('CX'));
});

test('PAYOUT_MODE=real：无预创建 transition 拒绝（PRECREATE_REQUIRED，D-J2 两步版）且回滚 approved', async () => {
  process.env.PAYOUT_MODE = 'real';
  delete process.env.GENERIC_PAYOUT_BASE_URL;
  assert.strictEqual(payoutSvc.real.ready(), false);
  const db = memDb();
  // 预创建（凭证缺）→ NOT_READY
  const row0 = db.prepare("SELECT * FROM cashout WHERE cashout_id='CO-L5'").get();
  await assert.rejects(() => payoutSvc.real.payout(db, row0), /ERR_PAYOUT_NOT_READY/);
  // 未预创建直接 transition → 拒绝，无回执绝不落 paid
  assert.throws(() => cashoutLib.transition(db, 'CO-L5', 'paid', { admin_id: 9 }), /ERR_PAYOUT_PRECREATE_REQUIRED/);
  const row = db.prepare("SELECT status, spei_ref FROM cashout WHERE cashout_id='CO-L5'").get();
  assert.strictEqual(row.status, 'approved');
  assert.strictEqual(row.spei_ref, null);
});

test('生产+mock 态（无逃生门）：transition paid 抛 ERR_MOCK_IN_PROD，状态留 approved（可重试）', () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  delete process.env.PAYOUT_MODE;
  const db = memDb();
  assert.throws(() => cashoutLib.transition(db, 'CO-L5', 'paid', { admin_id: 9 }), /ERR_MOCK_IN_PROD/);
  assert.strictEqual(db.prepare("SELECT status FROM cashout WHERE cashout_id='CO-L5'").get().status, 'approved');
});

test('生产+逃生门开（仅预发）：mock 放行，paid 正常', () => {
  process.env.NODE_ENV = 'production';
  process.env.ALLOW_MOCK_IN_PROD = '1';
  delete process.env.PAYOUT_MODE;
  const db = memDb();
  cashoutLib.transition(db, 'CO-L5', 'paid', { admin_id: 9 });
  assert.strictEqual(db.prepare("SELECT status FROM cashout WHERE cashout_id='CO-L5'").get().status, 'paid');
});
