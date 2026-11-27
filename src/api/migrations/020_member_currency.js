/**
 * MX 二开迁移 020：member.currency_code（LOOP-E08 / D-E1 币种绑定）
 * 注册时锁定（MXN/COP/CLP/PEN），锁定后不可改；存量回填 'MXN'（MX 零变化）
 * 运行：node migrations/020_member_currency.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(member)').all().map((c) => c.name);
  if (!cols.includes('currency_code')) {
    db.exec("ALTER TABLE member ADD COLUMN currency_code TEXT");
  }
  const n = db.prepare("UPDATE member SET currency_code = 'MXN' WHERE currency_code IS NULL").run().changes;
  return { ok: true, column: 'currency_code', backfilled: n };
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
  console.log('[init-mx-db] 020 迁移:', JSON.stringify(r));
}
