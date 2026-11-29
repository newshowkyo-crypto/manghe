/**
 * LOOP-Q Q20：AML 定稿工作流——CO/CL/PE 阈值定稿需依据文件（contract 证据）+ 复核人；
 * 定稿 → authorized（gate provisional=false）；变更回滚 → revoked（恢复 provisional）。
 * 未批准不翻 gate（gateView 与 cashout.getAml 存量一致）。
 */
'use strict';

function finalize(db, { country, actor, basis_ref, reviewer }) {
  const cc = String(country || '').toUpperCase();
  if (!['CO', 'CL', 'PE'].includes(cc)) {
    const e = new Error('ERR_AML_COUNTRY: país fuera de catálogo (CO/CL/PE)');
    e.code = 'ERR_AML_COUNTRY';
    throw e;
  }
  if (!basis_ref || !String(basis_ref).trim()) {
    const e = new Error('ERR_AML_BASIS: la finalización requiere archivo de fundamento (basis_ref)');
    e.code = 'ERR_AML_BASIS';
    throw e;
  }
  const wf = require('./q-workflow');
  const w = wf.workflowCreate(db, { kind: 'aml_finalization', subject: 'aml:' + cc, actor });
  wf.workflowTransition(db, w.id, 'configure', { actor, ref: basis_ref });
  wf.workflowTransition(db, w.id, 'request_verification', { actor, reason: 'solicitud de finalización' });
  wf.workflowAttachEvidence(db, w.id, { kind: 'contract', ref: String(basis_ref), sha256: require('crypto').createHash('sha256').update(String(basis_ref) + '|' + cc).digest('hex'), actor }, {});
  const reviewerActor = { ...actor, username: reviewer || actor.username };
  wf.workflowTransition(db, w.id, 'verification_passed', { actor: reviewerActor, reason: 'revisión de fundamento' });
  const t = wf.workflowTransition(db, w.id, 'authorize', { actor: reviewerActor, ref: basis_ref });
  // 定稿落存量（与 Q14/P14 同一存储：track_settings.aml_<cc>.provisional=false）
  const cur = require('./cashout').getAml(db, cc);
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run('aml_' + cc.toLowerCase(), JSON.stringify({ ...cur, provisional: false, finalized_by: reviewer || actor.username, finalized_at: new Date().toISOString(), basis_ref }));
  return t;
}

function rollback(db, { country, actor, reason }) {
  const cc = String(country || '').toUpperCase();
  const wf = require('./q-workflow');
  const row = db.prepare("SELECT id FROM q_workflow WHERE kind = 'aml_finalization' AND subject = ? ORDER BY id DESC LIMIT 1").get('aml:' + cc);
  let t;
  if (row) {
    t = wf.workflowTransition(db, row.id, 'revoke', { actor, reason });
  } else {
    const w = wf.workflowCreate(db, { kind: 'aml_finalization', subject: 'aml:' + cc, actor });
    t = wf.workflowTransition(db, w.id, 'revoke', { actor, reason });
  }
  // 存量恢复 provisional
  const cur = require('./cashout').getAml(db, cc);
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run('aml_' + cc.toLowerCase(), JSON.stringify({ ...cur, provisional: true, rolled_back_by: actor.username }));
  return t;
}

/** gate 视图：三国 provisional 现值（与 readiness 同判据：存量 provisional !== false → true） */
function gateView(db) {
  const cashout = require('./cashout');
  const out = {};
  for (const cc of ['CO', 'CL', 'PE']) {
    const cfg = cashout.getAml(db, cc);
    out[cc] = { provisional: cfg.provisional !== false, mode: cfg.mode || null };
  }
  return out;
}

module.exports = { finalize, rollback, gateView };
