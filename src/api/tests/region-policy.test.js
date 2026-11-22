// E01：region-policy 开放白名单 + BR/AR 硬拦截
// env 先于 require（db.js 在 require 时解析路径）；router-stack 直调 handler
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'region-policy-e01.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次不存在 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const ROUTER = require('../routes/track');

function setupDb() {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE IF NOT EXISTS track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS member (id INTEGER PRIMARY KEY, country_code TEXT)`);
  db.close();
}

function callPolicy({ country, geo, settings } = {}) {
  const layer = ROUTER.stack.find((l) => l.route && l.route.path === '/api/track/region-policy');
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  const db = getDB();
  if (settings) db.prepare("INSERT OR REPLACE INTO track_settings (key, value, updated_at) VALUES ('region_policy', ?, datetime('now'))").run(JSON.stringify(settings));
  const req = { query: country ? { country } : {}, headers: {}, geoCountry: geo || null };
  let out = null;
  handle(req, { json: (b) => { out = b; } });
  return out;
}

test('E01：BR/AR 硬拦截恒维护（配置塞进 open 也拒）', () => {
  setupDb();
  let r = callPolicy({ country: 'BR', settings: { maintenance: [], open: ['MX', 'CO', 'CL', 'PE', 'BR', 'AR'] } });
  assert.strictEqual(r.data.maintenance, true, 'BR 配置进 open 仍须拦截');
  assert.strictEqual(r.data.region_open, false);
  r = callPolicy({ country: 'AR', settings: { maintenance: [], open: ['MX', 'CO', 'CL', 'PE', 'AR'] } });
  assert.strictEqual(r.data.maintenance, true);
  // open 数组响应里也必须剔除硬拦截国
  r = callPolicy({ country: 'MX', settings: { maintenance: [], open: ['MX', 'CO', 'CL', 'PE', 'BR', 'AR'] } });
  assert.ok(!r.data.open.includes('BR') && !r.data.open.includes('AR'), 'open 响应不含硬拦截国');
});

test('E01：白名单开放（CO/CL/PE）与未开放国家维护', () => {
  const settings = { maintenance: [], open: ['MX', 'CO', 'CL', 'PE'] };
  for (const c of ['CO', 'CL', 'PE']) {
    const r = callPolicy({ country: c, settings });
    assert.strictEqual(r.data.maintenance, false, c + ' 应开放');
    assert.strictEqual(r.data.region_open, true);
  }
  const r2 = callPolicy({ country: 'US', settings });
  assert.strictEqual(r2.data.maintenance, true, '不在 open 名单=维护');
  const r3 = callPolicy({ country: 'MX', settings });
  assert.strictEqual(r3.data.maintenance, false);
});

test('E01：兼容旧行为——不配 open 时仅 MX 开放', () => {
  getDB().prepare("INSERT OR REPLACE INTO track_settings (key, value, updated_at) VALUES ('region_policy', ?, datetime('now'))").run(JSON.stringify({ maintenance: ['BR'] }));
  assert.strictEqual(callPolicy({ country: 'MX' }).data.maintenance, false);
  assert.strictEqual(callPolicy({ country: 'CO' }).data.maintenance, true, '旧行为：非 MX 维护');
  // 完全不配置：默认 open=['MX']
  getDB().prepare("DELETE FROM track_settings WHERE key='region_policy'").run();
  assert.strictEqual(callPolicy({ country: 'MX' }).data.maintenance, false);
  assert.strictEqual(callPolicy({ country: 'PE' }).data.maintenance, true);
  // geo 头兜底
  assert.strictEqual(callPolicy({ geo: 'CO' }).data.region, 'CO');
});
