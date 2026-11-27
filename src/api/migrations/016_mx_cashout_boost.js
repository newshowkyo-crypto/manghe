/**
 * MX 二开迁移 016：cashout.first_boost 标记列（D06 首提加成改 paid 终态发放）
 * 申请时只打标（first_boost=1），审核 paid 时才发 MX$20 加成——rejected 不再白拿
 * 运行：node migrations/016_mx_cashout_boost.js
 */
function runMigration(db) {
  // legacy_alter_table 模式（记忆 B.1/B.2）；DDL 内禁止 -- 注释
  const cols = db.prepare('PRAGMA table_info(cashout)').all().map((c) => c.name);
  if (!cols.includes('first_boost')) {
    db.exec('ALTER TABLE cashout ADD COLUMN first_boost INTEGER DEFAULT 0');
  }
  return { ok: true, column: 'first_boost' };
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
  console.log('[init-mx-db] 016 迁移:', JSON.stringify(r));
}
