// LOOP-Q Q24/Q25/Q26：Q5 运营工作流——估值/库存审批、素材/客服/履约工作台、运营配置版本与回滚。
'use strict';
const crypto = require('crypto');

function workflow() { return require('./q-workflow'); }

function statsHash(stats) { return crypto.createHash('sha256').update(JSON.stringify(stats || {})).digest('hex'); }

/** 导入审批：preview/dry-run 统计先入 configured；approve 后 verified；reject blocked。原始 CSV 不入 workflow。 */
function recordImport(db, { kind, subject, stats, actor }) {
  const wf = workflow();
  const allowed = kind === 'valuation' ? 'valuation_import' : kind === 'digital_code' ? 'digital_inventory' : 'material_asset';
  const w = wf.workflowCreate(db, { kind: allowed, subject: subject || kind, actor });
  const safeStats = Object.fromEntries(Object.entries(stats || {}).filter(([k, v]) => typeof v === 'number' || typeof v === 'boolean'));
  const ref = 'stats:' + statsHash(safeStats);
  wf.workflowTransition(db, w.id, 'configure', { actor, ref, reason: 'dry-run/previsualización completada' });
  wf.workflowAttachEvidence(db, w.id, { kind: 'reconciliation', ref, sha256: statsHash(stats), actor }, {});
  return { ...wf.workflowGet(db, w.id), stats_summary: safeStats, stats_hash: statsHash(safeStats) };
}
function approveImport(db, id, { actor }) {
  const wf = workflow();
  const t = wf.workflowTransition(db, id, 'request_verification', { actor, reason: 'requiere aprobación de importación' });
  return wf.workflowTransition(db, id, 'verification_passed', { actor, reason: 'aprobado para importación' });
}
function rejectImport(db, id, { actor, reason }) {
  return workflow().workflowTransition(db, id, 'block', { actor, reason: reason || 'importación rechazada' });
}

/** 履约工作台动作：queue/incident/cancel/confirm-receipt 都进同一 workflow（真实物流仍由现有服务） */
function fulfillmentAction(db, { subject, action, actor, provider_ref }) {
  const wf = workflow();
  const existing = wf.workflowList(db, { kind: 'fulfillment_queue', subject }).find((x) => x.subject === subject && x.state !== 'revoked');
  const w = existing || wf.workflowCreate(db, { kind: 'fulfillment_queue', subject, actor });
  const ref = provider_ref ? 'provider:' + provider_ref : null;
  if (action === 'queue') return wf.workflowTransition(db, w.id, w.state === 'unconfigured' ? 'configure' : 'request_verification', { actor, ref });
  if (action === 'incident') { if (w.state === 'configured') wf.workflowTransition(db, w.id, 'request_verification', { actor, ref }); return wf.workflowTransition(db, w.id, 'block', { actor, reason: 'incident', ref }); }
  if (action === 'cancel') return wf.workflowTransition(db, w.id, 'revoke', { actor, reason: 'cancelled', ref });
  if (action === 'confirm_receipt') return wf.workflowTransition(db, w.id, 'verification_passed', { actor, reason: 'confirmed receipt', ref });
  const e = new Error('ERR_FULFILLMENT_ACTION: acción fuera de catálogo'); e.code = 'ERR_FULFILLMENT_ACTION'; throw e;
}

/** 运营配置版本：snapshot 是已脱敏的结构，version hash+diff；rollback 通过新版本写入（不覆盖历史） */
function saveOpsVersion(db, { key, value, actor, reason }) {
  const wf = workflow();
  const safe = redactOps(value);
  const hash = crypto.createHash('sha256').update(JSON.stringify(safe)).digest('hex');
  const old = wf.workflowList(db, { kind: 'ops_config', subject: key })[0];
  const w = old ? wf.workflowTransition(db, old.id, old.state === 'unconfigured' ? 'configure' : 'request_verification', { actor, ref: hash, reason }) : wf.workflowCreate(db, { kind: 'ops_config', subject: key, actor });
  if (!old) wf.workflowTransition(db, w.id, 'configure', { actor, ref: hash, reason });
  const id = old ? old.id : w.id;
  db.prepare(`CREATE TABLE IF NOT EXISTS q_ops_config_version (
    id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT, version INTEGER, value_json TEXT, sha256 TEXT, actor TEXT, reason TEXT, created_at TEXT DEFAULT (datetime('now'))
  )`).run();
  const prev = db.prepare('SELECT MAX(version) v FROM q_ops_config_version WHERE key = ?').get(key).v || 0;
  db.prepare('INSERT INTO q_ops_config_version (key, version, value_json, sha256, actor, reason) VALUES (?, ?, ?, ?, ?, ?)').run(key, prev + 1, JSON.stringify(safe), hash, actor && actor.username, reason || null);
  return { workflow_id: id, key, version: prev + 1, sha256: hash, value: safe };
}
function ensureOpsVersionTable(db) { db.prepare(`CREATE TABLE IF NOT EXISTS q_ops_config_version (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT, version INTEGER, value_json TEXT, sha256 TEXT, actor TEXT, reason TEXT, created_at TEXT DEFAULT (datetime('now')))`).run(); }
function rollbackOpsVersion(db, { key, version, actor }) {
  ensureOpsVersionTable(db);
  const row = db.prepare('SELECT * FROM q_ops_config_version WHERE key = ? AND version = ?').get(key, version);
  if (!row) { const e = new Error('ERR_OPS_VERSION: versión inexistente'); e.code = 'ERR_OPS_VERSION'; throw e; }
  return saveOpsVersion(db, { key, value: JSON.parse(row.value_json), actor, reason: 'rollback to version ' + version });
}
function listOpsVersions(db, key) { ensureOpsVersionTable(db); return db.prepare('SELECT id,key,version,sha256,actor,reason,created_at FROM q_ops_config_version WHERE key = ? ORDER BY version DESC').all(key); }
function redactOps(v) {
  if (Array.isArray(v)) return v.map(redactOps);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = /secret|token|password|authorization|api_key|private/i.test(k) ? '[REDACTED]' : redactOps(x);
    return out;
  }
  return v;
}

module.exports = { recordImport, approveImport, rejectImport, fulfillmentAction, saveOpsVersion, rollbackOpsVersion, listOpsVersions, redactOps };
