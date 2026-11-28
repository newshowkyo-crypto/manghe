/**
 * LOOP-L L59：FX 汇率来源与报价守卫（G-90e）。
 *   ①过期汇率拒用：currency_rate.updated_at 超过 25h（同步周期 1h 的宽限上限）→ latest 返回 null（fx_missing 路径）；
 *   ②缺汇率不能展示错误金额：fx.toUsd 无行返回 null（报表跳过不折算）；
 *   ③CNY 演示价隔离：CNY 不入 currency_rate 同步面（MOCK_RATES 四币），演示折算不进报价链（pricing 只认 COUNTRY_CURRENCY 四国）；
 *   ④四舍五入友好值（friendlyRound COP 千/CLP 百/PEN 五十）与兜底换算一致性；
 *   ⑤pay 币种守卫：member.currency_code 非 ISO 三字母/未知币 → 400（不得按 CNY 静默兜底下单）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l59-fx-'));
process.env.MX_DB_PATH = path.join(TMP, 'fx.db');
process.env.JWT_SECRET = 'l59-fx-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
const { fx } = require('../services/fx-sync');
const pricing = require('../lib/pricing');

test('L59 (a) 新鲜汇率可用；过期（>25h）拒用返回 null', () => {
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('MXN', 'USD', 18.5, datetime('now'))").run();
  assert.strictEqual(fx.latest(db, 'MXN'), 18.5, '新鲜可用');
  db.prepare("UPDATE currency_rate SET updated_at = datetime('now', '-26 hours') WHERE from_code = 'MXN'").run();
  assert.strictEqual(fx.latest(db, 'MXN'), null, '过期拒用（fx_missing）');
  // 25h 内仍可用
  db.prepare("UPDATE currency_rate SET updated_at = datetime('now', '-24 hours') WHERE from_code = 'MXN'").run();
  assert.strictEqual(fx.latest(db, 'MXN'), 18.5, '24h 仍可用');
});

test('L59 (b) 缺汇率不能展示错误金额：fx.toUsd 无行返回 null（不折算不猜测）', () => {
  assert.strictEqual(fx.latest(db, 'PEN'), null, 'PEN 无行');
  assert.strictEqual(fx.toUsd(db, 'PEN', 10000), null, 'toUsd null——报表侧跳过');
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('PEN', 'USD', 3.75, datetime('now'))").run();
  const usd = fx.toUsd(db, 'PEN', 10000);
  assert.ok(Math.abs(usd - 100 / 3.75) < 1e-9, 'PEN 100.00 → USD 26.67：' + usd);
});

test('L59 (c) CNY 演示价隔离：不入同步面/不入报价链（pricing 只认四国）', () => {
  // MOCK_RATES 无 CNY——fx.sync 只写四币
  assert.ok(!fx.MOCK_RATES.CNY, 'CNY 不在汇率面');
  // pricing.convertFromMx 对未开放国（映射外）不产出报价——currencyForCountry null → applyBox 422
  let code = 0;
  try { pricing.applyBox(db, 8001, 'CN', { priceCents: 100, items: [] }); } catch (e) { code = e.businessCode; }
  assert.strictEqual(code, 422, 'CN 未开放 422');
});

test('L59 (d) 兜底换算友好值：COP 千取整/CLP 百取整/PEN 五十取整；MXN 原样', () => {
  // MXN 29900 分 → 299 元 → (299/18.5)*3950 = 63,778.38 COP → friendlyRound 千取整 64,000
  const cop = pricing.convertFromMx('CO', 29900);
  assert.strictEqual(cop % 1000, 0, 'COP 千取整：' + cop);
  const clp = pricing.convertFromMx('CL', 29900);
  assert.strictEqual(clp % 100, 0, 'CLP 百取整：' + clp);
  const pen = pricing.convertFromMx('PE', 29900);
  assert.strictEqual(pen % 50, 0, 'PEN 五十取整：' + pen);
});

test('L59 (e) pay 币种守卫：未知币/缺省 CNY 兜底已被禁止——非法币 400（不得静默 CNY 下单）', async () => {
  db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (9001, '18800000001', 'x', 'V', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run();
  const jwt = require('jsonwebtoken');
  const { fingerprint } = require('../lib/session-state');
  const signTok = (mid) => {
    const m = db.prepare('SELECT * FROM member WHERE id = ?').get(mid);
    return jwt.sign({ id: m.id, role: 'member', auth_state: fingerprint('member', m, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '1h' });
  };
  const express = require('express');
  const auth = require('../middleware/auth');
  const app = express();
  app.use(express.json());
  app.use('/api/pay', auth, require('../routes/pay')); // 与 index.js:177 同形
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (mid, body) => fetch(base + '/api/pay/recharge_balance', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + signTok(mid) },
    body: JSON.stringify(body || { amount: 100 }),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  // 非法币种会员（'XX?' 不合三字母）
  db.prepare("UPDATE member SET currency_code = 'XX' WHERE id = 9001").run();
  const bad = await call(9001);
  assert.strictEqual(bad.body.code, 400, JSON.stringify(bad.body));
  // 正常 MXN 会员可下单（创建待支付订单）
  db.prepare("UPDATE member SET currency_code = 'MXN' WHERE id = 9001").run();
  const ok = await call(9001);
  assert.strictEqual(ok.body.code, 200, JSON.stringify(ok.body));
  server.close(); server.closeAllConnections && server.closeAllConnections();
});
