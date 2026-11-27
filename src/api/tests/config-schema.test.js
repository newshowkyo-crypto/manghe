// LOOP-L L18：配置自检与密钥来源——统一 env schema 与稳定诊断。
// 卡面：(1) 缺失、格式错误、模拟通道冲突均给出稳定诊断；(2) mock：generic PSP、dLocal、mock provider 各组合；
// (3) 系统：按国家矩阵运行 readiness，输出无秘密。
// 本卡落 lib/env-schema.js：启动期（prod-startup-check 第 1 项）与测试共用同一 schema 判定，
// 每项 { key, present, formatOk, kind } —— kind: 'secret'|'url'|'enum'|'optional'；诊断码稳定可 grep。
const { test } = require('node:test');
const assert = require('node:assert');
const { validateEnv } = require('../lib/env-schema');
const { resolveJwtSecret } = require('../lib/secret');
const { pspSecretUnsafe } = require('../lib/mock-guard');

test('L18 (a) 缺失必填：逐项给出含键名的稳定诊断码 ERR_ENV_MISSING:<KEY>', () => {
  const r = validateEnv({
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(32),
    MX_PSP_SECRET: 'b'.repeat(40),
    CORS_ORIGIN: 'https://x.example',
    PUBLIC_BASE_URL: 'https://x.example',
    MX_DB_PATH: '/tmp/x.db',
    SMS_PROVIDER: 'twilio',
    // SMS_TWILIO_* 缺
    PSP_MX: 'generic',
    GENERIC_PSP_BASE_URL: 'https://api.example',
    GENERIC_PSP_API_KEY: 'k'.repeat(24),
    GENERIC_PSP_SECRET: 's'.repeat(32),
  });
  const missing = r.items.filter((i) => !i.present && i.diagnostic); // 仅 required 缺失有诊断码（optional 不算错）
  assert.ok(missing.length > 0, '缺项被识别');
  for (const m of missing) assert.match(m.diagnostic, /^ERR_ENV_MISSING:[A-Z0-9_]+$/, '稳定诊断码: ' + m.diagnostic);
  const keys = missing.map((m) => m.key);
  assert.ok(keys.includes('SMS_TWILIO_ACCOUNT_SID'), 'SMS_TWILIO_ACCOUNT_SID 在列');
  assert.strictEqual(r.hasErrors, true);
});

test('L18 (b) 格式错误：URL/枚举/长度逐类稳定诊断 ERR_ENV_FORMAT:<KEY>', () => {
  const r = validateEnv({
    NODE_ENV: 'production',
    JWT_SECRET: 'short',                                  // <16
    MX_PSP_SECRET: 'x'.repeat(10),                        // <32
    CORS_ORIGIN: 'not-a-url',
    PUBLIC_BASE_URL: 'ftp://wrong-scheme',
    MX_DB_PATH: '/tmp/x.db',
    SMS_PROVIDER: 'smoke-signal',                         // 非法枚举
    PSP_MX: 'not-a-provider',                             // 非法枚举
    GENERIC_PSP_BASE_URL: 'https://api.example',
    GENERIC_PSP_API_KEY: 'k'.repeat(24),
    GENERIC_PSP_SECRET: 's'.repeat(32),
    SMS_TWILIO_ACCOUNT_SID: 'ACxx',                       // 格式错（应 AC+32）
    SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32),
    SMS_TWILIO_FROM: '+52',
  });
  const bad = r.items.filter((i) => i.present && !i.formatOk);
  assert.ok(bad.length >= 4, '至少 4 项格式错（实际 ' + bad.length + '）');
  for (const b of bad) assert.match(b.diagnostic, /^ERR_ENV_FORMAT:[A-Z0-9_]+$/, '稳定格式码: ' + b.diagnostic);
  const keys = bad.map((b) => b.key);
  for (const k of ['JWT_SECRET', 'MX_PSP_SECRET', 'SMS_PROVIDER', 'PSP_MX']) {
    assert.ok(keys.includes(k), k + ' 格式错在列');
  }
});

test('L18 (c) mock：generic/dLocal/mock provider 组合——缺配套凭证的诊断按 provider 组合给出', () => {
  // dLocal 组合：缺 DLOCAL_*
  const rd = validateEnv({
    NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
    CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
    PSP_MX: 'generic', GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32),
    PSP_CO: 'dlocal', DLOCAL_MOCK: 'off',
    // DLOCAL_LOGIN/TRANS_KEY/SECRET 缺
  });
  const combo = rd.comboIssues.map((c) => c.diagnostic);
  assert.ok(combo.some((c) => c.startsWith('ERR_ENV_COMBO:DLOCAL')), 'dLocal 缺凭证组合诊断: ' + combo.join(';'));
  // mock 组合：PSP_* 全 mock + 生产 → 模拟通道冲突诊断
  const rm = validateEnv({
    NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
    CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
    PSP_MX: 'mock', PSP_CO: 'mock', PSP_CL: 'mock', PSP_PE: 'mock',
    SMS_PROVIDER: 'mock',
    TPL_MODE: 'mock', PAYOUT_MODE: 'mock',
  });
  const mocks = rm.comboIssues.map((c) => c.diagnostic);
  assert.ok(mocks.some((c) => c.startsWith('ERR_ENV_COMBO:MOCK_IN_PROD')), '生产模拟通道冲突诊断: ' + mocks.join(';'));
  // generic 组合：四国全 generic 且凭证齐 → 无 combo 问题
  const rg = validateEnv({
    NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
    CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
    PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic',
    GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32),
    SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
    TPL_MODE: 'skydropx', SKYDROPX_API_KEY: 'sk'.repeat(20),
    PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://api.example', GENERIC_PAYOUT_API_KEY: 'p'.repeat(24), GENERIC_PAYOUT_SECRET: 'q'.repeat(32),
  });
  assert.strictEqual(rg.comboIssues.length, 0, 'generic 全齐无组合问题');
  assert.strictEqual(rg.hasErrors, false, '全齐 hasErrors=false');
});

test('L18 (d) 密钥来源：secret/mock-guard 判定与 schema 一致且不泄露值（诊断只含键名）', () => {
  // resolveJwtSecret：占位符/短密钥拒绝（既有行为，schema 对齐）
  assert.throws(() => resolveJwtSecret('your-jwt-secret-here'), /marcador/);
  assert.throws(() => resolveJwtSecret('short'), /menos de 16/);
  assert.strictEqual(resolveJwtSecret('a'.repeat(16)), 'a'.repeat(16));
  // pspSecretUnsafe：缺/默认/短 都 true
  const saved = process.env.MX_PSP_SECRET;
  process.env.MX_PSP_SECRET = '';
  assert.strictEqual(pspSecretUnsafe(), true);
  process.env.MX_PSP_SECRET = 'dev-mx-psp-secret';
  assert.strictEqual(pspSecretUnsafe(), true);
  process.env.MX_PSP_SECRET = 'x'.repeat(31);
  assert.strictEqual(pspSecretUnsafe(), true);
  process.env.MX_PSP_SECRET = 'x'.repeat(32);
  assert.strictEqual(pspSecretUnsafe(), false);
  if (saved === undefined) delete process.env.MX_PSP_SECRET; else process.env.MX_PSP_SECRET = saved;
  // schema 输出不含密钥值
  const r = validateEnv({ NODE_ENV: 'production', JWT_SECRET: 'SECRETVALUE-abcdefghijklmnop', MX_PSP_SECRET: 'b'.repeat(40), CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db' });
  assert.ok(!JSON.stringify(r).includes('SECRETVALUE'), 'schema 输出不含密钥值');
});
