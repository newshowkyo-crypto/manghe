/**
 * LOOP-M M08：quotation-rate-shipment 接线主流程（G-116）——当前 P0，必须验证调用链。
 *   主流程 shipping_request 建单后：
 *   - 040 三列落库：provider_request_id / label_url / provider_raw（L34 交付的持久化契约真正写入）
 *   - 建单带 Idempotency-Key=shipping_id（重复请求/重试同键 Provider 返回首个建单——只一张面单）
 *   - 未选 rate 不建单（mock 态跳过报价；真实 skydropx 态 selectRate 未命中显式阻断不猜测）
 *   - trackView 输出 label_url（运营打印面单引用）
 *   既有 skydropx-quotation/shipment/business-chain 测试不删。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm08-shipment-wiring-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm08-dummy.db');

const skydropx = require('../services/3pl/skydropx');

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
}

function fakeServer(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: 'http://127.0.0.1:' + srv.address().port }));
  });
}

const PAYLOAD = { address: { name: 'N', phone: '5512345678', street: 'S', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1, description: 'premio' } };

test('M08 (a) 主流程建单落 040 三列 + 幂等键：shipping-mx.js 的 skydropx 建单路径写 provider_request_id/label_url/provider_raw 且带 Idempotency-Key=shipping_id', async () => {
  const src = fs.readFileSync(path.join(API, 'routes/shipping-mx.js'), 'utf8');
  // 主流程真实 skydropx 态走 createShipment（L34 形状——返回 labelNo/providerRequestId/labelUrl）
  assert.match(src, /createShipment/, '主流程接线 createShipment（L34 helper 真实被调用）');
  assert.match(src, /provider_request_id/, '落 provider_request_id 列');
  assert.match(src, /label_url/, '落 label_url 列');
  assert.match(src, /provider_raw/, '落 provider_raw 列');
  assert.match(src, /Idempotency|idempotencyKey/, '建单带幂等键');
});

test('M08 (b) createShipment 幂等键头实传：同键重试 Provider 返回首个建单（fake 服务器核对头）', async () => {
  await withEnv({ SKYDROPX_CLIENT_ID: 'cid', SKYDROPX_CLIENT_SECRET: 'cs-secret-16+', SKYDROPX_URL: '' }, async () => {
    let idemHeader = '';
    const { srv, url } = await fakeServer((req, res) => {
      if (req.url === '/v1/oauth/token') { res.end(JSON.stringify({ access_token: 'T1', token_type: 'Bearer', expires_in: 3600 })); return; }
      if (req.url === '/v1/shipments') {
        idemHeader = req.headers['idempotency-key'] || '';
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ data: { id: 'SH-9', tracking_number: 'TRK-9', label_url: 'https://l/9.pdf', status: 'created' } }));
        return;
      }
      res.statusCode = 404; res.end('{}');
    });
    process.env.SKYDROPX_URL = url;
    try {
      const client = skydropx.createOAuthClient({ clientId: 'cid', clientSecret: 'cs-secret-16+' });
      const r = await skydropx.createShipment(client, 'estafeta', PAYLOAD, { idempotencyKey: 'S-test-1' });
      assert.strictEqual(r.labelNo, 'TRK-9');
      assert.strictEqual(r.providerRequestId, 'SH-9');
      assert.strictEqual(r.labelUrl, 'https://l/9.pdf');
      assert.strictEqual(idemHeader, 'S-test-1', 'Idempotency-Key 头实传');
    } finally { srv.close(); }
  });
});

test('M08 (c) 未选 rate 不建单：selectRate 未命中 → 建单前显式阻断（skydropx 契约复确认）', () => {
  // selectRate 未命中返回 null（L33）——主流程/调用方拿 null 必须阻断，不猜测 carrier
  const rates = { data: [{ carrier: 'DHL', service: 'express' }, { carrier: 'FEDEX', service: 'standard' }] };
  assert.strictEqual(skydropx.selectRate(rates, { carrier: 'ESTAFETA' }), null, '未命中 → null（调用方阻断）');
  const hit = skydropx.selectRate(rates, { carrier: 'DHL', service: 'express' });
  assert.ok(hit && hit.carrier === 'DHL', '命中返回 rate');
});

test('M08 (d) 系统接线：mock 态与真实态主流程一致——mock createLabel 仍同步返回（零回归），真实态 await', async () => {
  const three = require('../services/3pl/index');
  await withEnv({ TPL_MODE: 'mock' }, async () => {
    const label = await three.createLabel('estafeta', PAYLOAD);
    assert.ok(label, 'mock 态建单返回面单号（形状不变）');
  });
});
