// E06：多币种订单（deposit_quote 走 psp-gateway + channels 四国 + 未开放拒单）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'paymx-multi-e06.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const ROUTER = require('../routes/pay-mx');

function setupDb() {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE IF NOT EXISTS member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX')`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE IF NOT EXISTS track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/019_mxpay_currency')(db);
  const ins = db.prepare('INSERT INTO member (id, mobile, status, country_code) VALUES (?, ?, 1, ?)');
  ins.run(1, '18800006601', 'MX');
  ins.run(2, '18800006602', 'CO');
  ins.run(3, '18800006603', 'CL');
  ins.run(4, '18800006604', 'PE');
  ins.run(5, '18800006605', 'US'); // 未开放
  db.prepare(`INSERT OR REPLACE INTO track_settings (key, value, updated_at) VALUES ('region_policy', '{"maintenance":[],"open":["MX","CO","CL","PE"]}', datetime('now'))`).run();
  return db;
}

// LOOP-I：deposit_quote 已 async——call 变 async（quote 用 await；channels 同步兼容）
function call(routePath, method, body, userId) {
  const layer = ROUTER.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  const maybe = handle({ body, query: {}, user: { id: userId }, headers: {} }, { json: (b) => { out = b; } });
  if (maybe && typeof maybe.then === 'function') return maybe.then(() => out);
  return out;
}

test('E06：MX 回归——MXN 凭证不变', async () => {
  setupDb();
  const r = await call('/deposit_quote', 'post', { channel: 'spei', amount_mx: 100000 }, 1);
  assert.strictEqual(r.code, 200);
  assert.strictEqual(r.data.currency, 'MXN');
  assert.strictEqual(r.data.country, 'MX');
  assert.ok(r.data.spei, 'MX 原 SPEI 凭证形状保留');
  const row = getDB().prepare("SELECT currency, country_code FROM mxpay_order WHERE pay_id=?").get(r.data.pay_id);
  assert.strictEqual(row.currency, 'MXN');
  assert.strictEqual(row.country_code, 'MX');
});

test('E06：CO/CL/PE 凭证本币（COP 整数/CLP/PEN）', async () => {
  const rCO = await call('/deposit_quote', 'post', { channel: 'pse', amount_mx: 15000000 }, 2);
  assert.strictEqual(rCO.code, 200);
  assert.strictEqual(rCO.data.currency, 'COP');
  assert.strictEqual(rCO.data.amount_minor, 15000000);
  assert.ok(rCO.data.redirect_url, 'dLocal 凭证形状');
  const rCL = await call('/deposit_quote', 'post', { channel: 'webpay', amount_mx: 30000 }, 3);
  assert.strictEqual(rCL.data.currency, 'CLP');
  const rPE = await call('/deposit_quote', 'post', { channel: 'yape', amount_mx: 2000 }, 4);
  assert.strictEqual(rPE.data.currency, 'PEN');
});

test('E06：未开放国家 422；错误通道/超限 422；429 上限非 MX 生效', async () => {
  const r = await call('/deposit_quote', 'post', { channel: 'card', amount_mx: 100000 }, 5);
  assert.strictEqual(r.code, 422);
  assert.ok(/ERR_REGION_NOT_OPEN/.test(r.msg), 'US 未开放');
  const bad = await call('/deposit_quote', 'post', { channel: 'spei', amount_mx: 100000 }, 2);
  assert.strictEqual(bad.code, 422, 'CO 无 spei 通道');
  const over = await call('/deposit_quote', 'post', { channel: 'nequi', amount_mx: 2500000 }, 2);
  assert.strictEqual(over.code, 422, 'nequi 超 2000000 上限');
  // CO 用户连建 3 单后第 4 单 429（D07 上限跨国生效）
  getDB().prepare("DELETE FROM mxpay_order WHERE member_id=2").run();
  for (let i = 0; i < 3; i++) {
    const ok = await call('/deposit_quote', 'post', { channel: 'pse', amount_mx: 15000000 }, 2);
    assert.strictEqual(ok.code, 200);
  }
  const r429 = await call('/deposit_quote', 'post', { channel: 'pse', amount_mx: 15000000 }, 2);
  assert.strictEqual(r429.code, 429);
  assert.ok(/ERR_TOO_MANY_PENDING/.test(r429.msg));
});

test('E06：channels 端点按国返回通道+币种', () => {
  const mx = call('/channels', 'get', null, 1);
  assert.strictEqual(mx.data.currency, 'MXN');
  assert.ok(mx.data.channels.find((c) => c.channel === 'spei'));
  const co = call('/channels', 'get', null, 2);
  assert.strictEqual(co.data.currency, 'COP');
  assert.deepStrictEqual(co.data.channels.map((c) => c.channel), ['pse', 'nequi', 'card', 'usdt']);
  assert.ok(co.data.channels.every((c) => c.currency === 'COP'));
  const us = call('/channels', 'get', null, 5);
  assert.strictEqual(us.data.country, 'US');
});
