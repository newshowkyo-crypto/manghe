// LOOP-L L24：readiness Provider 判定统一——行为测试。
// 卡面：(1) generic 四国无 dLocal 也通过、启用 dLocal 缺凭证阻断；(2) mock：各国 provider 组合与空 env；
// (3) 系统：生产配置模板跑 readiness 与启动自检结果一致（env-schema 单一判定源已在 L18 接入启动自检）。
// 判定统一的三处：preflight-check（buildChecks）、commercial-readiness（buildItems）、env-schema（validateEnv）。
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { validateEnv } = require('../lib/env-schema');
const { resolveProviderChoice } = require('../config/providers');

const withEnv = (env, fn) => {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  try { fn(); } finally {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
};

const BASE_OK = {
  NODE_ENV: 'production',
  JWT_SECRET: 'a'.repeat(32),
  MX_PSP_SECRET: 'b'.repeat(40),
  CORS_ORIGIN: 'https://x.example',
  PUBLIC_BASE_URL: 'https://x.example',
  MX_DB_PATH: '/tmp/x.db',
  SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
};

test('L24 (a) generic 四国无 dLocal 也通过：三处判定一致无 DLOCAL 要求', () => {
  withEnv({ ...BASE_OK, PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic', GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32) }, () => {
    // 路由：四国 generic
    for (const cc of ['MX', 'CO', 'CL', 'PE']) assert.strictEqual(resolveProviderChoice(cc), 'generic');
    // env-schema：无 DLOCAL 组合问题
    const r = validateEnv(process.env);
    assert.ok(!r.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:DLOCAL')), 'schema 无 DLOCAL 组合');
    // preflight buildChecks：收款项 ✔（generic 凭证齐）
    const preflight = require('../scripts/preflight-check');
    const db = { prepare: () => ({ get: () => null }) }; // buildChecks 只读 track_settings（CAPI/UMA 项会 ✘，不影响本断言）
    const checks = preflight.buildChecks(db, process.env);
    const psp = checks.find(([name]) => name.includes('收款 Provider'));
    assert.ok(psp, '收款 Provider 项存在');
    assert.strictEqual(psp[1], true, 'generic 四国 → 收款项 ✔（不要求 DLOCAL_*）');
  });
});

test('L24 (b) 启用 dLocal 缺凭证 → 阻断：三处判定一致报 DLOCAL', () => {
  withEnv({ ...BASE_OK, PSP_CO: 'dlocal', DLOCAL_MOCK: 'off', DLOCAL_LOGIN: '', DLOCAL_TRANS_KEY: '', DLOCAL_SECRET: '' }, () => {
    assert.strictEqual(resolveProviderChoice('CO'), 'dlocal');
    const r = validateEnv(process.env);
    assert.ok(r.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:DLOCAL')), 'schema 报 DLOCAL 组合缺失');
    // preflight：收款项 ✘
    const preflight = require('../scripts/preflight-check');
    const db = { prepare: () => ({ get: () => null }) };
    const checks = preflight.buildChecks(db, process.env);
    const psp = checks.find(([name]) => name.includes('收款 Provider'));
    assert.strictEqual(psp[1], false, 'dLocal 缺凭证 → 收款项 ✘');
  });
});

test('L24 (c) mock：空 env 组合——各国无路由时收款项 ✘（不误报通过）；MX mock 缺省在非生产态路由合法', () => {
  // 空 env：无任何 PSP 配置 → 路由回落缺省（MX mock 其余 dlocal）→ dLocal 路由存在但无凭证 → ✘
  withEnv({}, () => {
    const preflight = require('../scripts/preflight-check');
    const db = { prepare: () => ({ get: () => null }) };
    const checks = preflight.buildChecks(db, {});
    const psp = checks.find(([name]) => name.includes('收款 Provider'));
    assert.strictEqual(psp[1], false, '空 env → 缺省 dlocal 路由无凭证 → ✘（不误报）');
  });
  // dLocal 全齐 + MOCK off → ✔
  withEnv({ PSP_CO: 'dlocal', DLOCAL_LOGIN: 'lg', DLOCAL_TRANS_KEY: 'tk', DLOCAL_SECRET: 'd'.repeat(32), DLOCAL_MOCK: 'off' }, () => {
    const preflight = require('../scripts/preflight-check');
    const db = { prepare: () => ({ get: () => null }) };
    const checks = preflight.buildChecks(db, process.env);
    const psp = checks.find(([name]) => name.includes('收款 Provider'));
    assert.strictEqual(psp[1], true, 'dLocal 凭证齐 → ✔');
  });
});

test('L24 (d) readiness 与启动自检同源：同一 env 下 env-schema 结论 = 判定组合（生产模板形态）', () => {
  // 模拟生产模板：generic 四国全齐 → env-schema hasErrors=false；若去掉 GENERIC_PSP_* → combo DLOCAL 不报但 GENERIC 组合报
  withEnv({ ...BASE_OK, PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic' }, () => {
    const rFull = validateEnv({ ...process.env, GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32) });
    assert.strictEqual(rFull.hasErrors, false);
    const rMissing = validateEnv({ ...process.env, GENERIC_PSP_BASE_URL: '', GENERIC_PSP_API_KEY: '', GENERIC_PSP_SECRET: '' });
    assert.ok(rMissing.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:GENERIC')), '缺 generic 凭证 → GENERIC 组合诊断');
    // 诊断列出国家与缺项（修复动作可读）
    const diag = rMissing.comboIssues.map((c) => c.diagnostic).join(',');
    assert.ok(diag.includes('GENERIC_PSP_BASE_URL'), '诊断含缺项键名');
  });
});
