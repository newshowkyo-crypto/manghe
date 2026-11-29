/**
 * LOOP-Q Q23：evidence 与外部资料中心——脱敏存储（随机名+sha256 绑定）、权限下载、
 * 过期与删除策略。文件落 EVIDENCE_DIR（不可公开访问，同 KYC/私有目录模式）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function evidenceDir(override) {
  return override || process.env.EVIDENCE_DIR || path.join(__dirname, '..', '..', '..', 'private-evidence');
}

const KINDS = new Set(['order_id', 'provider_txn_id', 'callback_digest', 'screenshot', 'certificate', 'contract', 'legal_review', 'rollback_ref', 'sandbox_log', 'reconciliation']);

/** 存储：随机落盘名（防枚举）+ 元数据（含 sha256/gate_ref/actor/保留期）入 q_evidence 表 */
function store(db, { dir, kind, ref, buffer, actor, gate_ref, retention_days }) {
  if (!KINDS.has(kind)) {
    const e = new Error('ERR_EVIDENCE_KIND: tipo de evidencia fuera de catálogo');
    e.code = 'ERR_EVIDENCE_KIND';
    throw e;
  }
  const buf = buffer;
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    const e = new Error('ERR_EVIDENCE_EMPTY: contenido vacío');
    e.code = 'ERR_EVIDENCE_EMPTY';
    throw e;
  }
  const outDir = evidenceDir(dir);
  fs.mkdirSync(outDir, { recursive: true });
  const stored_name = Date.now().toString(36) + crypto.randomBytes(8).toString('hex') + '.bin';
  fs.writeFileSync(path.join(outDir, stored_name), buf, { mode: 0o600 });
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const days = Number(retention_days === undefined ? 365 : retention_days);
  const info = db.prepare(`INSERT INTO q_evidence (kind, ref, stored_name, sha256, gate_ref, actor, retention_until, dir)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?), ?)`)
    .run(kind, String(ref || ''), stored_name, sha256, String(gate_ref || ''), actor ? actor.username : null, '+' + days + ' days', outDir);
  return { evidence_id: info.lastInsertRowid, stored_name, sha256, kind, ref: String(ref || ''), gate_ref: String(gate_ref || '') };
}

function getRow(db, id) {
  const row = db.prepare('SELECT * FROM q_evidence WHERE id = ?').get(id);
  if (!row) {
    const e = new Error('ERR_EVIDENCE_NOT_FOUND: evidencia inexistente');
    e.code = 'ERR_EVIDENCE_NOT_FOUND';
    throw e;
  }
  return row;
}

/** 哈希绑定校验：当前文件内容 hash === 元数据 sha256 */
function verify(db, id, buffer) {
  const row = getRow(db, id);
  const buf = fs.readFileSync(path.join(row.dir || evidenceDir(), row.stored_name));
  const actual = crypto.createHash('sha256').update(buffer).digest('hex');
  const stored = crypto.createHash('sha256').update(buf).digest('hex');
  return actual === row.sha256 && stored === row.sha256;
}

/** 权限下载：subject 需 canRead（RBAC 侧传入）；返回内容 buffer */
function readFor(db, id, subject) {
  if (!subject || !subject.canRead) {
    const e = new Error('ERR_EVIDENCE_PERM: sin permiso para descargar evidencia');
    e.code = 'ERR_EVIDENCE_PERM';
    throw e;
  }
  const row = getRow(db, id);
  return fs.readFileSync(path.join(row.dir || evidenceDir(), row.stored_name));
}

/** 过期清理：retention_until 已过的条目删除文件+行（策略面，返回清单） */
function purgeExpired(db, { now } = {}) {
  const cutoff = now || Date.now();
  const rows = db.prepare('SELECT id, stored_name, retention_until FROM q_evidence').all();
  const purged = [];
  for (const r of rows) {
    const until = r.retention_until ? Date.parse(r.retention_until.replace(' ', 'T') + 'Z') : null;
    if (until && until < cutoff) {
      try { fs.unlinkSync(path.join(evidenceDir(), r.stored_name)); } catch { /* 已删 */ }
      db.prepare('DELETE FROM q_evidence WHERE id = ?').run(r.id);
      purged.push(r.id);
    }
  }
  return { purged };
}

function ensureSchema(db) {
  const has = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='q_evidence'").get();
  if (!has) {
    db.exec(`CREATE TABLE q_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      ref TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      gate_ref TEXT,
      actor TEXT,
      retention_until TEXT,
      dir TEXT
    )`);
  }
}

module.exports = { store, verify, readFor, purgeExpired, ensureSchema, KINDS };
