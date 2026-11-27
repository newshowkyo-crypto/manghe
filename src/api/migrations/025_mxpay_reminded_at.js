/**
 * MX 二开迁移 025：mxpay_order.reminded_at（L08 OXXO 未付挽留）
 * 提醒 job 一次性标记位：NULL=未提醒；落库后跳过（单笔只提醒一次）
 * 运行：node migrations/025_mxpay_reminded_at.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(mxpay_order)').all().map((c) => c.name);
  if (!cols.includes('reminded_at')) {
    db.exec('ALTER TABLE mxpay_order ADD COLUMN reminded_at DATETIME NULL');
    return { ok: true, added: 'reminded_at' };
  }
  return { ok: true, added: null, note: 'column exists' };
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
  console.log('[init-mx-db] 025 迁移:', JSON.stringify(r));
}
