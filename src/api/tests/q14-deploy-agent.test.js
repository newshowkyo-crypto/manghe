// LOOP-Q Q14：部署代理与安装包——受控 agent 协议（dry-run/目标指纹/审批/执行/回读/回滚）。
// 无代理时只生成未执行安装包（pending 如实，不伪造 executed）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'q14-deploy-agent-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'q14-guard-' + Date.now() + '.sqlite');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

const { createDeployPlan, signPlan, executeWithAgent, bundleForManual } = require('../lib/q-deploy-agent');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'q14-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'q14' });
  require('../lib/q-workflow').ensureWorkflowTables(db);
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('Q14 (a) 计划生成：步骤清单带指纹与 dry-run 标记；计划哈希稳定（同输入同 hash）', () => {
  const plan1 = createDeployPlan({ target: 'prod-server-01', steps: [{ n: 1, cmd: 'cp dist /srv/app' }, { n: 2, cmd: 'systemctl restart blindbox' }] });
  const plan2 = createDeployPlan({ target: 'prod-server-01', steps: [{ n: 1, cmd: 'cp dist /srv/app' }, { n: 2, cmd: 'systemctl restart blindbox' }] });
  assert.strictEqual(plan1.plan_hash, plan2.plan_hash, '同输入同计划哈希');
  assert.strictEqual(plan1.executed, false);
  assert.ok(plan1.steps.every((s) => s.fingerprint), '每步有指纹');
  assert.ok(plan1.steps.every((s) => s.status === 'pending'), '步骤初始 pending');
});

test('Q14 (b) 无代理：只出未执行安装包——executeWithAgent 拒绝且状态 pending 如实', () => {
  const { db, cleanup } = makeDb();
  try {
    const plan = createDeployPlan({ target: 'prod-01', steps: [{ n: 1, cmd: 'x' }] });
    const out = executeWithAgent(db, plan, { agentUrl: null });
    assert.strictEqual(out.executed, false, '无代理不执行');
    assert.strictEqual(out.state, 'blocked');
    assert.ok(String(out.reason).includes('agent'), '原因指向 agent 缺失');
    // 手动安装包：完整命令清单+未执行标志
    const bundle = bundleForManual(plan);
    assert.ok(Array.isArray(bundle.steps) && bundle.steps.length === 1);
    assert.strictEqual(bundle.executed, false, '安装包未执行标志恒 false');
  } finally { cleanup(); }
});

test('Q14 (c) 有代理（本地 stub agent）：审批签名单→执行→回读→回滚', () => {
  const { db, cleanup } = makeDb();
  try {
    const plan = createDeployPlan({ target: 'stub-target', steps: [{ n: 1, cmd: 'echo-deploy' }] });
    // 未签名 → agent 拒绝
    const unsigned = executeWithAgent(db, plan, { agentUrl: 'stub', agentExecutor: (step) => ({ ok: true, output: 'did-' + step.n }) });
    assert.strictEqual(unsigned.executed, false);
    assert.ok(String(unsigned.reason).includes('signature') || String(unsigned.reason).includes('审批'), '未签名被拒');
    // 签名（审批人+时间入签名材料）后执行
    const signed = signPlan(plan, { approver: 'root' });
    assert.ok(signed.signature, '有签名');
    const done = executeWithAgent(db, signed, { agentUrl: 'stub', agentExecutor: (step) => ({ ok: true, output: 'did-' + step.n }) });
    assert.strictEqual(done.executed, true);
    assert.strictEqual(done.steps[0].status, 'done');
    assert.strictEqual(done.steps[0].result.output, 'did-1', '回读输出');
    // 回滚（按步骤逆序）
    const rb = executeWithAgent(db, signed, { agentUrl: 'stub', rollback: true, agentExecutor: (step) => ({ ok: true, output: 'undone-' + step.n }) });
    assert.strictEqual(rb.executed, true);
    assert.strictEqual(rb.mode, 'rollback');
  } finally { cleanup(); }
});

test('Q14 (d) agent 执行失败：步骤标 failed、整体 blocked、证据形状可归档', () => {
  const { db, cleanup } = makeDb();
  try {
    const plan = signPlan(createDeployPlan({ target: 'stub', steps: [{ n: 1, cmd: 'boom' }] }), { approver: 'root' });
    const out = executeWithAgent(db, plan, { agentUrl: 'stub', agentExecutor: () => ({ ok: false, output: 'err-line' }) });
    assert.strictEqual(out.executed, false);
    assert.strictEqual(out.steps[0].status, 'failed');
    assert.strictEqual(out.state, 'blocked');
    assert.ok(out.steps[0].result.output === 'err-line', '失败输出回读');
  } finally { cleanup(); }
});

test('Q14 (e) 工作流接线：部署计划进 q-workflow（kind=deployment）证据可挂', () => {
  const { db, cleanup } = makeDb();
  try {
    const wf = require('../lib/q-workflow');
    const actor = { id: 1, username: 'root' };
    const w = wf.workflowCreate(db, { kind: 'deployment', subject: 'prod-01', actor });
    wf.workflowTransition(db, w.id, 'configure', { actor });
    wf.workflowAttachEvidence(db, w.id, { kind: 'rollback_ref', ref: 'plan/p-1', sha256: 'a'.repeat(64), actor }, {});
    const got = wf.workflowGet(db, w.id);
    assert.strictEqual(got.evidence.length, 1);
  } finally { cleanup(); }
});
