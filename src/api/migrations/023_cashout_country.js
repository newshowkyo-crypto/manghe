/**
 * MX 二开迁移 023：cashout.country / cashout.currency（LOOP-E12 国别出金）
 * 存量回填 MX/MXN
 * 运行：node migrations/023_cashout_country.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(cashout)').all().map((c) => c.name);
  if (!cols.length) return { ok: true, skipped: '表未建' };
  let added = [];
  if (!cols.includes('country')) { db.exec("ALTER TABLE cashout ADD COLUMN country TEXT DEFAULT 'MX'"); added.push('country'); }
  if (!cols.includes('currency')) { db.exec("ALTER TABLE cashout ADD COLUMN currency TEXT DEFAULT 'MXN'"); added.push('currency'); }
  const n = db.prepare("UPDATE cashout SET country = 'MX', currency = 'MXN' WHERE country IS NULL OR currency IS NULL").run().changes;
  return { ok: true, added, backfilled: n };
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
  console.log('[init-mx-db] 023 迁移:', JSON.stringify(r));
}
