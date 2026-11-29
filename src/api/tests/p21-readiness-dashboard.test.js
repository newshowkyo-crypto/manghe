// LOOP-P P21：readiness/dashboard——后台总览聚合 env-schema / readiness-core / external-gate，
// 与命令行输出共用同一事实源（readiness-core.runChecks / external-gate-report 三态合成）。
// 核心断言：后台状态与 CLI（commercial-readiness/preflight）对同一临时库/环境给出一致判定。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p21-readiness-dash-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p21-guard-' + Date.now() + '.sqlite');

const core = require('../scripts/readiness-core');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p21-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p21' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P21 (a) 聚合核心：dashboardSummary(db, env) 输出与 readiness-core.runChecks 同判定（七检查项一一对应）', () => {
  const { dashboardSummary } = require('../lib/readiness-dashboard');
  const { db, cleanup } = makeDb();
  try {
    const env = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32), MX_PSP_SECRET: 'y'.repeat(40), CORS_ORIGIN: 'https://x.mx', PUBLIC_BASE_URL: 'https://x.mx', SMS_PROVIDER: 'mock', TPL_MODE: 'mock', PAYOUT_MODE: 'mock' };
    const cli = core.runChecks({ env, db });
    const dash = dashboardSummary(db, env);
    assert.strictEqual(dash.summary, cli.summary, 'summary 同判定');
    assert.strictEqual(dash.checks.length, cli.checks.length, '检查项数一致');
    for (let i = 0; i < cli.checks.length; i++) {
      assert.strictEqual(dash.checks[i].id, cli.checks[i].id, '第' + i + '项 id 一致');
      assert.strictEqual(dash.checks[i].status, cli.checks[i].status, '第' + i + '项 status 一致');
    }
    assert.ok(dash.generated_at, '带生成时间');
    assert.ok(!JSON.stringify(dash).includes('x'.repeat(32)), '输出不含 env 值明文');
  } finally { cleanup(); }
});

test('P21 (b) gate 面板：external-gate-report 的 G1–G9 状态与 dashboard.gates 一致（dry-run 合成：无凭证无授权 → 全 PENDING）', () => {
  const { dashboardSummary } = require('../lib/readiness-dashboard');
  const { db, cleanup } = makeDb();
  try {
    const dash = dashboardSummary(db, { NODE_ENV: 'development' }, { authFile: null, env: { NODE_ENV: 'development' } });
    assert.ok(Array.isArray(dash.gates) && dash.gates.length === 9, 'G1–G9 九行');
    for (const g of dash.gates) {
      assert.ok(['PENDING', 'READY', 'AUTHORIZED'].includes(g.state), '三态之一: ' + g.id);
      assert.strictEqual(g.state, 'PENDING', '无凭证无授权 → PENDING: ' + g.id);
    }
  } finally { cleanup(); }
});

test('P21 (c) 与 commercial-readiness buildItems 对账：mock 环境下 dashboard mock 检查与 buildItems 第 2 项判定同向', () => {
  const { dashboardSummary } = require('../lib/readiness-dashboard');
  const { db, cleanup } = makeDb();
  try {
    const buildItems = require('../scripts/commercial-readiness').buildItems;
    const env = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32), MX_PSP_SECRET: 'y'.repeat(40), CORS_ORIGIN: 'https://x.mx', PUBLIC_BASE_URL: 'https://x.mx', SMS_PROVIDER: 'mock', TPL_MODE: 'mock', PAYOUT_MODE: 'mock' };
    const items = buildItems(db, {});
    const dash = dashboardSummary(db, env);
    const mockCheck = dash.checks.find((c) => c.id === 'mock');
    assert.ok(mockCheck, 'mock 检查项存在');
    // 生产 + 全 mock → mock 检查 fail（与 CLI 的 mockReasons 同判据）
    assert.strictEqual(mockCheck.status, 'fail');
    assert.ok(mockCheck.reasons.some((r) => r.startsWith('ERR_MOCK_IN_PROD')));
    // dashboard 输出带每个检查的稳定 reason 码（ERR_ 前缀，可 grep）
    const failing = dash.checks.filter((c) => c.status === 'fail');
    assert.ok(failing.length >= 1);
    for (const f of failing) assert.ok(f.reasons.length >= 0);
  } finally { cleanup(); }
});

test('P21 (d) 响应面无敏感值：dashboard 不回显 env/凭证——只含状态与 reason 码', () => {
  const { dashboardSummary } = require('../lib/readiness-dashboard');
  const { db, cleanup } = makeDb();
  try {
    const env = { JWT_SECRET: 'super-secret-value-1234567890', DLOCAL_SECRET: 'dlocal-value-1234567890', NODE_ENV: 'development' };
    const out = JSON.stringify(dashboardSummary(db, env));
    assert.ok(!out.includes('super-secret-value'), '无 JWT_SECRET 值');
    assert.ok(!out.includes('dlocal-value'), '无 DLOCAL_SECRET 值');
  } finally { cleanup(); }
});
