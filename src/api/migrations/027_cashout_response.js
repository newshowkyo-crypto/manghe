/**
 * MX 二开迁移 027：cashout.response（generic 代付通道回执列）
 * 回调 /api/callback/payout/generic 落 payout_paid_ok / payout_failed 审计
 * 运行：node migrations/027_cashout_response.js
 */
function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(cashout)').all().map((c) => c.name);
  if (!cols.includes('response')) {
    db.exec('ALTER TABLE cashout ADD COLUMN response TEXT');
    return { ok: true, added: 'response' };
  }
  return { ok: true, added: null, note: 'column exists' };
}

module.exports = runMigration;

if (require.main === module) {
  const path = require('path');
  const Database = require('better-sqlite3');
  const dbPath = process.env.MX_DB_PATH || path.resolve(__dirname, '../../../database/blindbox-mx.db');
  const db = new Database(dbPath);
  db.pragma('legacy_alter_table = ON');
  const r = runMigration(db);
  console.log('[init-mx-db] 027 迁移:', JSON.stringify(r));
}
