/**
 * MX 二开迁移 022：commission_ledger_mx.currency（LOOP-E10 多币种佣金）
 * 佣金按下级充值币种记账（bps 不变）；跨币解冻按 seed 汇率折上级币种 floor
 * 运行：node migrations/022_commission_currency.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(commission_ledger_mx)').all().map((c) => c.name);
  if (!cols.length) return { ok: true, skipped: '表未建' };
  if (!cols.includes('currency')) {
    db.exec("ALTER TABLE commission_ledger_mx ADD COLUMN currency TEXT DEFAULT 'MXN'");
  }
  const n = db.prepare("UPDATE commission_ledger_mx SET currency = 'MXN' WHERE currency IS NULL").run().changes;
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
  console.log('[init-mx-db] 022 迁移:', JSON.stringify(r));
}
