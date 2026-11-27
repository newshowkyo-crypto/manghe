/**
 * MX 二开迁移 018：attribution.country（LOOP-E03 投流链路国别维度）
 * 短链/storeclick 落地捕获记录国家（X-Geo-Country / ctry query / geo 中间件），存量行回填 'MX'
 * 运行：node migrations/018_attribution_country.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(attribution)').all().map((c) => c.name);
  if (!cols.includes('country')) {
    db.exec('ALTER TABLE attribution ADD COLUMN country TEXT');
  }
  const n = db.prepare("UPDATE attribution SET country = 'MX' WHERE country IS NULL").run().changes;
  return { ok: true, column: 'country', backfilled: n };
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
  console.log('[init-mx-db] 018 迁移:', JSON.stringify(r));
}
