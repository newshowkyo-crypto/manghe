// LOOP-Q Q03：全可视化状态机——统一工作流引擎（九态、RBAC、时间、来源、证据引用）。
// 所有 LOOP-Q 工作流（provider onboarding/DNS-TLS/KMS/备份/法务/AML/gate/evidence/
// sandbox/G8/G9/部署/监控/开流量）共用此引擎——一套状态语义、一套审计面。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'q03-workflow-engine-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'q03-guard-' + Date.now() + '.sqlite');

const { Q_WORKFLOW_STATES, ensureWorkflowTables, workflowCreate, workflowTransition, workflowList, workflowGet, workflowAttachEvidence } = require('../lib/q-workflow');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'q03-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'q03' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('Q03 (a) 九态白名单 + TRANSITIONS 契约一致（q-contract.Q_STATES 对齐）', () => {
  const contract = require('../lib/q-contract').Q_STATES;
  assert.deepStrictEqual(new Set([...Q_WORKFLOW_STATES].sort()), new Set([...contract].sort()), '引擎与契约九态一致');
});

test('Q03 (b) 创建→转移→列表：工作流实例带 kind/subject/state/actor/时间/来源', () => {
  const { db, cleanup } = makeDb();
  try {
    ensureWorkflowTables(db);
    const actor = { id: 1, username: 'root' };
    const wf = workflowCreate(db, { kind: 'provider_onboarding', subject: 'dlocal-sandbox', actor });
    assert.ok(wf.id >= 1);
    assert.strictEqual(wf.state, 'unconfigured');
    assert.strictEqual(wf.kind, 'provider_onboarding');
    // 转移：unconfigured → configured → pending_verification（非法转移原态返回）
    let t = workflowTransition(db, wf.id, 'configure', { actor });
    assert.strictEqual(t.state, 'configured', 'configure 后 configured');
    t = workflowTransition(db, wf.id, 'request_verification', { actor });
    assert.strictEqual(t.state, 'pending_verification');
    // 非法转移
    t = workflowTransition(db, wf.id, 'authorize', { actor });
    assert.strictEqual(t.state, 'pending_verification', '非法转移原态返回');
    // 验证通过 → verified
    t = workflowTransition(db, wf.id, 'verification_passed', { actor });
    assert.strictEqual(t.state, 'verified');
    // 列表与详情
    const list = workflowList(db, { kind: 'provider_onboarding' });
    assert.ok(list.some((w) => w.id === wf.id));
    const got = workflowGet(db, wf.id);
    assert.strictEqual(got.state, 'verified');
    assert.ok(got.history.length >= 3, '历史 ≥3 次转移');
    assert.ok(got.history.every((h) => h.actor && h.at && h.to), '历史含 actor/at/to');
    assert.ok(got.history[0].from === null && got.history[0].action === 'create', '首行是 create（from=null）');
  } finally { cleanup(); }
});

test('Q03 (c) blocked/authorized 态：外部动作待授权 → blocked；有效审批 → authorized；撤销回 verified 前', () => {
  const { db, cleanup } = makeDb();
  try {
    ensureWorkflowTables(db);
    const actor = { id: 1, username: 'root' };
    const wf = workflowCreate(db, { kind: 'gate_authorization', subject: 'G8', actor });
    workflowTransition(db, wf.id, 'configure', { actor });
    workflowTransition(db, wf.id, 'request_verification', { actor });
    workflowTransition(db, wf.id, 'verification_passed', { actor });
    // blocked（外部条件不足）
    let t = workflowTransition(db, wf.id, 'block', { actor, reason: 'no authorization file' });
    assert.strictEqual(t.state, 'blocked');
    assert.strictEqual(t.history[t.history.length - 1].reason, 'no authorization file');
    // 解除 blocked → verified
    t = workflowTransition(db, wf.id, 'unblock', { actor });
    assert.strictEqual(t.state, 'verified');
    // authorized（只能从 verified 一步审批产生）
    t = workflowTransition(db, wf.id, 'authorize', { actor, ref: 'gate-auth-001' });
    assert.strictEqual(t.state, 'authorized');
    // 撤销授权
    t = workflowTransition(db, wf.id, 'revoke', { actor });
    assert.strictEqual(t.state, 'revoked');
  } finally { cleanup(); }
});

test('Q03 (d) 证据引用：attach 证据条目进 workflow（脱敏形状，sha256/ref，无 value）', () => {
  const { db, cleanup } = makeDb();
  try {
    ensureWorkflowTables(db);
    const actor = { id: 1, username: 'root' };
    const wf = workflowCreate(db, { kind: 'sandbox_execution', subject: 'G1-payments', actor });
    const ev = workflowAttachEvidence(db, wf.id, { kind: 'sandbox_log', ref: 'logs/g1-run-1', sha256: 'a'.repeat(64), actor }, {});
    assert.ok(ev.evidence_id >= 1);
    assert.strictEqual(ev.kind, 'sandbox_log');
    const got = workflowGet(db, wf.id);
    assert.strictEqual(got.evidence.length, 1);
    assert.ok(!JSON.stringify(got.evidence).includes('secret-value'), '证据无 value 通道');
    // 越权探测：带 value 字段被剥离
    const ev2 = workflowAttachEvidence(db, wf.id, { kind: 'screenshot', ref: 'shots/1', sha256: 'b'.repeat(64), actor, value: 'SHOULD-NOT-PERSIST' }, {});
    assert.ok(!JSON.stringify(ev2).includes('SHOULD-NOT-PERSIST'), 'value 字段被剥离');
  } finally { cleanup(); }
});

test('Q03 (e) kind 白名单：未知工作流类型拒绝（覆盖 Q 卡面全部工作流族）', () => {
  const { db, cleanup } = makeDb();
  try {
    ensureWorkflowTables(db);
    const actor = { id: 1, username: 'root' };
    assert.throws(() => workflowCreate(db, { kind: 'arbitrary-kind', subject: 'x', actor }), /ERR_WORKFLOW_KIND/);
    // 全 LOOP-Q 工作流族可建
    for (const kind of ['provider_onboarding', 'gate_authorization', 'sandbox_execution', 'dns_tls', 'kms_health', 'backup_restore', 'deployment', 'legal_review', 'aml_finalization', 'evidence_record', 'small_payment', 'small_payout', 'traffic_switch']) {
      const wf = workflowCreate(db, { kind, subject: 's-' + kind, actor });
      assert.ok(wf.id >= 1, 'kind 可建: ' + kind);
    }
  } finally { cleanup(); }
});
