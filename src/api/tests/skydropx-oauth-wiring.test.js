/**
 * LOOP-M M07：Skydropx OAuth 主入口接线（G-115）。
 *   收口纪律：不能只新增未调用 helper——L32 的 createOAuthClient 必须成为 shipping 主链的实际凭证路径：
 *   - 有 SKYDROPX_CLIENT_ID/SECRET → OAuth client_credentials（token 缓存/401 单次重试）
 *   - 仅 SKYDROPX_API_KEY（旧形态兼容）→ Bearer 直用（不变）
 *   - 两者全缺 → NOT_READY 阻断，不静默降级 mock
 *   - 主链 createLabel/trackView/queryStatus 全部走统一凭证路径
 *   行为：缓存、过期刷新、401 单次重试、无 token 阻断（既有 skydropx-oauth.test 12 用例保留）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm07-skydropx-oauth-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm07-dummy.db');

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
    srv.listen(0, "127.0.0.1", () => resolve({ srv, url: "http://127.0.0.1:" + srv.address().port }));
  });
}

test('M07 (a) 主链凭证路径统一：createLabel 在 OAuth 凭证下实际走 OAuth token（不能只留旧 headers）', async () => {
  await withEnv({ SKYDROPX_CLIENT_ID: 'cid-oauth', SKYDROPX_CLIENT_SECRET: 'cs-oauth-secret-16+', SKYDROPX_URL: '' }, async () => {
    let tokenRequests = 0;
    let shipmentAuth = '';
    const { srv, url } = await fakeServer((req, res) => {
      if (req.url === '/v1/oauth/token') {
        tokenRequests += 1;
        let b = '';
        req.on('data', (c) => { b += c; });
        req.on('end', () => {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ access_token: 'OAUTH-TOKEN-1', token_type: 'Bearer', expires_in: 3600 }));
        });
        return;
      }
      if (req.url === '/v1/shipments') {
        shipmentAuth = req.headers['authorization'] || '';
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ data: { id: 'SH-1', tracking_number: 'TRK-777', label_url: 'https://labels.example/777.pdf', status: 'created' } }));
        return;
      }
      res.statusCode = 404; res.end('{}');
    });
    process.env.SKYDROPX_URL = url;
    try {
      const labelNo = await skydropx.createLabel('estafeta', { address: { name: 'N', phone: '5512345678', street: 'S', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1 } });
      assert.strictEqual(labelNo, 'TRK-777', '建单成功');
      assert.strictEqual(tokenRequests, 1, 'OAuth token 实际被请求（主链接线）');
      assert.strictEqual(shipmentAuth, 'Bearer OAUTH-TOKEN-1', '建单请求带 OAuth Bearer token');
    } finally { srv.close(); }
  });
});

test('M07 (b) 兼容回退：仅 API_KEY（无 OAuth 凭证）→ Bearer 直用旧形态（L32 兼容语义不变）', async () => {
  await withEnv({ SKYDROPX_API_KEY: 'legacy-key-1234567890', SKYDROPX_URL: '' }, async () => {
    let shipmentAuth = '';
    const { srv, url } = await fakeServer((req, res) => {
      if (req.url === '/v1/shipments') {
        shipmentAuth = req.headers['authorization'] || '';
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ tracking_number: 'TRK-LEGACY' }));
        return;
      }
      res.statusCode = 404; res.end('{}');
    });
    process.env.SKYDROPX_URL = url;
    try {
      const labelNo = await skydropx.createLabel('estafeta', { address: { name: 'N', phone: '5512345678', street: 'S', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1 } });
      assert.strictEqual(labelNo, 'TRK-LEGACY');
      assert.strictEqual(shipmentAuth, 'Bearer legacy-key-1234567890', '旧 key 直用');
    } finally { srv.close(); }
  });
});

test('M07 (c) 全缺凭证：createLabel 阻断 NOT_READY（不静默降级）', async () => {
  await withEnv({ SKYDROPX_API_KEY: '', SKYDROPX_CLIENT_ID: '', SKYDROPX_CLIENT_SECRET: '' }, async () => {
    assert.strictEqual(skydropx.ready(), false, 'ready=false');
    await assert.rejects(() => skydropx.createLabel('estafeta', { address: {}, parcel: {} }), /ERR_3PL_NOT_READY/, '显式阻断');
  });
});

test('M07 (d) 真实模式不静默降级 mock：3pl/index 对 skydropx 无凭证时的错误保持 503（非 mock 转发）', async () => {
  const three = require('../services/3pl/index');
  await withEnv({ TPL_MODE: 'skydropx', SKYDROPX_API_KEY: '', SKYDROPX_CLIENT_ID: '', SKYDROPX_CLIENT_SECRET: '' }, async () => {
    assert.strictEqual(three.mode(), 'skydropx', '模式 skydropx');
    await assert.rejects(() => three.createLabel('estafeta', { address: {}, parcel: {} }), (e) => e.code === 'ERR_3PL_NOT_READY' && e.businessCode === 503, 'NOT_READY 503（不落 mock 面）');
  });
});
