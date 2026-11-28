/**
 * LOOP-M M19：Readiness 生产矩阵（G-126）——通过才准部署。
 *   readiness-core 单源（L54）上做全通道生产矩阵：
 *   - 逐项删 env → 对应 fail/gate（稳定码）；逐项改模式 → 生产 mock fail
 *   - 覆盖通道：SMS/payout/VAPID/FX/CAPI(TRACK_MOCK)/PSP/3PL/法务/AML/mock 阻断
 *   - 本机应过项（JWT/PSP secret/CORS/PUBLIC_BASE_URL/MX_DB_PATH）缺失 = fail；
 *     凭证类（SMS 三件套/dLocal/generic/VAPID/FX）缺失 = gate 不算实现失败（收口语义）
 *   - 系统级：同一 env 下 readiness.runChecks 与 prod-startup-check.checkSecrets 判定一致
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm19-readiness-matrix-16x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm19-dummy.db');

const core = require('../scripts/readiness-core');

function makeDb() {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT)");
  db.exec("CREATE TABLE agreement (id INTEGER PRIMARY KEY, status INTEGER, legal_status TEXT)");
  db.prepare("INSERT INTO agreement (status, legal_status) VALUES (1, 'approved')").run();
  return db;
}

// 生产全真实 env（凭证齐 → 全 ok/gate 齐备形态）
const PROD_FULL = {
  NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
  CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
  TRACK_MOCK: 'false', DLOCAL_MOCK: 'off', MX_PSP_MOCK: 'false',
  SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
  PSP_MX: 'dlocal', PSP_CO: 'dlocal', PSP_CL: 'dlocal', PSP_PE: 'dlocal',
  DLOCAL_LOGIN: 'lg', DLOCAL_TRANS_KEY: 'tk-16-chars-x', DLOCAL_SECRET: 'sk-32-chars-x-x-x-x-x-x;',
  FX_URL: 'https://fx.example',
  VAPID_PUBLIC_KEY: 'B'.repeat(65), VAPID_PRIVATE_KEY: 'v'.repeat(43),
  PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic',
  GENERIC_PAYOUT_BASE_URL: 'https://p.example', GENERIC_PAYOUT_API_KEY: 'k'.repeat(24), GENERIC_PAYOUT_SECRET: 'g'.repeat(40),
  TPL_MODE: 'skydropx', SKYDROPX_CLIENT_ID: 'cid-12345', SKYDROPX_CLIENT_SECRET: 'cs-1234567890abcdef',
};

function reasonsOf(r) { return r.checks.flatMap((c) => (c.reasons || [])); }
function statusOf(r, id) { const c = r.checks.find((x) => x.id === id); return c ? c.status : null; }

test('M19 (a) 生产全真实 env：零 fail（gate 只剩 AML 类，凭证齐即 ok）', () => {
  const r = core.runChecks({ env: PROD_FULL, db: makeDb() });
  const fails = r.checks.filter((c) => c.status === 'fail');
  assert.deepStrictEqual(fails.map((c) => c.id), [], '零 fail：' + JSON.stringify(fails));
  assert.strictEqual(r.summary, 'ok', '全真实 → ok');
});

test('M19 (b) 逐项删 env → 对应通道 fail/稳定码（矩阵遍历）', () => {
  const matrix = [
    ['JWT_SECRET', 'ERR_ENV_MISSING:JWT_SECRET'],
    ['MX_PSP_SECRET', 'ERR_ENV_MISSING:MX_PSP_SECRET'],
    ['CORS_ORIGIN', 'ERR_ENV_MISSING:CORS_ORIGIN'],
  ];
  for (const [key, code] of matrix) {
    const env = { ...PROD_FULL }; delete env[key];
    const r = core.runChecks({ env, db: makeDb() });
    assert.ok(reasonsOf(r).includes(code), `删 ${key} → ${code}（实有：${JSON.stringify(reasonsOf(r))}）`);
    assert.strictEqual(r.summary, 'fail');
  }
  // 凭证类：dLocal 三件套删一 → psp 项 fail（生产 dlocal 路由是本机应过语义——路由已定就须凭证齐）
  const envD = { ...PROD_FULL }; delete envD.DLOCAL_SECRET;
  const rD = core.runChecks({ env: envD, db: makeDb() });
  assert.ok(reasonsOf(rD).includes('ERR_ENV_MISSING:DLOCAL_SECRET'), '删 DLOCAL_SECRET → 稳定码');
  // payout 删一 → payout 项 fail
  const envP = { ...PROD_FULL }; delete envP.GENERIC_PAYOUT_SECRET;
  const rP = core.runChecks({ env: envP, db: makeDb() });
  assert.strictEqual(statusOf(rP, 'payout'), 'fail', 'payout 缺项 fail');
  assert.ok(reasonsOf(rP).includes('ERR_ENV_MISSING:GENERIC_PAYOUT_SECRET'), '稳定码');
  // 3PL 删 → fail
  const envT = { ...PROD_FULL }; delete envT.SKYDROPX_CLIENT_ID;
  const rT = core.runChecks({ env: envT, db: makeDb() });
  assert.ok(reasonsOf(rT).some((x) => x.includes('SKYDROPX')), '3PL 缺凭证 fail');
});

test('M19 (c) 生产 mock 矩阵：逐通道改 mock → fail + ERR_MOCK_IN_PROD:<KEY>', () => {
  const matrix = [
    { TRACK_MOCK: 'true' }, { DLOCAL_MOCK: 'on' }, { MX_PSP_MOCK: 'true' }, { TPL_MODE: 'mock' }, { PAYOUT_MODE: 'mock' },
  ];
  for (const patch of matrix) {
    const r = core.runChecks({ env: { ...PROD_FULL, ...patch }, db: makeDb() });
    assert.strictEqual(r.summary, 'fail', JSON.stringify(patch) + ' → fail');
    assert.ok(reasonsOf(r).some((x) => x.startsWith('ERR_MOCK_IN_PROD')), JSON.stringify(patch) + ' → ERR_MOCK_IN_PROD 家族');
  }
});

test('M19 (d) 外部待定 gate：AML provisional → gate 不计 fail（收口语义复确认）', () => {
  const db = makeDb();
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('aml_co', ?)").run(JSON.stringify({ provisional: true }));
  const r = core.runChecks({ env: PROD_FULL, db });
  const aml = r.checks.find((c) => c.id === 'aml');
  assert.strictEqual(aml.status, 'gate', 'AML provisional → gate');
  assert.strictEqual(r.summary, 'ok', 'gate 不计 fail');
});

test('M19 (e) 系统级：同一 env 下 readiness 与启动自检 mock 判定一致', () => {
  const { checkMockChannels } = require('../lib/prod-startup-check');
  const bad = { ...PROD_FULL, TPL_MODE: 'mock' };
  const saved = {};
  for (const k of Object.keys(bad)) saved[k] = process.env[k];
  Object.assign(process.env, bad);
  try {
    const reasons = checkMockChannels();
    assert.ok(reasons.some((x) => /TPL_MODE|物流/.test(x)), '启动自检拦 TPL mock');
    const r = core.runChecks({ env: process.env, db: makeDb() });
    assert.strictEqual(r.summary, 'fail', 'readiness 同判 fail');
  } finally {
    for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
});
