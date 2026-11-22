// 汇率/GeoIP 测试（任务卡 K21）
const { test } = require('node:test');
const assert = require('node:assert');
const { fx, geoip, IP_TABLE } = require('../services/fx-sync');

function memDb() {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE currency_rate (id INTEGER PRIMARY KEY, from_code TEXT, to_code TEXT, rate REAL, updated_at TEXT)`);
  return db;
}

test('fx MOCK：无 FX_URL 写静态 18.5（幂等 upsert）', async () => {
  delete process.env.FX_URL;
  const db = memDb();
  await fx.sync(db);
  await fx.sync(db); // 幂等
  const rows = db.prepare("SELECT * FROM currency_rate WHERE from_code = 'MXN' AND to_code = 'USD'").all();
  assert.strictEqual(rows.length, 1); // upsert 不翻倍
  assert.strictEqual(rows[0].rate, 18.5);
});

test('geoip：X-Geo-Country 头优先 → 默认 MX（L02：整 /8 前缀表已废弃，201.x 不再判 BR）', () => {
  const mkReq = (headers, ip) => ({ headers, ip });
  const res = {}; const next = () => { res.called = true; };
  const r1 = mkReq({ 'x-geo-country': 'PE' }, '1.2.3.4');
  geoip(r1, res, next);
  assert.strictEqual(r1.geoCountry, 'PE');
  assert.strictEqual(res.called, true);
  const r2 = mkReq({}, '201.45.6.7'); // 旧版误判 BR 的段；L02 后默认 MX
  geoip(r2, res, next);
  assert.strictEqual(r2.geoCountry, 'MX');
  const r3 = mkReq({ 'x-geo-country': 'BR' }, '1.2.3.4'); // BR 拦截改走注入头（红线不变）
  geoip(r3, res, next);
  assert.strictEqual(r3.geoCountry, 'BR');
  const r4 = mkReq({}, '88.99.1.2');
  geoip(r4, res, next);
  assert.strictEqual(r4.geoCountry, 'MX');
});

test('L02：IP_TABLE 整 /8 前缀表已废弃清空（Telmex AS8151 用户不再被误判 BR）', () => {
  assert.strictEqual(IP_TABLE.length, 0);
});
