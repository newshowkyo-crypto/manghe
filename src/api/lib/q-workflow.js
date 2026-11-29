/**
 * LOOP-Q Q03：全可视化状态机——统一工作流引擎（所有 LOOP-Q 工作流族的公共骨干）。
 *
 * 表：
 *   q_workflow        id, kind, subject, state, created_by, created_at, updated_at
 *   q_workflow_log    id, workflow_id, from_state, to_state, action, actor_id, actor, reason, ref, at
 *   q_workflow_evidence id, workflow_id, kind, ref, sha256, actor, at
 *
 * 九态（q-contract.Q_STATES）：unconfigured → configured → pending_verification → verified
 *   → authorized；blocked 为外部动作待授权/待执行（block/unblock）；revoke 从 verified/authorized；
 *   restart_required 从 configured（部署面）；invalid_format 由 configure(formatOk=false)。
 * 非法转移原态返回（展示层状态机；写入口各自守卫）。
 *
 * kind 白名单覆盖 LOOP-Q 卡面全部工作流族（Q14 部署/Q16 DNS-TLS/Q17 备份/Q19 法务/
 * Q20 AML/Q21 onboarding/Q22 gate/Q23 evidence/Q29 sandbox/Q30 G8/Q31 G9/Q35 开流量）。
 */
'use strict';

const Q_WORKFLOW_STATES = new Set([
  'unconfigured', 'configured', 'invalid_format', 'pending_verification', 'verified',
  'revoked', 'restart_required', 'blocked', 'authorized',
]);

const WORKFLOW_KINDS = new Set([
  'provider_onboarding', 'gate_authorization', 'sandbox_execution', 'dns_tls', 'kms_health',
  'backup_restore', 'deployment', 'legal_review', 'aml_finalization', 'evidence_record',
  'small_payment', 'small_payout', 'traffic_switch',
  // Q5/Q7 operational workflow families
  'valuation_import', 'digital_inventory', 'material_asset', 'fulfillment_queue', 'ops_config',
]);

// 转移表：state → { action → next }；未列出 = 原态
const TRANSITIONS = {
  unconfigured: {
    configure: (c) => (c.formatOk === false ? 'invalid_format' : (c.restartRequired ? 'restart_required' : 'configured')),
  },
  configured: {
    request_verification: () => 'pending_verification',
    block: () => 'blocked',
    restart_required: () => 'restart_required',
    configure: (c) => (c.formatOk === false ? 'invalid_format' : 'configured'),
    revoke: () => 'revoked',
  },
  invalid_format: {
    configure: (c) => (c.formatOk === false ? 'invalid_format' : 'configured'),
    revoke: () => 'revoked',
  },
  restart_required: {
    restart_acknowledged: (c) => (c.verified ? 'verified' : 'configured'),
    revoke: () => 'revoked',
  },
  pending_verification: {
    verification_passed: () => 'verified',
    verification_failed: () => 'configured',
    block: () => 'blocked',
    revoke: () => 'revoked',
  },
  verified: {
    authorize: () => 'authorized',
    block: () => 'blocked',
    request_verification: () => 'pending_verification',
    revoke: () => 'revoked',
  },
  blocked: {
    unblock: (c) => (c.authorize ? 'authorized' : 'verified'),
    revoke: () => 'revoked',
  },
  authorized: {
    revoke: () => 'revoked',
    block: () => 'blocked', // 授权过期/暂停
  },
  revoked: {
    configure: (c) => (c.formatOk === false ? 'invalid_format' : 'configured'),
  },
};

function ensureWorkflowTables(db) {
  const has = (name) => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(name);
  if (!has('q_workflow')) {
    db.exec(`CREATE TABLE q_workflow (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      subject TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'unconfigured',
      created_by TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )`);
  }
  if (!has('q_workflow_log')) {
    db.exec(`CREATE TABLE q_workflow_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_id INTEGER NOT NULL,
      from_state TEXT,
      to_state TEXT,
      action TEXT,
      actor_id INTEGER,
      actor TEXT,
      reason TEXT,
      ref TEXT,
      at TEXT DEFAULT (datetime('now'))
    )`);
  }
  if (!has('q_workflow_evidence')) {
    db.exec(`CREATE TABLE q_workflow_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      ref TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      actor TEXT,
      at TEXT DEFAULT (datetime('now'))
    )`);
  }
}

function workflowCreate(db, { kind, subject, actor }) {
  ensureWorkflowTables(db);
  if (!WORKFLOW_KINDS.has(kind)) {
    const e = new Error('ERR_WORKFLOW_KIND: tipo de flujo fuera de catálogo → ' + kind);
    e.code = 'ERR_WORKFLOW_KIND';
    throw e;
  }
  const info = db.prepare('INSERT INTO q_workflow (kind, subject, created_by) VALUES (?, ?, ?)').run(kind, String(subject || ''), actor ? actor.username : null);
  const id = info.lastInsertRowid;
  db.prepare('INSERT INTO q_workflow_log (workflow_id, from_state, to_state, action, actor_id, actor) VALUES (?, NULL, ?, ?, ?, ?)')
    .run(id, 'unconfigured', 'create', actor ? actor.id : null, actor ? actor.username : null);
  return { id, kind, subject: String(subject || ''), state: 'unconfigured' };
}

function workflowTransition(db, id, action, { actor, reason, ref, ...context } = {}) {
  ensureWorkflowTables(db);
  const row = db.prepare('SELECT * FROM q_workflow WHERE id = ?').get(id);
  if (!row) {
    const e = new Error('ERR_WORKFLOW_NOT_FOUND: flujo inexistente');
    e.code = 'ERR_WORKFLOW_NOT_FOUND';
    throw e;
  }
  const fn = (TRANSITIONS[row.state] || {})[action];
  if (!fn) return { ...row, state: row.state, history: workflowHistory(db, id) };
  const next = fn(context || {});
  if (!Q_WORKFLOW_STATES.has(next)) return { ...row, state: row.state, history: workflowHistory(db, id) };
  db.prepare('UPDATE q_workflow SET state = ?, updated_at = datetime(\'now\') WHERE id = ?').run(next, id);
  db.prepare('INSERT INTO q_workflow_log (workflow_id, from_state, to_state, action, actor_id, actor, reason, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, row.state, next, action, actor ? actor.id : null, actor ? actor.username : null, reason || null, ref || null);
  return workflowGet(db, id);
}

function workflowHistory(db, id) {
  return db.prepare('SELECT from_state AS "from", to_state AS "to", action, actor, reason, ref, at FROM q_workflow_log WHERE workflow_id = ? ORDER BY id').all(id);
}

function workflowGet(db, id) {
  const row = db.prepare('SELECT * FROM q_workflow WHERE id = ?').get(id);
  if (!row) return null;
  const evidence = db.prepare('SELECT id AS evidence_id, kind, ref, sha256, actor, at FROM q_workflow_evidence WHERE workflow_id = ? ORDER BY id').all(id);
  return { ...row, history: workflowHistory(db, id), evidence };
}

function workflowList(db, { kind, state, subject } = {}) {
  ensureWorkflowTables(db);
  const cond = [];
  const args = [];
  if (kind) { cond.push('kind = ?'); args.push(kind); }
  if (state) { cond.push('state = ?'); args.push(state); }
  if (subject) { cond.push('subject LIKE ?'); args.push('%' + subject + '%'); }
  const rows = db.prepare(`SELECT id, kind, subject, state, created_by, created_at, updated_at FROM q_workflow
    ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY updated_at DESC, id DESC LIMIT 200`).all(...args);
  return rows;
}

function workflowAttachEvidence(db, id, { kind, ref, sha256, actor, ...extra }, _opts) {
  ensureWorkflowTables(db);
  // 脱敏纪律：只持久化 kind/ref/sha256/actor——任何附加字段（含 value/plaintext/secret）剥离
  const clean = { kind: String(kind || ''), ref: String(ref || ''), sha256: String(sha256 || ''), actor: actor ? actor.username : null };
  if (!clean.kind || !clean.ref || clean.sha256.length !== 64) {
    const e = new Error('ERR_EVIDENCE_SHAPE: la evidencia requiere kind/ref/sha256(64 hex)');
    e.code = 'ERR_EVIDENCE_SHAPE';
    throw e;
  }
  const info = db.prepare('INSERT INTO q_workflow_evidence (workflow_id, kind, ref, sha256, actor) VALUES (?, ?, ?, ?, ?)')
    .run(id, clean.kind, clean.ref, clean.sha256, clean.actor);
  return { evidence_id: info.lastInsertRowid, kind: clean.kind, ref: clean.ref, sha256: clean.sha256, actor: clean.actor, persisted_fields: ['kind', 'ref', 'sha256', 'actor', 'at'] };
}

module.exports = { Q_WORKFLOW_STATES, WORKFLOW_KINDS, TRANSITIONS, ensureWorkflowTables, workflowCreate, workflowTransition, workflowGet, workflowList, workflowAttachEvidence };
