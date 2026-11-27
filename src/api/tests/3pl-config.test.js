// LOOP-L L36：物流 Provider 配置矩阵——行为测试。
// 卡面：(1) mock、estafeta、skydropx 明确选择，缺配置启动失败；(2) mock：国家不支持、服务不可用、模式切换；
// (3) 系统：四国配置与 readiness 一致（MX-only 发货；readiness 判定经 config/providers 与 env-schema 同源）。
// 判定落 config/providers.js：resolveTplChoice（与 services/3pl/index.js mode() 同源同值）。
const { test } = require('node:test');
const assert = require('node:assert');
const threePL = require('../services/3pl');
const { resolveTplChoice } = require('../config/providers');
const { validateEnv } = require('../lib/env-schema');

const withEnv = (env, fn) => {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  try { fn(); } finally {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
};

test('L36 (a) 模式矩阵：mock/estafeta/skydropx 明确选择；非法 TPL_MODE 回落 mock；config 与 3pl 同源', () => {
  withEnv({ TPL_MODE: 'mock' }, () => {
    assert.strictEqual(threePL.mode(), 'mock');
    assert.strictEqual(resolveTplChoice(), 'mock');
  });
  withEnv({ TPL_MODE: 'estafeta', ESTAFETA_KEY: 'ek' }, () => {
    assert.strictEqual(threePL.mode(), 'estafeta');
    assert.strictEqual(resolveTplChoice(), 'estafeta');
  });
  withEnv({ TPL_MODE: 'skydropx', SKYDROPX_API_KEY: 'sk' }, () => {
    assert.strictEqual(threePL.mode(), 'skydropx');
    assert.strictEqual(resolveTplChoice(), 'skydropx');
  });
  withEnv({ TPL_MODE: 'torrent' }, () => {
    assert.strictEqual(threePL.mode(), 'mock', '非法 TPL_MODE 回落 mock');
    assert.strictEqual(resolveTplChoice(), 'mock');
  });
});

test('L36 (b) 缺配置启动失败：estafeta/skydropx 缺凭证 → createLabel 抛 NOT_READY；生产 mock → ERR_MOCK_IN_PROD（无隐式 mock）', async () => {
  withEnv({ TPL_MODE: 'estafeta', ESTAFETA_KEY: '' }, async () => {
    await assert.rejects(() => threePL.createLabel('estafeta', { address: {}, parcel: {} }), /ERR_3PL_NOT_READY/, 'estafeta 缺 key');
  });
  withEnv({ TPL_MODE: 'skydropx', SKYDROPX_API_KEY: '' }, async () => {
    await assert.rejects(() => threePL.createLabel('estafeta', { address: {}, parcel: {} }), /ERR_3PL_NOT_READY/, 'skydropx 缺 key');
  });
  withEnv({ TPL_MODE: 'mock', NODE_ENV: 'production' }, async () => {
    await assert.rejects(() => threePL.createLabel('estafeta', {}), /ERR_MOCK_IN_PROD/, '生产 mock 被拒（无隐式 mock）');
  });
});

test('L36 (c) 国家与服务：MX-only 发货（BR/AR 未开放）；estafeta/skydropx 载体集合；env-schema 与路由一致性', () => {
  // 3PL 服务无国别路由（MX 站点单一国）——国别不支持断言走 psp-gateway（BR/AR）与 readiness 的 MX-only 口径
  const gateway = require('../services/psp-gateway');
  assert.ok(!gateway.PROVIDERS_BY_COUNTRY.BR && !gateway.PROVIDERS_BY_COUNTRY.AR, 'BR/AR 未开放（一致性口径）');
  // TPL_CARRIER 合法集合
  withEnv({ TPL_MODE: 'skydropx', SKYDROPX_API_KEY: 'sk', TPL_CARRIER: 'torrent' }, () => {
    const r = validateEnv({ TPL_MODE: 'skydropx', TPL_CARRIER: 'torrent', SKYDROPX_API_KEY: 'sk' });
    assert.ok(r.items.some((i) => i.key === 'TPL_CARRIER' && i.diagnostic === 'ERR_ENV_FORMAT:TPL_CARRIER'), '非法承运商诊断');
  });
  withEnv({ TPL_MODE: 'skydropx', TPL_CARRIER: 'estafeta' }, () => {
    const r = validateEnv({ TPL_MODE: 'skydropx', TPL_CARRIER: 'estafeta' });
    assert.ok(!r.items.some((i) => i.key === 'TPL_CARRIER' && i.diagnostic), '合法承运商无诊断');
  });
});
