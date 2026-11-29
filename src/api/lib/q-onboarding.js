/**
 * LOOP-Q Q21：provider onboarding 工作流——账户/联系人/sandbox-production 标识、
 * 凭证版本（vault 写入）、字段核对、健康检查、NOT-VERIFIED 翻转、证据归档。
 * kind=provider_onboarding；meta 存 q_workflow 附属键（track_settings.q_onboarding_meta）。
 */
'use strict';

const PROVIDERS = new Set(['dlocal', 'generic-psp', 'generic-payout', 'skydropx', 'estafeta', 'twilio', 'aliyun', 'meta-capi', 'tiktok-capi']);

function metaKey(id) { return 'q_onboarding_meta:' + id; }

function readMeta(db, id) {
  try {
    const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(metaKey(id));
    return row ? JSON.parse(row.value) : {};
  } catch { return {}; }
}

function saveMeta(db, id, meta) {
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(metaKey(id), JSON.stringify(meta));
}

function open(db, { provider, actor, contact, stage }) {
  if (!PROVIDERS.has(provider)) {
    const e = new Error('ERR_ONBOARD_PROVIDER: proveedor fuera de catálogo');
    e.code = 'ERR_ONBOARD_PROVIDER';
    throw e;
  }
  const wf = require('./q-workflow');
  const w = wf.workflowCreate(db, { kind: 'provider_onboarding', subject: provider + ':' + (stage || 'sandbox'), actor });
  saveMeta(db, w.id, { provider, contact: String(contact || ''), stage: stage === 'production' ? 'production' : 'sandbox', verified: false });
  return w;
}

/** 凭证录入（写 vault）+ 字段核对开关。field_check=true 才进入待验证。 */
function submitCredentials(db, id, { actor, credentials, field_check }) {
  const wf = require('./q-workflow');
  const meta = readMeta(db, id);
  const vault = require('./config-vault').withDb({ getDB: () => db });
  for (const [k, v] of Object.entries(credentials || {})) {
    const s = String(v === undefined || v === null ? '' : v);
    if (s.trim()) vault.set(k, s, { updatedBy: actor.username });
  }
  saveMeta(db, id, { ...meta, field_check: !!field_check });
  const row = wf.workflowGet(db, id);
  const action = row.state === 'unconfigured' ? 'configure' : 'configure';
  const t = wf.workflowTransition(db, id, action, { actor });
  if (field_check && t.state === 'configured') {
    return wf.workflowTransition(db, id, 'request_verification', { actor, reason: 'field_check ok' });
  }
  return t;
}

/** 健康检查（结果由调用方 dry-run/provider health 提供）→ verified */
function healthCheck(db, id, { actor, result }) {
  const wf = require('./q-workflow');
  const row = wf.workflowGet(db, id);
  if (row.state !== 'pending_verification') {
    const e = new Error('ERR_ONBOARD_STATE: health check requiere revisión pendiente');
    e.code = 'ERR_ONBOARD_STATE';
    throw e;
  }
  if (result !== 'ok') {
    return wf.workflowTransition(db, id, 'verification_failed', { actor, reason: 'health:' + result });
  }
  const t = wf.workflowTransition(db, id, 'verification_passed', { actor, reason: 'health:ok' });
  const meta = readMeta(db, id);
  saveMeta(db, id, { ...meta, verified: true });
  return t;
}

/** sandbox → production 标识（需 sandbox_confirmed） */
function markProduction(db, id, { actor, sandbox_confirmed }) {
  if (!sandbox_confirmed) {
    const e = new Error('ERR_ONBOARD_STAGE: confirmar sandbox antes de producción');
    e.code = 'ERR_ONBOARD_STAGE';
    throw e;
  }
  const meta = readMeta(db, id);
  meta.stage = 'production';
  saveMeta(db, id, meta);
  return require('./q-workflow').workflowGet(db, id);
}

module.exports = { open, submitCredentials, healthCheck, markProduction, meta: readMeta, PROVIDERS };
