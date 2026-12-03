// R08（G-90 加载期陷阱第四例·根修）：模块顶层 require('../lib/db') 会在「被 require 收集迁移」
// 的宿主（runAllMigrations 逐文件 require）里提前拉起 lib/db——宿主无哑 MX_DB_PATH 时 exit 90
// （callback-security / payout-failure-callback 裸跑复现）。getDB 改函数内按需 require：
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_shipping_event (id INTEGER PRIMARY KEY AUTOINCREMENT, shipping_id INTEGER NOT NULL, event_id TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), UNIQUE(shipping_id, event_id))`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_mx_shipping_event_shipping ON mx_shipping_event(shipping_id, id)')
  return ['mx_shipping_event']
}
if (require.main === module) {
  const { getDB } = require('../lib/db')
  if (!process.env.MX_DB_PATH) { console.error('未指定 MX_DB_PATH'); process.exitCode = 2 } else { console.log('[029_shipping_events] applied:', module.exports(getDB()).join(', ')) }
}
