/**
 * LOOP-Q Q22：gate authorization 工作流——后台审批生成与签名（替代/等价 gate-authorizations.json 手签面）。
 * 多管理员（请求人≠审批人）、金额上限（G8/G9 ≤200）、依赖链（G8⇐G1、G9 独立前置）、撤销、过期。
 * AUTHORIZED 只能由有效审批产生（双条件：状态 authorized + 未过期 + 依赖满足）。
 *
 * 存储：q_workflow（kind=gate_authorization, subject=G#）+ q_gate_meta（track_settings 单键 JSON）。
 */
'use strict';
const crypto = require('crypto');

const DEPENDENCIES = { G8: ['G1'], G9: [], G1: [], G2: [], G3: [], G4: [], G5: [], G6: [], G7: [] };
const AMOUNT_GATES = new Set(['G8', 'G9']);

function metaAll(db) {
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'q_gate_meta'").get();
    return row ? JSON.parse(row.value) : {};
  } catch { return {}; }
}
function saveMetaAll(db, meta) {
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('q_gate_meta', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(meta));
}

function gateMeta(db, gate) { return metaAll(db)[gate] || null; }

/** 请求授权（第一管理员）：amount 上限校验 + 有效期 */
function request(db, { gate, actor, amount_limit_mxn, valid_days, note }) {
  if (!/^G[1-9]$/.test(String(gate || ''))) {
    const e = new Error('ERR_GATE_UNKNOWN: gate fuera de catálogo (G1-G9)');
    e.code = 'ERR_GATE_UNKNOWN';
    throw e;
  }
  let expires_at = null;
  const days = Number(valid_days === undefined ? 7 : valid_days);
  if (!Number.isFinite(days) || days < 0 || !Number.isInteger(days)) {
    const e = new Error('ERR_GATE_VALIDITY: valid_days debe ser entero ≥ 0');
    e.code = 'ERR_GATE_VALIDITY';
    throw e;
  }
  if (AMOUNT_GATES.has(gate)) {
    const lim = Number(amount_limit_mxn);
    if (!Number.isFinite(lim) || lim <= 0) {
      const e = new Error('ERR_GATE_AMOUNT: ' + gate + ' requiere amount_limit_mxn positivo');
      e.code = 'ERR_GATE_AMOUNT';
      throw e;
    }
    if (lim > 200) {
      const e = new Error('ERR_GATE_AMOUNT: ' + gate + ' amount_limit_mxn > 200 MXN (límite de montos pequeños de integración)');
      e.code = 'ERR_GATE_AMOUNT';
      throw e;
    }
  }
  // days=0 = 立即过期（签发即失效——演练/撤销面）；days>0 = 窗口
  expires_at = new Date(Date.now() + days * 86400000).toISOString();
  const wf = require('./q-workflow');
  const w = wf.workflowCreate(db, { kind: 'gate_authorization', subject: gate, actor });
  wf.workflowTransition(db, w.id, 'configure', { actor, reason: note || null });
  const t = wf.workflowTransition(db, w.id, 'request_verification', { actor, reason: 'solicitud de autorización' });
  const meta = metaAll(db);
  meta[gate] = meta[gate] || [];
  meta[gate].push({
    workflow_id: w.id, requested_by: actor.username, approved_by: null,
    amount_limit_mxn: AMOUNT_GATES.has(gate) ? Number(amount_limit_mxn) : null,
    expires_at, revoked: false, signature: crypto.createHash('sha256').update(w.id + '|' + gate + '|' + actor.username + '|' + Date.now()).digest('hex').slice(0, 32),
  });
  saveMetaAll(db, meta);
  return { ...t, amount_limit_mxn: AMOUNT_GATES.has(gate) ? Number(amount_limit_mxn) : null };
}

/** 审批（第二管理员，≠请求人）→ authorized */
function approve(db, id, { actor }) {
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, id);
  const meta = metaAll(db);
  const entry = (meta[row.subject] || []).find((m) => m.workflow_id === id);
  if (!entry) {
    const e = new Error('ERR_GATE_ENTRY: autorización no encontrada');
    e.code = 'ERR_GATE_ENTRY';
    throw e;
  }
  if (entry.requested_by === actor.username) {
    const e = new Error('ERR_GATE_SELF_APPROVE: el solicitante no puede aprobar (se requiere segundo administrador)');
    e.code = 'ERR_GATE_SELF_APPROVE';
    throw e;
  }
  if (entry.revoked) {
    const e = new Error('ERR_GATE_REVOKED: autorización revocada');
    e.code = 'ERR_GATE_REVOKED';
    throw e;
  }
  entry.approved_by = actor.username;
  entry.approved_at = new Date().toISOString();
  saveMetaAll(db, meta);
  wf.workflowTransition(db, id, 'verification_passed', { actor, reason: 'revisión del segundo administrador' });
  const t = wf.workflowTransition(db, id, 'authorize', { actor, reason: 'approved by ' + actor.username });
  return { ...t, amount_limit_mxn: entry.amount_limit_mxn };
}

function revoke(db, id, { actor, reason }) {
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, id);
  const meta = metaAll(db);
  const entry = (meta[row.subject] || []).find((m) => m.workflow_id === id);
  if (entry) entry.revoked = true;
  saveMetaAll(db, meta);
  const action = row.state === 'authorized' ? 'revoke' : (row.state === 'verified' ? 'revoke' : (row.state === 'blocked' ? 'revoke' : 'revoke'));
  return wf.workflowTransition(db, id, 'revoke', { actor, reason });
}

/** 依赖链：deps 全部 authorizedNow */
function dependenciesSatisfied(db, gate) {
  const deps = DEPENDENCIES[gate] || [];
  for (const d of deps) {
    if (!authorizedNow(db, d)) return { ok: false, missing: [d] };
  }
  return { ok: true, missing: [] };
}

/** 双条件判定：有 approved 条目、未撤销、未过期、依赖满足（取最新条目） */
function authorizedNow(db, gate) {
  const list = gateMeta(db, gate);
  const entry = Array.isArray(list) ? list[list.length - 1] : list;
  if (!entry || entry.revoked || !entry.approved_by) return false;
  if (entry.expires_at && Date.parse(entry.expires_at) < Date.now()) return false;
  const deps = dependenciesSatisfied(db, gate);
  if (!deps.ok) return false;
  // workflow 状态必须 authorized
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, entry.workflow_id);
  return row && row.state === 'authorized';
}

module.exports = { request, approve, revoke, dependenciesSatisfied, authorizedNow, gateMeta, DEPENDENCIES };
