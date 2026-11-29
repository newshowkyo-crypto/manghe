/**
 * LOOP-P P05：加密 secret vault——config_vault（现行值）与 config_vault_versions（版本链）。
 *   config_vault:          key TEXT PK, ciphertext BLOB, nonce BLOB, tag BLOB, sha256 TEXT,
 *                          version INTEGER, revoked INTEGER DEFAULT 0,
 *                          updated_by TEXT, updated_at TEXT DEFAULT (datetime('now'))
 *   config_vault_versions: key TEXT, version INTEGER, ciphertext BLOB, nonce BLOB, tag BLOB,
 *                          sha256 TEXT, created_at TEXT DEFAULT (datetime('now')),
 *                          PRIMARY KEY (key, version)
 * 明文永不落库：AES-256-GCM（AEAD），每条 secret 独立随机 12 字节 nonce。
 * master key 只来自 CONFIG_ENCRYPTION_KEY（环境/KMS；64 hex 或 32 字节 base64/原始），
 * 缺失或弱 key 时拒绝启动（assertMasterKey throw，无任何默认值）。
 * 迁移幂等（CREATE TABLE IF NOT EXISTS）。
 * 运行：node migrations/044_config_vault.js（需显式 MX_DB_PATH，G-90）
 */
module.exports = function runMigration(db) {
  const applied = [];
  const hasTable = (name) => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(name);
  if (!hasTable('config_vault')) {
    db.exec(`CREATE TABLE config_vault (
      key TEXT PRIMARY KEY,
      ciphertext BLOB NOT NULL,
      nonce BLOB NOT NULL,
      tag BLOB NOT NULL,
      sha256 TEXT NOT NULL,
      hint_last4 TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      revoked INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    )`);
    applied.push('config_vault');
  }
  if (!hasTable('config_vault_versions')) {
    db.exec(`CREATE TABLE config_vault_versions (
      key TEXT NOT NULL,
      version INTEGER NOT NULL,
      ciphertext BLOB NOT NULL,
      nonce BLOB NOT NULL,
      tag BLOB NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (key, version)
    )`);
    applied.push('config_vault_versions');
  }
  return applied;
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[044_config_vault] MX_DB_PATH is required (G-90: no default db path)');
    process.exit(90);
  }
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[044_config_vault] applied:', JSON.stringify(applied));
}
