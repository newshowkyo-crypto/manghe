/**
 * LOOP-M M13：Payout 凭证与 readiness（G-120）——必须成为独立 external gate。
 *   - 行为：PAYOUT_MODE=real 缺任一项（GENERIC_PAYOUT_*）→ readiness fail（稳定码 ERR_ENV_MISSING:<KEY>）；
 *     生产 mock → ERR_MOCK_IN_PROD:PAYOUT_MODE
 *   - readiness-core 新增独立 payout 检查项（id=payout）——与 psp/3pl 平级，不再只藏在 env-schema 组合
 *   - env-schema 组合 5 既有断言不删（ERR_ENV_COMBO:PAYOUT:<KEY>）
 *   - 启动自检与 readiness 判定一致（prod-startup-check 2.3 既有文案不改，两者同源 env-schema/组合）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm13-payout-readiness-16x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm13-dummy.db');

const { runChecks } = require('../scripts/readiness-core');

function makeDb() {
  const D = require('better-sqlite3');
  const db = new D(':memory:');
  db.exec("CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT)");
  db.exec("CREATE TABLE agreement (id INTEGER PRIMARY KEY, status INTEGER, legal_status TEXT)");
  db.prepare("INSERT INTO agreement (status, legal_status) VALUES (1, 'approved')").run();
  return db;
}

const BASE_OK = {
  NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
  CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
  TRACK_MOCK: 'false', DLOCAL_MOCK: 'off', MX_PSP_MOCK: 'false', TPL_MODE: 'skydropx',
  SKYDROPX_CLIENT_ID: 'cid-12345', SKYDROPX_CLIENT_SECRET: 'cs-1234567890abcdef',
  FX_URL: 'https://fx.example', SMS_PROVIDER: 'twilio',
  SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+52155',
  PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic',
  GENERIC_PSP_BASE_URL: 'https://psp.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32),
};

test('M13 (a) readiness 独立 payout 项：real 缺任一项 fail + 稳定码 ERR_ENV_MISSING:<KEY>', () => {
  const db = makeDb();
  // real 缺 GENERIC_PAYOUT_SECRET
  const r = runChecks({ env: { ...BASE_OK, PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://p.example', GENERIC_PAYOUT_API_KEY: 'k'.repeat(24) }, db });
  const payout = r.checks.find((c) => c.id === 'payout');
  assert.ok(payout, '独立 payout 检查项存在');
  assert.strictEqual(payout.status, 'fail', '缺项 fail');
  assert.ok(payout.reasons.includes('ERR_ENV_MISSING:GENERIC_PAYOUT_SECRET'), '稳定码：' + JSON.stringify(payout.reasons));
  // 全齐 → ok
  const r2 = runChecks({ env: { ...BASE_OK, PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://p.example', GENERIC_PAYOUT_API_KEY: 'k'.repeat(24), GENERIC_PAYOUT_SECRET: 'g'.repeat(40) }, db });
  const payout2 = r2.checks.find((c) => c.id === 'payout');
  assert.strictEqual(payout2.status, 'ok', '凭证齐 ok');
});

test('M13 (b) 生产 mock fail：PAYOUT_MODE=mock 在生产 → ERR_MOCK_IN_PROD:PAYOUT_MODE', () => {
  const db = makeDb();
  const r = runChecks({ env: { ...BASE_OK, PAYOUT_MODE: 'mock' }, db });
  const payout = r.checks.find((c) => c.id === 'payout');
  assert.strictEqual(payout.status, 'fail', '生产 mock fail');
  assert.ok(payout.reasons.includes('ERR_MOCK_IN_PROD:PAYOUT_MODE'), '稳定码');
});

test('M13 (c) mock 组合码（env-schema）：PAYOUT_MODE=real 缺三件套 → ERR_ENV_COMBO:PAYOUT:<KEY>（既有不删）', () => {
  const { validateEnv } = require('../lib/env-schema');
  const r = validateEnv({ PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic' });
  const combos = r.comboIssues.map((c) => c.diagnostic);
  for (const k of ['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET']) {
    assert.ok(combos.includes(`ERR_ENV_COMBO:PAYOUT:${k}`), '组合码 ' + k);
  }
});

test('M13 (d) 启动自检与 readiness 一致：两者都拦生产 payout mock（系统级同源）', () => {
  const { checkMockChannels } = require('../lib/prod-startup-check');
  const saved = {};
  for (const k of ['NODE_ENV', 'PAYOUT_MODE']) { saved[k] = process.env[k]; }
  process.env.NODE_ENV = 'production';
  process.env.PAYOUT_MODE = 'mock';
  try {
    const reasons = checkMockChannels(); // 返回数组（读 process.env）
    assert.ok(reasons.some((s) => /PAYOUT_MODE|出金/.test(s)), '启动自检拦生产 payout mock：' + JSON.stringify(reasons.filter((s) => /出金|PAYOUT/.test(s))));
    const db = makeDb();
    const r2 = runChecks({ env: process.env, db });
    const payout = r2.checks.find((c) => c.id === 'payout');
    assert.strictEqual(payout.status, 'fail', 'readiness 同判 fail');
  } finally {
    for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
});
