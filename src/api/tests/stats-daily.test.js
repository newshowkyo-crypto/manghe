// H04 + N50：7 日趋势端点（城日界 + 流水口径 + deposits_by_currency 分列）
// assertion_changes（依据 G-08、G-77）：充值数据改为钱包流水行、造数与断言按墨西哥城日界。
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'stats-daily-h04.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const ROUTER = require('../routes/admin-mx');

test('N50：daily 三序列（城日界；充值取流水 deposit；USD 分列；UTC 09:00-12:00 的行归城昨日）', () => {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, currency_code TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`); // 003 ALTER 依赖
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY, open_id TEXT, member_id INTEGER, box_id INTEGER, server_seed_id INTEGER, client_seed TEXT, nonce INTEGER, ticket TEXT, goods_id INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/019_mxpay_currency')(db);
  require('../migrations/034_wallet_ledger')(db); // N50：充值序列取流水
  const today = new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10); // 城今日
  const yesterday = new Date(new Date(today + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
  db.prepare("INSERT INTO member (balance_mx, currency_code, created_at) VALUES (1, 'MXN', ?)").run(today + ' 03:00:00'); // UTC 03:00 = 城 21:00 前一日 → 城昨日
  db.prepare("INSERT INTO member (balance_mx, currency_code, created_at) VALUES (1, 'MXN', ?)").run(today + ' 15:00:00'); // UTC 15:00 = 城 09:00 → 城今日
  db.prepare("UPDATE member SET currency_code = 'USD' WHERE id = 2").run();
  const led = (memberId, amt, at) => db.prepare(`INSERT INTO mx_wallet_ledger (member_id, pool, direction, amount_cents, source, biz_ref, balance_after_cents, created_at) VALUES (?, 'balance', 'credit', ?, 'deposit', 'x', 0, ?)`).run(memberId, amt, at);
  led(1, 50000, today + ' 15:00:00');   // UTC 15:00 = 城 09:00 → 城今日 MXN
  led(2, 7000, today + ' 16:00:00');    // UTC 16:00 = 城 10:00 → 城今日 USD（分列）
  led(1, 11111, today + ' 04:00:00');   // UTC 04:00 = 城 22:00 前一日 → 城昨日
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES ('F1', 1, 8001, 1, 'c', 1, 't', 1, ?)").run(today + ' 15:30:00');
  db.close();

  const layer = ROUTER.stack.find((l) => l.route && l.route.path === '/stats/daily');
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ query: { days: '7' }, headers: {} }, { json: (b) => { out = b; } });
  assert.strictEqual(out.code, 200);
  const { days, deposits, deposits_by_currency: byCur, registers, opens } = out.data;
  assert.strictEqual(days.length, 7);
  assert.strictEqual(days[days.length - 1], today, '末位=城今日（连续）');
  assert.strictEqual(deposits[today], 50000, 'deposits 只含 MXN');
  assert.strictEqual((byCur[today] || {}).MXN, 50000, '分列 MXN');
  assert.strictEqual((byCur[today] || {}).USD, 7000, '分列 USD');
  assert.strictEqual(deposits[yesterday] || 0, 11111, '城昨日（UTC 04:00 那笔）');
  assert.strictEqual(registers[today], 1, '城今日注册（UTC 15:00）');
  assert.strictEqual(registers[yesterday], 1, '城昨日注册');
  assert.strictEqual(opens[today], 1);
});
