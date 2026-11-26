module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_uif_report (id INTEGER PRIMARY KEY AUTOINCREMENT, cashout_id TEXT NOT NULL UNIQUE, member_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, country TEXT NOT NULL, fee_cents INTEGER NOT NULL, clabe TEXT NOT NULL, clabe_name TEXT NOT NULL, uma_mxn REAL NOT NULL, threshold_uma REAL NOT NULL, threshold_cents INTEGER NOT NULL, determination_mode TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), exported_at TEXT, exported_by INTEGER)`)
  return ['mx_uif_report']
}
if (require.main === module) { if (!process.env.MX_DB_PATH) { console.error('未指定 MX_DB_PATH'); process.exitCode = 2 } else { const { getDB } = require('../lib/db'); console.log('[031_uif_reports] applied:', module.exports(getDB()).join(', ')) } }
