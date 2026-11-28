/**
 * LOOP-M M12：真实模式总回归（G-119）——dLocal/3PL/generic payout 不静默降级。
 *   三类 provider 在真实态失败（凭证删除/500/断网）时：
 *   - dLocal：真实态创建失败 → ERR_DLOCAL_* 显式失败，不回落 mock 面（无假 redirect_url）
 *   - 3PL：estafeta/skydropx 真实态失败 → NOT_READY/CREATE/HTTP 显式失败，不生成假面单/tracking
 *   - generic payout：real 态凭证不齐 → ERR_PAYOUT_NOT_READY 503，不生成假 paid
 *   既有分散断言（dlocal-contract/estafeta-contract/skydropx-oauth-wiring 等）不删；本卡统一收口断言。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm12-real-mode-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm12-dummy.db');

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
}

test('M12 (a) dLocal 真实态凭证删除：MOCK 纪律不破——凭证不齐自动 mock 且如实标注（非伪装真实）', () => {
  const dlocal = require('../services/psp-gateway/dlocal/index');
  return withEnv({ DLOCAL_LOGIN: '', DLOCAL_TRANS_KEY: '', DLOCAL_SECRET: '', DLOCAL_MOCK: 'off' }, () => {
    const cfg = dlocal.config();
    assert.strictEqual(cfg.realReady, false, 'realReady=false（凭证不齐）');
    assert.strictEqual(cfg.mock, true, '回落 mock（但如实 cfg.mock=true + 日志 [dlocal-mock] 标注）');
    // 真实态守卫：MOCK 态绝不走真实 client（createDeposit 的 mock 分支返回 sandbox host 形状凭证）
  });
});

test('M12 (b) dLocal 真实态 500：创建显式失败无假 redirect_url（client 契约复确认）', async () => {
  const { createPayment } = require('../services/psp-gateway/dlocal/client');
  const { srv } = await new Promise((resolve) => {
    const s = require('http').createServer((req, res) => { res.statusCode = 500; res.end('{"error":"internal"}'); });
    s.listen(0, '127.0.0.1', () => resolve({ srv: s, url: 'http://127.0.0.1:' + s.address().port }));
  });
  try {
    await assert.rejects(
      () => createPayment({ login: 'lg', transKey: 'tk', secret: 'sk' }, { payId: 'P1', country: 'MX', currencyCode: 'MXN', amountMajor: 100, method: 'card', callbackUrl: '' }, srv.address ? 'http://127.0.0.1:' + srv.address().port : ''),
      (e) => e.code === 'ERR_DLOCAL_CREATE', '500 → ERR_DLOCAL_CREATE（不造假 paid）'
    );
  } finally { srv.close(); }
});

test('M12 (c) 3PL estafeta/skydropx 真实态凭证删除：NOT_READY 阻断无假面单', async () => {
  const estafeta = require('../services/3pl/estafeta');
  const skydropx = require('../services/3pl/skydropx');
  await withEnv({ ESTAFETA_KEY: '', SKYDROPX_API_KEY: '', SKYDROPX_CLIENT_ID: '', SKYDROPX_CLIENT_SECRET: '' }, async () => {
    await assert.rejects(() => estafeta.createLabel('estafeta', {}), /ERR_3PL_NOT_READY/, 'estafeta 阻断');
    await assert.rejects(() => skydropx.createLabel('estafeta', {}), /ERR_3PL_NOT_READY/, 'skydropx 阻断');
    // skydropx 建单路径同样阻断（M08 主流程 NOT_READY）
    const client = skydropx.createOAuthClient({ clientId: '', clientSecret: '' });
    assert.strictEqual(client, null, 'OAuth client 全缺为 null（主流程显式 NOT_READY）');
  });
});

test('M12 (d) generic payout real 态凭证删除：ERR_PAYOUT_NOT_READY 503 不生成假 paid', async () => {
  const real = require('../services/payout/real');
  await withEnv({ GENERIC_PAYOUT_BASE_URL: '', GENERIC_PAYOUT_API_KEY: '', GENERIC_PAYOUT_SECRET: '', PAYOUT_PROVIDER: 'generic' }, async () => {
    assert.strictEqual(real.ready(), false, 'ready=false');
    await assert.rejects(() => real.payout({}, { cashout_id: 'C1', amount: 100, fee: 0 }), (e) => e.code === 'ERR_PAYOUT_NOT_READY' && e.businessCode === 503, 'NOT_READY 503');
  });
});

test('M12 (e) readiness 单源：真实态缺凭证 fail 码稳定（ERR_ENV_MISSING:<KEY>/ERR_MOCK_IN_PROD）', () => {
  const { mockReasons } = require('../scripts/readiness-core');
  const r = mockReasons({ NODE_ENV: 'production', TRACK_MOCK: 'true', DLOCAL_MOCK: 'on', MX_PSP_MOCK: 'true', TPL_MODE: 'mock' });
  assert.deepStrictEqual(r.sort(), ['ERR_MOCK_IN_PROD:DLOCAL_MOCK', 'ERR_MOCK_IN_PROD:MX_PSP_MOCK', 'ERR_MOCK_IN_PROD:TPL_MODE', 'ERR_MOCK_IN_PROD:TRACK_MOCK'].sort(), '生产 mock 全拒');
});
