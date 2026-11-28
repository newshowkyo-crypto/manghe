/**
 * LOOP-M M11：Estafeta 契约与模式边界（G-118）。
 *   - 行为：TPL_MODE=estafeta 缺 ESTAFETA_KEY → NOT_READY 503 阻断且**不回退 mock**（真实模式不静默降级）
 *   - 契约：APIKey 鉴权 + /labels 建单 + /tracking 查询——[EST-NOT-VERIFIED] 形状经 fake 本地核对（解析不到预期字段 ERR_3PL_SHAPE 显式失败）
 *   - 互斥：TPL_MODE 三态 mock/estafeta/skydropx 单一判定（resolveTplChoice 与 index.mode() 同源同值），
 *     estafeta 直连与 skydropx 聚合互斥——同一时刻只有一个真实 provider 生效
 *   - 官方沙箱列 external_gate
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('os');
const http = require('http');
const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm11-estafeta-contract-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm11-dummy.db');

const estafeta = require('../services/3pl/estafeta');
const three = require('../services/3pl/index');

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

test('M11 (a) 缺 ESTAFETA_KEY 阻断且不回退 mock：estafeta 态 createLabel NOT_READY 503', async () => {
  await withEnv({ TPL_MODE: 'estafeta', ESTAFETA_KEY: '' }, async () => {
    assert.strictEqual(estafeta.ready(), false);
    await assert.rejects(() => estafeta.createLabel('estafeta', { address: {}, parcel: {} }), (e) => e.code === 'ERR_3PL_NOT_READY' && e.businessCode === 503);
    // index 层同样阻断（不落 mock 面）
    await assert.rejects(() => three.createLabel('estafeta', { address: {}, parcel: {} }), (e) => e.code === 'ERR_3PL_NOT_READY', 'index 不回退 mock');
  });
});

test('M11 (b) fake Estafeta 建单与轨迹：APIKey 鉴权头 + 响应字段解析 + 形状错显式失败', async () => {
  await withEnv({ ESTAFETA_KEY: 'est-key-16-chars-x', ESTAFETA_URL: '' }, async () => {
    let auth = '';
    const { srv, url } = await fakeServer((req, res) => {
      auth = req.headers['authorization'] || '';
      if (req.url === '/labels') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ labelNumber: 'EST-TRK-1' })); return; }
      if (req.url.startsWith('/tracking')) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ status: 'in_transit' })); return; }
      res.statusCode = 404; res.end('{}');
    });
    process.env.ESTAFETA_URL = url;
    try {
      const label = await estafeta.createLabel('estafeta', { address: { name: 'N', phone: '5512345678', street: 'S', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1 } });
      assert.strictEqual(label, 'EST-TRK-1', '建单解析 labelNumber');
      assert.strictEqual(auth, 'APIKey est-key-16-chars-x', 'APIKey 鉴权形状');
      const st = await estafeta.queryStatus('estafeta', { label_no: 'EST-TRK-1' });
      assert.strictEqual(st, 'in_transit', '轨迹状态映射');
      // 形状错（无 label 字段）→ ERR_3PL_SHAPE 显式失败不猜测
      const { srv: srv2, url: url2 } = await fakeServer((req, res) => { res.end(JSON.stringify({ foo: 'bar' })); });
      process.env.ESTAFETA_URL = url2;
      try {
        await assert.rejects(() => estafeta.createLabel('estafeta', { address: {}, parcel: {} }), /ERR_3PL_SHAPE/, '形状错显式失败');
      } finally { srv2.close(); }
    } finally { srv.close(); }
  });
});

test('M11 (c) 互斥单一判定：resolveTplChoice 与 index.mode() 同源同值，非法值回落 mock（生产拒绝）', async () => {
  const { resolveTplChoice } = require('../config/providers');
  await withEnv({ TPL_MODE: 'estafeta' }, () => {
    assert.strictEqual(resolveTplChoice(), 'estafeta');
    assert.strictEqual(three.mode(), 'estafeta', 'index.mode 同源');
  });
  await withEnv({ TPL_MODE: 'TPL_NOT_A_MODE' }, () => {
    assert.strictEqual(resolveTplChoice(), 'mock', '非法值回落 mock');
    assert.strictEqual(three.mode(), 'mock');
  });
  await withEnv({ TPL_MODE: 'skydropx', SKYDROPX_CLIENT_ID: 'cid', SKYDROPX_CLIENT_SECRET: 'cs-16-chars-x' }, () => {
    assert.strictEqual(three.mode(), 'skydropx', 'skydropx 态（与 estafeta 互斥）');
  });
});
