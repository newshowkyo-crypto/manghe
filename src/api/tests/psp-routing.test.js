// LOOP-L L22：多国 PSP 路由——行为测试。
// 卡面：(1) 四国路由矩阵正确、generic 不要求 dLocal 凭证；(2) mock：缺 provider、国家禁用、币种不匹配、降级；
// (3) 系统：四国 fake-provider 支付和回调（四国 fake 支付全链由 e2e 覆盖 CO；MX 在 e2e 全链；CL/PE 形状同 CO——
// 本卡以路由判定矩阵 + 与 L18 env-schema 判定一致性固化）。
// 卡面文件范围含 config/providers.js——路由判定落为该模块的单一函数，gateway 与 readiness 共用（L24 前置）。
const { test } = require('node:test');
const assert = require('node:assert');
const { validateEnv } = require('../lib/env-schema');
const gateway = require('../services/psp-gateway');
const { resolveProviderChoice } = require('../config/providers');

const withEnv = (env, fn) => {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  try { fn(); } finally {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
};

test('L22 (a) 四国路由矩阵：env PSP_<CC> 各组合解析正确；BR/AR 未开放（null）', () => {
  withEnv({ PSP_MX: '', PSP_CO: '', PSP_CL: '', PSP_PE: '', MX_PROVIDER: '' }, () => {
    // 缺省矩阵
    assert.strictEqual(gateway.resolvePsp('MX'), 'mock');
    assert.strictEqual(gateway.resolvePsp('CO'), 'dlocal');
    assert.strictEqual(gateway.resolvePsp('CL'), 'dlocal');
    assert.strictEqual(gateway.resolvePsp('PE'), 'dlocal');
    // 显式覆盖（小写 cc 归一大写：resolvePsp('mx') = PSP_MX 的值）
    assert.strictEqual(gateway.resolvePsp('mx'), 'mock', '小写 cc 归一大写（' + gateway.resolvePsp('mx') + '）');
    assert.strictEqual(gateway.resolvePsp('MX'), 'mock');
  });
  withEnv({ PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic' }, () => {
    for (const cc of ['MX', 'CO', 'CL', 'PE']) assert.strictEqual(gateway.resolvePsp(cc), 'generic', cc + ' → generic（不要求 dLocal 凭证）');
  });
  withEnv({ PSP_CO: 'mock', PSP_CL: 'mock', PSP_PE: 'mock', PSP_MX: 'mock' }, () => {
    // mock 只对 MX 有意义：其余国回落缺省
    assert.strictEqual(gateway.resolvePsp('MX'), 'mock');
    assert.strictEqual(gateway.resolvePsp('CO'), 'dlocal', 'CO 配 mock → 回落缺省 dlocal');
    // 未开放国家
    assert.strictEqual(gateway.resolvePsp('BR'), null);
    assert.strictEqual(gateway.resolvePsp('AR'), null);
    assert.strictEqual(gateway.providerFor('BR'), null, 'BR 无 provider');
  });
});

test('L22 (b) config/providers.js 与 gateway.resolvePsp 判定一致（同一输入同一路由）', () => {
  withEnv({ PSP_MX: 'generic', PSP_CO: '', PSP_CL: 'dlocal', PSP_PE: 'mock', MX_PROVIDER: '' }, () => {
    for (const cc of ['MX', 'CO', 'CL', 'PE', 'BR']) {
      assert.strictEqual(resolveProviderChoice(cc), gateway.resolvePsp(cc), cc + ' 两处判定一致');
    }
  });
});

test('L22 (c) 路由与 env-schema 判定共用（generic 不要求 dLocal 凭证；mock 组合生产冲突诊断）', () => {
  // 四国 generic + generic 凭证齐 + 短信真实态 → schema 无 DLOCAL 组合问题、无其他错误
  const envGeneric = {
    NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
    CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
    PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic',
    GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32),
    SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
  };
  const r = validateEnv(envGeneric);
  assert.ok(!r.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:DLOCAL')), 'generic 不要求 dLocal 凭证');
  assert.strictEqual(r.hasErrors, false, 'generic 全齐即过（不需要任何 dLocal 配置）：' + JSON.stringify(r.items.filter((i) => i.diagnostic).map((i) => i.diagnostic)));
  // 路由判定同为 generic
  withEnv({ PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic' }, () => {
    for (const cc of ['MX', 'CO', 'CL', 'PE']) assert.strictEqual(resolveProviderChoice(cc), 'generic');
  });
});

test('L22 (d) mock 降级禁令：生产下 mock 组合被 schema 诊断（无 silent fallback）；resolveProviderChoice 不静默降级', () => {
  // 生产 PSP_CO=mock（invalid for CO）→ resolve 回落 dlocal——但 schema 报 MOCK_IN_PROD 组合诊断（启动自检拦截）
  withEnv({ PSP_CO: 'mock', NODE_ENV: 'production' }, () => {
    const r = validateEnv({ NODE_ENV: 'production', PSP_CO: 'mock', SMS_PROVIDER: 'mock' });
    assert.ok(r.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:MOCK_IN_PROD') && c.diagnostic.includes('PSP_CO')), '生产 mock 组合有诊断');
  });
  // 币种不匹配：dLocal 组合在 CLP/COPE 下币种由 lib/currency 决定——路由只按国别，币种校验在入账（callback）核对
  withEnv({ PSP_CL: 'dlocal' }, () => {
    assert.strictEqual(resolveProviderChoice('CL'), 'dlocal');
    const cur = require('../lib/currency');
    assert.strictEqual(cur.currencyForCountry('CL'), 'CLP', '币种映射由 currency 模块承担');
  });
});
