/**
 * LOOP-Q Q19：法务资料与审批工作流——draft→review→approved，内容变更重置 approved，
 * 退回重新审核，全过程证据与权限（workflow kind=legal_review）。
 */
'use strict';

function openReview(db, { type, actor }) {
  const wf = require('./q-workflow');
  return wf.workflowCreate(db, { kind: 'legal_review', subject: 'doc:' + type, actor });
}

function submitDraft(db, id, { actor, content_hash, reviewer }) {
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, id);
  // 内容变更（approved 后再 submit）重置为 pending（重新审核）——由 verified→request_verification 转移承载
  const action = row.state === 'unconfigured' ? 'configure' : (row.state === 'verified' ? 'request_verification' : (row.state === 'configured' ? 'request_verification' : 'configure'));
  const t = wf.workflowTransition(db, id, action, { actor, ref: content_hash });
  if (t.state === 'configured') {
    return wf.workflowTransition(db, id, 'request_verification', { actor, ref: content_hash, reason: 'reviewer:' + (reviewer || '') });
  }
  return t;
}

function approve(db, id, { actor, notes }) {
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, id);
  if (row.state !== 'pending_verification') {
    const e = new Error('ERR_LEGAL_STATE: solo se aprueba desde revisión pendiente');
    e.code = 'ERR_LEGAL_STATE';
    throw e;
  }
  const t = wf.workflowTransition(db, id, 'verification_passed', { actor, reason: notes || null });
  wf.workflowAttachEvidence(db, id, { kind: 'legal_review', ref: 'approval:' + actor.username, sha256: require('crypto').createHash('sha256').update(String(notes || '')).digest('hex'), actor }, {});
  return t;
}

function reject(db, id, { actor, notes }) {
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, id);
  if (row.state !== 'pending_verification') {
    const e = new Error('ERR_LEGAL_STATE: solo se rechaza desde revisión pendiente');
    e.code = 'ERR_LEGAL_STATE';
    throw e;
  }
  return wf.workflowTransition(db, id, 'verification_failed', { actor, reason: notes || null });
}

module.exports = { openReview, submitDraft, approve, reject, get: (db, id) => require('./q-workflow').workflowGet(db, id) };
