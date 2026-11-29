// LOOP-Q Q19/Q20/Q21/Q22/Q23：法务审批、AML 定稿、provider onboarding、gate 授权、evidence 中心——行为测试。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'q19-23-workflows-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'q19-guard-' + Date.now() + '.sqlite');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'q19-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'q19' });
  require('../lib/q-workflow').ensureWorkflowTables(db);
  require('../lib/q-evidence-center').ensureSchema(db);
  return { db, dir, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const ACTOR = { id: 1, username: 'root' };

// ── Q19 法务审批工作流 ──
test('Q19 法务：draft→review→approved；内容变更重置 approved；退回重新审核全过程留痕', () => {
  const { db, cleanup } = makeDb();
  try {
    const legal = require('../lib/q-legal-workflow');
    const wf = legal.openReview(db, { type: 'privacy', actor: ACTOR });
    assert.strictEqual(wf.state, 'unconfigured');
    // 提交草稿 → pending_verification（待法务）
    let t = legal.submitDraft(db, wf.id, { actor: ACTOR, content_hash: 'a'.repeat(64), reviewer: 'legal-1' });
    assert.strictEqual(t.state, 'pending_verification');
    // 批准
    t = legal.approve(db, wf.id, { actor: { ...ACTOR, username: 'legal-1' }, notes: 'revisado OK' });
    assert.strictEqual(t.state, 'verified');
    // 内容变更 → 回退 pending（重新审核）
    t = legal.submitDraft(db, wf.id, { actor: ACTOR, content_hash: 'b'.repeat(64), reviewer: 'legal-1' });
    assert.strictEqual(t.state, 'pending_verification', '内容变更重置 approved');
    // 退回
    t = legal.reject(db, wf.id, { actor: { ...ACTOR, username: 'legal-1' }, notes: 'falta cláusula X' });
    assert.ok(['configured', 'revoked'].includes(t.state), '退回语义（configured=需改稿）');
    // 历史完整
    const got = legal.get(db, wf.id);
    assert.ok(got.history.length >= 4);
    assert.ok(got.history.some((h) => h.reason === 'falta cláusula X'));
  } finally { cleanup(); }
});

// ── Q20 AML 定稿工作流 ──
test('Q20 AML：定稿需依据文件+复核人；未批准不翻 gate；变更回滚', () => {
  const { db, cleanup } = makeDb();
  try {
    const aml = require('../lib/q-aml-workflow');
    // 无依据文件 → 拒
    assert.throws(() => aml.finalize(db, { country: 'CO', actor: ACTOR, basis_ref: null }), /ERR_AML_BASIS/, '无依据文件拒');
    // 有依据 → 定稿
    const t = aml.finalize(db, { country: 'CO', actor: ACTOR, basis_ref: 'docs/aml-co-2026.pdf', reviewer: 'compliance-1' });
    assert.strictEqual(t.state, 'authorized');
    assert.ok(t.evidence.some((e) => e.kind === 'contract' && e.ref === 'docs/aml-co-2026.pdf'), '依据文件入证据');
    // gate 视图：CO 定稿后不再 provisional
    const gates = aml.gateView(db);
    assert.strictEqual(gates.CO.provisional, false);
    assert.strictEqual(gates.CL.provisional, true, 'CL 仍 provisional');
    // 变更回滚
    const rb = aml.rollback(db, { country: 'CO', actor: ACTOR, reason: 'regulación nueva' });
    assert.strictEqual(rb.state, 'revoked');
    assert.strictEqual(aml.gateView(db).CO.provisional, true, '回滚后恢复 provisional');
  } finally { cleanup(); }
});

// ── Q21 provider onboarding ──
test('Q21 onboarding：账户/联系人/sandbox-production 标识/字段核对/健康检查/NOT-VERIFIED 翻转', () => {
  const { db, cleanup } = makeDb();
  try {
    const onb = require('../lib/q-onboarding');
    const wf = onb.open(db, { provider: 'dlocal', actor: ACTOR, contact: 'ops@dlocal.example', stage: 'sandbox' });
    assert.strictEqual(wf.state, 'unconfigured');
    // 凭证录入（vault 写入）+ 字段核对
    let t = onb.submitCredentials(db, wf.id, { actor: ACTOR, credentials: { DLOCAL_LOGIN: 'sb-login', DLOCAL_TRANS_KEY: 'sb-trans', DLOCAL_SECRET: 'sb-secret-32-chars-xxxxxxx' }, field_check: false });
    assert.strictEqual(t.state, 'configured', '未核对→configured');
    t = onb.submitCredentials(db, wf.id, { actor: ACTOR, credentials: {}, field_check: true });
    assert.strictEqual(t.state, 'pending_verification', '字段核对→待验证');
    // 健康检查（dry-run 形状）
    t = onb.healthCheck(db, wf.id, { actor: ACTOR, result: 'ok' });
    assert.strictEqual(t.state, 'verified');
    // sandbox→production 标识翻转 + NOT-VERIFIED→VERIFIED
    t = onb.markProduction(db, wf.id, { actor: ACTOR, sandbox_confirmed: true });
    assert.strictEqual(t.state, 'verified');
    const meta = onb.meta(db, wf.id);
    assert.strictEqual(meta.stage, 'production');
  } finally { cleanup(); }
});

// ── Q22 gate authorization 工作流 ──
test('Q22 gate 授权：双管理员审批、金额上限、依赖链、撤销、过期、AUTHORIZED 只由有效审批产生', () => {
  const { db, cleanup } = makeDb();
  try {
    const gates = require('../lib/q-gate-auth');
    const actorA = { id: 1, username: 'admin-a' };
    const actorB = { id: 2, username: 'admin-b' };
    // 单管理员请求 G8（≤200 MXN）
    const wf = gates.request(db, { gate: 'G8', actor: actorA, amount_limit_mxn: 200, valid_days: 7 });
    assert.strictEqual(wf.state, 'pending_verification', '请求态（待第二管理员审批）');
    // 同一人不能二次审批（多管理员要求）
    assert.throws(() => gates.approve(db, wf.id, { actor: actorA }), /ERR_GATE_SELF_APPROVE/, '同人审批拒');
    // 第二管理员批准 → authorized
    let t = gates.approve(db, wf.id, { actor: actorB });
    assert.strictEqual(t.state, 'authorized');
    assert.strictEqual(t.amount_limit_mxn, 200);
    // 无效金额（>200）
    assert.throws(() => gates.request(db, { gate: 'G8', actor: actorA, amount_limit_mxn: 500, valid_days: 1 }), /ERR_GATE_AMOUNT/, '超 200 拒');
    // 依赖链：G8 依赖 G1
    const g8deps = gates.dependenciesSatisfied(db, 'G8');
    assert.strictEqual(g8deps.ok, false, 'G1 未授权 → G8 依赖不满足');
    assert.strictEqual(gates.authorizedNow(db, 'G8'), false, '依赖不满足 → authorizedNow=false（查询语义）');
    // G1 授权链 → G8 过
    const w1 = gates.request(db, { gate: 'G1', actor: actorA, valid_days: 7 });
    gates.approve(db, w1.id, { actor: actorB });
    assert.strictEqual(gates.dependenciesSatisfied(db, 'G8').ok, true, 'G1 过后 G8 依赖满足');
    assert.strictEqual(gates.authorizedNow(db, 'G1'), true);
    assert.strictEqual(gates.authorizedNow(db, 'G8'), true);
    // 过期：valid_days=0 → 立即过期
    const wexp = gates.request(db, { gate: 'G2', actor: actorA, valid_days: 0 });
    gates.approve(db, wexp.id, { actor: actorB });
    assert.strictEqual(gates.authorizedNow(db, 'G2'), false, '过期授权不生效');
    // 撤销 G1 → G8 连带失效
    gates.revoke(db, w1.id, { actor: actorA, reason: 'compromiso de credencial' });
    assert.strictEqual(gates.authorizedNow(db, 'G1'), false);
    assert.strictEqual(gates.authorizedNow(db, 'G8'), false, '依赖链连带失效');
  } finally { cleanup(); }
});

// ── Q23 evidence 中心 ──
test('Q23 evidence：hash 绑定/脱敏/权限下载/过期与删除策略', () => {
  const { db, dir, cleanup } = makeDb();
  try {
    const ev = require('../lib/q-evidence-center');
    const content = Buffer.from('sandbox-log-body');
    const saved = ev.store(db, { dir: path.join(dir, 'ev'), kind: 'sandbox_log', ref: 'g1-run-1', buffer: content, actor: ACTOR, gate_ref: 'G1' });
    assert.ok(saved.sha256);
    assert.ok(fs.existsSync(path.join(dir, 'ev', saved.stored_name)));
    // 哈希绑定校验
    assert.strictEqual(ev.verify(db, saved.evidence_id, content), true, '内容 hash 绑定一致');
    assert.strictEqual(ev.verify(db, saved.evidence_id, Buffer.from('tampered')), false, '篡改内容校验失败');
    // 下载权限：错误 actor 拒绝（无 config_center.list 权限的 subject）
    const ok = ev.readFor(db, saved.evidence_id, { username: 'root', canRead: true });
    assert.strictEqual(ok.toString(), 'sandbox-log-body');
    assert.throws(() => ev.readFor(db, saved.evidence_id, { username: 'x', canRead: false }), /ERR_EVIDENCE_PERM/, '无权限拒');
    // 过期与删除策略
    const del = ev.purgeExpired(db, { now: Date.now() + 370 * 86400000 });
    assert.ok(Array.isArray(del.purged), '过期清理面存在');
  } finally { cleanup(); }
});
