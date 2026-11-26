const { getDB } = require('../lib/db')
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_shipping_event (id INTEGER PRIMARY KEY AUTOINCREMENT, shipping_id INTEGER NOT NULL, event_id TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), UNIQUE(shipping_id, event_id))`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_mx_shipping_event_shipping ON mx_shipping_event(shipping_id, id)')
  return ['mx_shipping_event']
}
if (require.main === module) {
  if (!process.env.MX_DB_PATH) { console.error('未指定 MX_DB_PATH'); process.exitCode = 2 } else { console.log('[029_shipping_events] applied:', module.exports(getDB()).join(', ')) }
}
