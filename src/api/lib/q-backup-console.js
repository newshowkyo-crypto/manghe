/**
 * LOOP-Q Q17：mensaje——mensaje（mensaje/mensaje/mensaje，protected mensaje）、
 * backupNow（mensaje via sqlite backup API）、verifyBackup（sha256 checksum）、
 * restoreBackup（mensaje + mensaje + mensaje）。protected DB（database/blindbox-mx.db）
 * mensaje——mensaje（G-90 + LOOP-O drill mensaje）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROTECTED_RE = /(^|[\\/])database[\\/]blindbox-mx\.db(-wal|-shm|-journal)?$/i;

function isProtectedDbPath(p) {
  return PROTECTED_RE.test(String(p || ''));
}

const DEFAULT_CFG = { backup_path: null, interval_hours: 6, retention_days: 14, enabled: false };

function configureBackup(db, patch = {}) {
  const cfg = readBackupConfig(db);
  if (patch.backup_path !== undefined) {
    const bp = String(patch.backup_path);
    if (!bp.trim()) throw configErr('backup_path vacío');
    if (isProtectedDbPath(bp) || /blindbox-mx\.db/i.test(bp)) {
      const e = new Error('ERR_BACKUP_PROTECTED: la ruta apunta al DB protegido; el respaldo usa MX_DB_PATH explícito de la base operativa');
      e.code = 'ERR_BACKUP_PROTECTED';
      throw e;
    }
    cfg.backup_path = bp;
  }
  for (const k of ['interval_hours', 'retention_days']) {
    if (patch[k] !== undefined) {
      const v = Number(patch[k]);
      if (!Number.isFinite(v) || v <= 0 || !Number.isInteger(v)) throw configErr(k + ' debe ser entero positivo');
      cfg[k] = v;
    }
  }
  if (patch.enabled !== undefined) cfg.enabled = !!patch.enabled;
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('q_backup_config', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(cfg));
  return cfg;
}

function configErr(msg) {
  const e = new Error('ERR_BACKUP_CONFIG: ' + msg);
  e.code = 'ERR_BACKUP_CONFIG';
  return e;
}

function readBackupConfig(db) {
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'q_backup_config'").get();
    if (row) return { ...DEFAULT_CFG, ...JSON.parse(row.value) };
  } catch { /* mensaje/mensaje */ }
  return { ...DEFAULT_CFG };
}

/** mensaje：better-sqlite3 backup API（WAL mensaje）；mensaje { file, sha256, size, at } */
function backupNow(db, { dir } = {}) {
  const cfg = readBackupConfig(db);
  const outDir = dir || cfg.backup_path;
  if (!outDir) throw configErr('backup_path no configurado (o indique dir explícito)');
  if (isProtectedDbPath(outDir)) throw configErr('backup_dir mensaje protected mensaje');
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, 'backup-' + Date.now() + '.sqlite');
  return db.backup(file).then(() => {
    const buf = fs.readFileSync(file);
    return { file, sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length, at: new Date().toISOString() };
  });
}

/** checksum mensaje */
function verifyBackup(file, sha256) {
  try {
    const buf = fs.readFileSync(file);
    return crypto.createHash('sha256').update(buf).digest('hex') === sha256;
  } catch { return false; }
}

/** mensaje：mensaje + mensaje + mensaje（mensaje hash mensaje）。mensaje protected mensaje。 */
function restoreBackup(backupFile, targetPath, { approver } = {}) {
  if (isProtectedDbPath(targetPath)) {
    const e = new Error('ERR_RESTORE_PROTECTED: el destino del restore apunta al DB protegido');
    e.code = 'ERR_RESTORE_PROTECTED';
    throw e;
  }
  if (!approver) {
    const e = new Error('ERR_RESTORE_APPROVAL: restore requiere aprobador explícito');
    e.code = 'ERR_RESTORE_APPROVAL';
    throw e;
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.copyFileSync(backupFile, targetPath);
  return {
    restored: true,
    target: targetPath,
    approver: String(approver),
    rollback_point: crypto.createHash('sha256').update(fs.readFileSync(backupFile)).digest('hex').slice(0, 16),
    at: new Date().toISOString(),
  };
}

module.exports = { configureBackup, readBackupConfig, backupNow, verifyBackup, restoreBackup, isProtectedDbPath };
