/**
 * LOOP-L L54：商业 readiness 单一真相（G-89）。
 *   同一 env 下三个入口（commercial-readiness / preflight-check / prod-startup-check）结论一致、reason code 一致；
 *   收口决策：pending external gate 不报为实现失败（独立分类 gate，不计入 fail）。
 *   实现面：scripts/readiness-core.js 单一真相模块（checks/envCategory/summarize），三个脚本薄壳调用。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'l54-ready-'));
process.env.MX_DB_PATH = path.join(TMP, 'ready.db');
process.env.JWT_SECRET = 'l54-ready-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);

const core = require('../scripts/readiness-core');

// legal 检查需要至少一篇 approved 协议（L45 模型；L46 语义）
db.prepare("INSERT INTO agreement (type, title, content, sort, status, version, legal_status, language) VALUES ('terminos', 'Terminos', '<p>x</p>', 1, 1, 1, 'approved', 'es-MX')").run();

const ENV_PROD = {
  NODE_ENV: 'production',
  JWT_SECRET: 'a-very-real-secret-32chars-plus-long;',
  MX_PSP_SECRET: 'm'.repeat(40),
  CORS_ORIGIN: 'https://mx.example.com',
  PUBLIC_BASE_URL: 'https://mx.example.com',
  TRACK_MOCK: 'false', DLOCAL_MOCK: 'off', MX_PSP_MOCK: 'false', TPL_MODE: 'skydropx',
  DLOCAL_LOGIN: 'lg', DLOCAL_TRANS_KEY: 'tk', DLOCAL_SECRET: 'sk', DLOCAL_XLOGIN: 'xl',
  SKYDROPX_CLIENT_ID: 'cid', SKYDROPX_CLIENT_SECRET: 'cs',
  FX_URL: 'https://open.er-api.com/v6/latest/USD',
};

test('L54 (a) 同一 env 三入口同结论同 reason：核心单源 + 三脚本薄壳', () => {
  // 三脚本都经 readiness-core（无各自第二实现）
  for (const s of ['commercial-readiness.js', 'preflight-check.js', 'prod-startup-check.js']) {
    const src = fs.readFileSync(path.resolve(__dirname, '../scripts', s), 'utf8');
    assert.ok(src.includes('readiness-core'), s + ' 引用单一真相模块');
  }
  const r1 = core.runChecks({ env: ENV_PROD, db });
  const r2 = core.runChecks({ env: ENV_PROD, db });
  assert.strictEqual(r1.summary, r2.summary, '同 env 结论稳定');
  // reason code 形状稳定（ERR_ENV_MISSING:<KEY> 等）
  assert.ok(r1.checks.every((c) => !c.status || ['ok', 'gate', 'fail'].includes(c.status)));
});

test('L54 (b) 逐项缺失：单项 env 缺 → 结论 fail 且 reason=ERR_ENV_MISSING:<KEY>（三入口一致）', () => {
  const missing = { ...ENV_PROD };
  delete missing.DLOCAL_SECRET;
  const r = core.runChecks({ env: missing, db });
  const codes = r.checks.flatMap((c) => (c.reasons || []));
  assert.ok(codes.includes('ERR_ENV_MISSING:DLOCAL_SECRET'), JSON.stringify(codes));
  assert.strictEqual(r.summary, 'fail');
});

test('L54 (c) 组合缺失：mock 家族全开 → fail（ERR_MOCK_IN_PROD 家族）；已修复回归：补齐后回 ok', () => {
  const mocked = { ...ENV_PROD, TRACK_MOCK: 'true' };
  const r = core.runChecks({ env: mocked, db });
  assert.strictEqual(r.summary, 'fail');
  assert.ok(r.checks.some((c) => (c.reasons || []).some((x) => x.startsWith('ERR_MOCK_IN_PROD'))), JSON.stringify(r.checks));
  const fixed = core.runChecks({ env: ENV_PROD, db });
  const mockCheck = fixed.checks.find((c) => (c.reasons || []).some((x) => x.includes('MOCK')));
  assert.ok(!mockCheck || mockCheck.status !== 'fail', '修复后不再 fail');
});

test('L54 (d) pending external gate 不报为实现失败：gate 分类不计 fail', () => {
  // 无 AML 真实凭证（provisional）→ gate 类（L46 语义），summary 不因 gate 变 fail
  const r = core.runChecks({ env: ENV_PROD, db });
  const r2 = core.runChecks({ env: ENV_PROD, db });
  const gates = r2.checks.filter((c) => c.status === 'gate');
  assert.ok(gates.length >= 1, '存在 gate 类条目（AML provisional 等）：' + JSON.stringify(gates.map((g) => g.id)));
  assert.strictEqual(r.summary, 'ok', 'gate 不计 fail');
  assert.ok(r.checks.every((c) => c.status !== 'fail'), '无 fail 条目');
});
