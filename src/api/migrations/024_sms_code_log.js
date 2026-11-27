/**
 * MX 二开迁移 024：sms_code_log（H05 手机验证码登录）
 * code 存 sha256 hash（不存明文）；attempts≤5 锁定；expires 10 分钟；used 单次消费
 * 运行：node migrations/024_sms_code_log.js
 */
const crypto = require('crypto');

function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS sms_code_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mobile TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    purpose TEXT DEFAULT 'login',
    expires_at TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,
    used INTEGER DEFAULT 0,
    ip TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_sms_mobile ON sms_code_log(mobile, purpose, created_at)`);
  return { ok: true, table: 'sms_code_log' };
}

module.exports = runMigration;

if (require.main === module) {
  const path = require('path');
  const Database = require('better-sqlite3');
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(1);
  }
  const dbPath = process.env.MX_DB_PATH;
  const db = new Database(dbPath);
  db.pragma('legacy_alter_table = ON');
  const r = runMigration(db);
  console.log('[init-mx-db] 024 迁移:', JSON.stringify(r));
}
