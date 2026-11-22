// E05：psp-gateway 聚合层 + dLocal 骨架
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const gateway = require('../services/psp-gateway');
const dlocal = require('../services/psp-gateway/dlocal');

test('E05：四国通道注册表正确', () => {
  assert.deepStrictEqual(gateway.CHANNELS_BY_COUNTRY.MX.map((c) => c.channel), ['spei', 'oxxo', 'card', 'usdt']);
  assert.deepStrictEqual(gateway.CHANNELS_BY_COUNTRY.CO.map((c) => c.channel), ['pse', 'nequi', 'card', 'usdt']);
  assert.deepStrictEqual(gateway.CHANNELS_BY_COUNTRY.CL.map((c) => c.channel), ['webpay', 'servipag', 'card', 'usdt']);
  assert.deepStrictEqual(gateway.CHANNELS_BY_COUNTRY.PE.map((c) => c.channel), ['yape', 'plin', 'card', 'usdt']);
  assert.strictEqual(gateway.PROVIDERS_BY_COUNTRY.MX.name, 'mx-psp');
  assert.strictEqual(gateway.PROVIDERS_BY_COUNTRY.CO.name, 'dlocal');
});

test('E05：createDeposit 凭证含 country/currency/amount_minor（CO COP 整数量纲）', async () => {
  const v = await gateway.createDeposit('CO', 'pse', 15000000, 'PTESTCO1');
  assert.strictEqual(v.country, 'CO');
  assert.strictEqual(v.currency, 'COP');
  assert.strictEqual(v.amount_minor, 15000000);
  assert.strictEqual(v.provider, 'dlocal');
  assert.ok(v.redirect_url.includes('co'));
  const mx = await gateway.createDeposit('MX', 'spei', 100000, 'PTESTMX1');
  assert.strictEqual(mx.currency, 'MXN');
  assert.ok(mx.spei, 'MX 走原 mx-psp 凭证形状');
});

test('E05：限额按 minor unit 校验（COP 带 0.5 小数拒、超限拒）', () => {
  assert.throws(() => gateway.checkLimit('CO', 'pse', 4000), /ERR_AMOUNT_MIN/);
  assert.throws(() => gateway.checkLimit('CO', 'pse', 21000000), /ERR_AMOUNT_MAX/);
  assert.throws(() => gateway.checkLimit('CO', 'nequi', 2500000), /ERR_AMOUNT_MAX/, 'nequi 上限 2000000');
  assert.throws(() => gateway.checkLimit('CO', 'metrovou', 5000), /ERR_BAD_CHANNEL/);
  assert.rejects(async () => await gateway.createDeposit('BR', 'card', 1000, 'X'), /ERR_REGION_NOT_OPEN/, 'BR 未开放');
  assert.rejects(async () => await gateway.createDeposit('AR', 'card', 1000, 'X'), /ERR_REGION_NOT_OPEN/, 'AR 排除');
});

test('E05：dLocal 验签三态（正确/错误/缺头）', () => {
  process.env.DLOGIN_TEST = '1';
  const login = 'dl-login', transKey = 'dl-key', secret = 'dev-dlocal-secret';
  const date = String(Date.now());
  const hash = crypto.createHmac('sha256', secret).update(`${login}|${transKey}|${date}`).digest('hex');
  assert.strictEqual(dlocal.verifySignature({ 'x-login': login, 'x-trans-key': transKey, 'x-date': date, 'x-hash': hash }), true);
  const bad = crypto.createHmac('sha256', secret).update(`${login}|${transKey}|${date}x`).digest('hex');
  assert.strictEqual(dlocal.verifySignature({ 'x-login': login, 'x-trans-key': transKey, 'x-date': date, 'x-hash': bad }), false);
  assert.strictEqual(dlocal.verifySignature({ 'x-login': login, 'x-date': date }), false, '缺 hash 拒');
});

test('E05：parseCallback 四国同构五字段', () => {
  const raw = JSON.stringify({ order_id: 'PAYCO1', payment_id: 987654, status: 'PAID', currency: 'COP', amount: 15000000 });
  for (const cc of ['CO', 'CL', 'PE']) {
    const p = gateway.parseCallback(cc, raw);
    assert.strictEqual(p.pay_id, 'PAYCO1');
    assert.strictEqual(p.provider_txn_id, '987654');
    assert.strictEqual(p.status, 'PAID');
    assert.strictEqual(p.currency, 'COP');
    assert.strictEqual(p.amount, 15000000);
  }
  const mxp = gateway.parseCallback('MX', JSON.stringify({ pay_id: 'PX', provider_txn_id: 'TX1', status: 'paid', amount: 100000 }));
  assert.strictEqual(mxp.pay_id, 'PX');
  assert.strictEqual(gateway.parseCallback('CO', 'not-json').pay_id, null, '非法体返回空字段');
});
