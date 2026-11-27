/**
 * LOOP-L L44：AML 风险标记与人工解除（冻结原因统一）。
 *   mx_cashout_risk 表：出金单命中 AML 规则时的风险标记（cashout_id, reason, rule, created_at, resolved_by, resolved_at, resolve_note）
 *   命中规则：金额 > UIF 申报阈值（对应 mx_uif_report 已生成）
 *   标记的出金单在 admin 打款前须人工解除（resolve）——状态机闸门（paid 前检查）。
 * 用法（routes/cashout.js 提交时调 markRisk；admin-mx paid 前调 hasUnresolvedRisk / resolveRisk）
 */
function ensureSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_cashout_risk (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cashout_id TEXT UNIQUE NOT NULL,
    member_id INTEGER NOT NULL,
    rule TEXT NOT NULL,             -- uif_threshold | frequent_reports
    reason TEXT NOT NULL,           -- 人读冻结原因（西语）
    resolved_by INTEGER,
    resolved_at TEXT,
    resolve_note TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
}

function markRisk(db, cashoutId, memberId, rule, reason) {
  ensureSchema(db);
  db.prepare('INSERT OR IGNORE INTO mx_cashout_risk (cashout_id, member_id, rule, reason) VALUES (?, ?, ?, ?)')
    .run(cashoutId, memberId, rule, reason);
}

function hasUnresolvedRisk(db, cashoutId) {
  ensureSchema(db);
  const row = db.prepare('SELECT id, rule, reason FROM mx_cashout_risk WHERE cashout_id = ? AND resolved_at IS NULL').get(cashoutId);
  return row || null;
}

function resolveRisk(db, cashoutId, adminId, note) {
  ensureSchema(db);
  if (!String(note || '').trim()) {
    const e = new Error('ERR_RISK_NOTE: El motivo del desbloqueo es obligatorio');
    e.code = 'ERR_RISK_NOTE';
    e.businessCode = 422;
    throw e;
  }
  const r = db.prepare("UPDATE mx_cashout_risk SET resolved_by = ?, resolved_at = datetime('now'), resolve_note = ? WHERE cashout_id = ? AND resolved_at IS NULL")
    .run(adminId, String(note).trim(), cashoutId);
  return r.changes > 0;
}

module.exports = { ensureSchema, markRisk, hasUnresolvedRisk, resolveRisk };
