// E10：admin-track by_country_deposits USD 折算 + fx_missing（env 临时库——handler 走 getDB 单例）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'admin-report-e10.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');

test('E10：by_country_deposits USD 折算 + fx_missing', () => {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', currency_code TEXT DEFAULT 'MXN', updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/019_mxpay_currency')(db);
  db.exec(`CREATE TABLE currency_rate (id INTEGER PRIMARY KEY, from_code TEXT, to_code TEXT, rate REAL, updated_at TEXT)`);
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('COP', 'USD', 3950, datetime('now'))").run();
  db.prepare("INSERT INTO member (id, country_code, currency_code, status) VALUES (4, 'CO', 'COP', 1)").run();
  db.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, currency, created_at) VALUES ('PX1', 4, 'pse', 3950000, 0, 'paid', 'COP', datetime('now'))").run();
  db.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, currency, created_at) VALUES ('PX2', 4, 'pse', 950000, 0, 'paid', 'CLP', datetime('now'))").run();
  db.close();

  const layer = require('../routes/admin-track').stack.find((l) => l.route && l.route.path === '/track/reports');
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ query: {}, headers: {} }, { json: (b) => { out = b; } });
  const dep = out.data.by_country_deposits.find((r) => r.currency === 'COP');
  assert.ok(dep, 'COP 行在');
  assert.strictEqual(dep.usd, 1000, '3950000 COP = USD 1000');
  const noFx = out.data.by_country_deposits.find((r) => r.currency === 'CLP');
  if (noFx) assert.strictEqual(noFx.usd, null, '无汇率行 usd=null');
  assert.ok(out.data.fx_missing >= 1, 'fx_missing 计数');
});
