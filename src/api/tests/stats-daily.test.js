// H04：7 日趋势端点（三序列日期连续+数值正确）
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

test('H04：daily 三序列（夹具 2 天数据→当日有值、昨日 0、日期连续）', () => {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`); // 003 ALTER 依赖
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY, open_id TEXT, member_id INTEGER, box_id INTEGER, server_seed_id INTEGER, client_seed TEXT, nonce INTEGER, ticket TEXT, goods_id INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/019_mxpay_currency')(db);
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  db.prepare("INSERT INTO member (balance_mx, created_at) VALUES (1, ?)").run(today + ' 10:00:00');
  db.prepare("INSERT INTO member (balance_mx, created_at) VALUES (1, ?)").run(yesterday + ' 10:00:00');
  db.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, currency, created_at) VALUES ('P1', 1, 'spei', 50000, 0, 'paid', 'MXN', ?)").run(today + ' 11:00:00');
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES ('F1', 1, 8001, 1, 'c', 1, 't', 1, ?)").run(today + ' 12:00:00');
  db.close();

  const layer = ROUTER.stack.find((l) => l.route && l.route.path === '/stats/daily');
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ query: { days: '7' }, headers: {} }, { json: (b) => { out = b; } });
  assert.strictEqual(out.code, 200);
  const { days, deposits, registers, opens } = out.data;
  assert.strictEqual(days.length, 7);
  assert.strictEqual(days[days.length - 1], today, '末位=今天（连续）');
  assert.strictEqual(deposits[today], 50000);
  assert.strictEqual(registers[today], 1);
  assert.strictEqual(registers[yesterday], 1);
  assert.strictEqual(opens[today], 1);
});
