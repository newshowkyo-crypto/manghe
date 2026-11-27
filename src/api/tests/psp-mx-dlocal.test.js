// L04：MX 收款 dLocal 预接线测试（MX_PROVIDER 切换 / usdt 真实态剔除 / 生产禁 mock）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const gateway = require('../services/psp-gateway');
const dlocal = require('../services/psp-gateway/dlocal');

const ENV_KEYS = ['NODE_ENV', 'MX_PROVIDER', 'DLOCAL_MOCK', 'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'DLOCAL_SANDBOX'];
let saved = {};
let realFetch = null;
beforeEach(() => {
  saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k];
  realFetch = globalThis.fetch;
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  globalThis.fetch = realFetch;
});

function stubFetch(payload) {
  let captured = null;
  globalThis.fetch = async (url, opts) => {
    captured = { url, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => payload };
  };
  return () => captured;
}

test('缺省态：MX 走 mx-psp 模拟（零回归），通道表含 usdt', async () => {
  delete process.env.MX_PROVIDER;
  assert.strictEqual(gateway.mxProviderName(), 'mock');
  const v = await gateway.createDeposit('MX', 'spei', 50000, 'PDEF1');
  assert.strictEqual(v.country, 'MX');
  assert.strictEqual(v.currency, 'MXN');
  assert.ok(v.spei || v.voucher, JSON.stringify(v).slice(0, 120)); // mx-psp spei 凭证形状（v.spei.clabe/reference）
  assert.strictEqual(gateway.channelsForCountry('MX').length, 4);
});

test('MX_PROVIDER=dlocal：createDeposit 走 client（真实态），usdt 被拒', async () => {
  process.env.MX_PROVIDER = 'dlocal';
  process.env.DLOCAL_MOCK = 'off';
  process.env.DLOCAL_LOGIN = 'l'.repeat(8);
  process.env.DLOCAL_TRANS_KEY = 't'.repeat(8);
  process.env.DLOCAL_SECRET = 's'.repeat(32);
  const getCapture = stubFetch({ id: 'PAY-MX1', status: 'PENDING', redirect_url: 'https://sandbox.dlocal.com/pay/PAY-MX1' });
  const v = await gateway.createDeposit('MX', 'spei', 50000, 'PDL1');
  const captured = getCapture();
  assert.strictEqual(v.provider, 'dlocal');
  assert.strictEqual(v.mock, false);
  assert.strictEqual(v.redirect_url, 'https://sandbox.dlocal.com/pay/PAY-MX1');
  assert.strictEqual(v.currency, 'MXN');
  assert.strictEqual(v.country, 'MX');
  assert.ok(captured, 'fetch 未被调用');
  assert.strictEqual(captured.body.country, 'MX');
  assert.strictEqual(captured.body.currency, 'MXN');
  await assert.rejects(() => gateway.createDeposit('MX', 'usdt', 50000, 'PDL2'), /ERR_CHANNEL_UNAVAILABLE_REAL/);
});

test('MX_PROVIDER=dlocal：展示通道表剔除 usdt（3 通道），CO/CL/PE 不受影响', () => {
  process.env.MX_PROVIDER = 'dlocal';
  const mx = gateway.channelsForCountry('MX').map((c) => c.channel);
  assert.deepStrictEqual(mx, ['spei', 'oxxo', 'card']);
  assert.strictEqual(gateway.channelsForCountry('CO').length, 4);
  assert.strictEqual(gateway.channelsForCountry('CL').length, 4);
  assert.strictEqual(gateway.channelsForCountry('PE').length, 4);
});

test('生产+缺省 mock → MX createDeposit 抛 ERR_MOCK_IN_PROD（D-J1 不造假流水）', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  delete process.env.MX_PROVIDER;
  await assert.rejects(() => gateway.createDeposit('MX', 'spei', 50000, 'PP1'), /ERR_MOCK_IN_PROD/);
});

test('MX_PROVIDER=dlocal：回调验签/解析对 MX 单成立（gateway 层转发 dLocal，官方 Signature 头绑定原文——L20）', () => {
  process.env.MX_PROVIDER = 'dlocal';
  process.env.DLOCAL_MOCK = 'off';
  process.env.DLOCAL_LOGIN = 'mx-login';
  process.env.DLOCAL_TRANS_KEY = 'mx-trans-key';
  process.env.DLOCAL_SECRET = 's'.repeat(32);
  const date = '2026-11-28T15:00:00.000Z';
  const raw = JSON.stringify({ order_id: 'PDL1', payment_id: 'PAY-MX1', status: 'PAID', currency: 'MXN', amount: 500 });
  // 官方 V2 通知形状：Signature = HMAC(secret, x-login + x-date + rawBody)（无前缀、恒时比对）
  const signature = crypto.createHmac('sha256', 's'.repeat(32)).update('mx-login' + date + raw).digest('hex');
  const headers = { 'x-login': 'mx-login', 'x-date': date, 'signature': signature };
  assert.strictEqual(gateway.verifySignature('MX', headers, Buffer.from(raw)), true);
  const parsed = gateway.parseCallback('MX', raw);
  assert.strictEqual(parsed.pay_id, 'PDL1');
  assert.strictEqual(parsed.provider_txn_id, 'PAY-MX1');
  assert.strictEqual(parsed.status, 'PAID');
  assert.strictEqual(parsed.currency, 'MXN');
  // 错签名拒绝（Signature 错值）
  const bad = { ...headers, signature: '0'.repeat(64) };
  assert.strictEqual(gateway.verifySignature('MX', bad, Buffer.from(raw)), false);
  // 旧 x-hash 形状（旧实现成功分支）→ 真实态拒绝（L20 收口决策：旧格式仅作为明确拒绝）
  const legacy = { 'x-login': 'mx-login', 'x-trans-key': 'mx-trans-key', 'x-date': date, 'x-hash': signature };
  assert.strictEqual(gateway.verifySignature('MX', legacy, Buffer.from(raw)), false);
});
