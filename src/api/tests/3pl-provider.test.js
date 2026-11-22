// L06：3PL Provider 抽象测试（mock 零回归 / 生产禁 mock 面单 / estafeta 预接线）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const legacyMock = require('../services/3pl-mock');
const threePL = require('../services/3pl');
const estafeta = require('../services/3pl/estafeta');

const ENV_KEYS = ['NODE_ENV', 'TPL_MODE', 'ALLOW_MOCK_IN_PROD', 'ESTAFETA_KEY', 'ESTAFETA_URL'];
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

const row = (status) => ({ shipping_id: 'S1', label_no: 'ESTABC', carrier: 'estafeta', status });

test('缺省 mock 态（非生产）：EST 面单 + 状态机 + 轨迹形状（零回归）', async () => {
  delete process.env.TPL_MODE;
  delete process.env.NODE_ENV;
  assert.strictEqual(threePL.mode(), 'mock');
  const label = await threePL.createLabel('estafeta');
  assert.ok(label.startsWith('EST'));
  assert.strictEqual(legacyMock.FLOW, (await import('../services/3pl/mock.js')).FLOW, '兼容转发同一实现');
  assert.strictEqual(threePL.advance('queued'), 'picked');
  const view = await threePL.trackView(row('in_transit'));
  assert.strictEqual(view.status, 'in_transit');
  assert.strictEqual(view.steps.filter((s) => s.passed).length, 3);
  assert.strictEqual(view.steps.find((s) => s.current).state, 'in_transit');
});

test('生产+mock 态（无逃生门）：createLabel 抛 ERR_MOCK_IN_PROD（不造假面单）', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  delete process.env.TPL_MODE;
  await assert.rejects(() => threePL.createLabel('estafeta'), /ERR_MOCK_IN_PROD/);
  await assert.rejects(() => threePL.trackView(row('queued')), /ERR_MOCK_IN_PROD/);
});

test('生产+逃生门开（仅预发）：mock 面单放行', async () => {
  process.env.NODE_ENV = 'production';
  process.env.ALLOW_MOCK_IN_PROD = '1';
  const label = await threePL.createLabel('estafeta');
  assert.ok(label.startsWith('EST'));
});

test('TPL_MODE=estafeta：凭证缺 → ERR_3PL_NOT_READY；凭证齐 → 走真实客户端', async () => {
  process.env.TPL_MODE = 'estafeta';
  process.env.NODE_ENV = 'production';
  assert.strictEqual(estafeta.ready(), false);
  await assert.rejects(() => threePL.createLabel('estafeta'), /ERR_3PL_NOT_READY/);
  process.env.ESTAFETA_KEY = 'ek_test_123';
  let captured = null;
  globalThis.fetch = async (url, opts) => {
    captured = { url, headers: opts.headers, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ labelNumber: 'ESTREAL001' }) };
  };
  const label = await threePL.createLabel('estafeta', { service: 'standard' });
  assert.strictEqual(label, 'ESTREAL001');
  assert.ok(captured.url.includes('/labels'));
  assert.ok(captured.headers.Authorization.includes('ek_test_123'));
  assert.strictEqual(captured.body.carrier, 'estafeta');
  // 响应无面单号字段 → ERR_3PL_SHAPE（不猜兜底）
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ foo: 1 }) });
  await assert.rejects(() => threePL.createLabel('estafeta'), /ERR_3PL_SHAPE/);
});

test('estafeta trackView：查 provider 带 provider_status；advance 本地不推步', async () => {
  process.env.TPL_MODE = 'estafeta';
  process.env.ESTAFETA_KEY = 'ek_test_123';
  globalThis.fetch = async (url) => {
    capturedUrl = url;
    return { ok: true, json: async () => ({ status: 'IN_TRANSIT' }) };
  };
  let capturedUrl = '';
  const view = await threePL.trackView(row('queued'));
  assert.ok(capturedUrl.includes('tracking'));
  assert.strictEqual(view.provider_status, 'IN_TRANSIT');
  assert.strictEqual(view.status, 'queued');
  assert.strictEqual(threePL.advance('queued'), 'queued'); // webhook 联调期前本地不推步
});
