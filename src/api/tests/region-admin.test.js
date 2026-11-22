// E15：admin 国别配置（BR/AR 硬拦 / config 往返 / 通道覆盖生效）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'region-admin-e15.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const ROUTER = require('../routes/admin-mx');

function call(routePath, method, body) {
  const layer = ROUTER.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ body, query: {}, headers: {} }, { json: (b) => { out = b; } });
  return out;
}

function setupDb() {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.close();
}

test('E15：BR/AR 塞进 open → 服务端 422 硬拦', () => {
  setupDb();
  const r = call('/region/config', 'post', { region_policy: { maintenance: [], open: ['MX', 'CO', 'BR', 'AR'] } });
  assert.strictEqual(r.code, 422);
  assert.ok(/ERR_REGION_HARD_BLOCKED/.test(r.msg));
});

test('E15：config 写读往返 + cashout_country 覆盖', () => {
  const r = call('/region/config', 'post', { region_policy: { maintenance: ['BR'], open: ['MX', 'CO', 'CL', 'PE'] }, cashout_country: { co: { fee: 250000, min: 1500000 } } });
  assert.strictEqual(r.code, 200);
  assert.deepStrictEqual(r.data.region_policy.open, ['MX', 'CO', 'CL', 'PE']);
  assert.strictEqual(r.data.cashout_country.CO.fee, 250000);
  // 生效于 effectivePolicy
  const cc = require('../lib/cashout-country');
  assert.strictEqual(cc.effectivePolicy(getDB(), 'CO').fee, 250000, '覆盖层生效');
  assert.strictEqual(cc.effectivePolicy(getDB(), 'MX').fee, 1500, 'MX 无覆盖走默认');
});

test('E15：GET 回读 + 通道注册表随行', () => {
  const r = call('/region/config', 'get', null);
  assert.strictEqual(r.code, 200);
  assert.ok(r.data.channels.CO && r.data.channels.CO.length === 4);
  assert.deepStrictEqual(r.data.hard_blocked, ['BR', 'AR']);
});
