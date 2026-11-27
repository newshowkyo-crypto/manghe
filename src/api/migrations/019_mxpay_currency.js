/**
 * MX 二开迁移 019：mxpay_order.currency（LOOP-E06 多币种订单）
 * 值=本币 minor unit 计价币种（MXN/COP/CLP/PEN），存量行回填 'MXN'
 * 表名 mxpay_order 保留（语义已泛化为多国订单）
 * 运行：node migrations/019_mxpay_currency.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(mxpay_order)').all().map((c) => c.name);
  if (!cols.includes('currency')) {
    db.exec("ALTER TABLE mxpay_order ADD COLUMN currency TEXT DEFAULT 'MXN'");
  }
  const n = db.prepare("UPDATE mxpay_order SET currency = 'MXN' WHERE currency IS NULL").run().changes;
  return { ok: true, column: 'currency', backfilled: n };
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
  console.log('[init-mx-db] 019 迁移:', JSON.stringify(r));
}
