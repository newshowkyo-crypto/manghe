// E08：member.currency_code 注册锁定 + 存量回填 + wallet 响应币种
const { test } = require('node:test');
const assert = require('node:assert');
const cur = require('../lib/currency');

// 纯逻辑层验证（applyMemberCurrency/countryFromReq），注册端点由 e2e 层覆盖
test('E08：applyMemberCurrency 白名单映射 + 未开放国兜底 MXN', () => {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, currency_code TEXT)`);
  const ins = db.prepare('INSERT INTO member (id) VALUES (?)');
  for (const id of [1, 2, 3, 4, 5]) ins.run(id);
  assert.strictEqual(cur.applyMemberCurrency(db, 1, 'MX'), 'MXN');
  assert.strictEqual(cur.applyMemberCurrency(db, 2, 'co'), 'COP', '小写归一');
  assert.strictEqual(cur.applyMemberCurrency(db, 3, 'CL'), 'CLP');
  assert.strictEqual(cur.applyMemberCurrency(db, 4, 'PE'), 'PEN');
  assert.strictEqual(cur.applyMemberCurrency(db, 5, 'US'), 'MXN', '未开放国兜底 MXN');
  assert.strictEqual(cur.applyMemberCurrency(db, 5, null), 'MXN');
});

test('E08：countryFromReq 优先级（ctry > 头 > geoip > MX）', () => {
  assert.strictEqual(cur.countryFromReq({ query: { ctry: 'CL' }, headers: { 'x-geo-country': 'CO' }, geoCountry: 'PE' }), 'CL');
  assert.strictEqual(cur.countryFromReq({ query: {}, headers: { 'x-geo-country': 'CO' }, geoCountry: 'PE' }), 'CO');
  assert.strictEqual(cur.countryFromReq({ query: {}, headers: {}, geoCountry: 'PE' }), 'PE');
  assert.strictEqual(cur.countryFromReq({ query: {}, headers: {} }), 'MX');
  assert.strictEqual(cur.countryFromReq(null), 'MX');
});

test('E08：锁定不可改语义（无更新接口=写点唯一性）', () => {
  // 静态断言：全库只有 currency.js 的 applyMemberCurrency 写 currency_code（LOOP-K N18 后唯一注册入口在 sms_login，只调 helper）
  const fs = require('fs');
  const routes = fs.readFileSync('routes/auth.js', 'utf8') + fs.readFileSync('routes/login.js', 'utf8');
  assert.ok(!/UPDATE member SET currency_code/.test(routes), '路由层禁裸写币种');
  assert.ok((routes.match(/applyMemberCurrency/g) || []).length >= 1, '注册入口经 helper');
});
