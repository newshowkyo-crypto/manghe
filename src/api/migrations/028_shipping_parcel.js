const fs = require('fs')
const path = require('path')
function addColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name)
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON')
  for (const [column, definition] of [['weight_kg', 'REAL DEFAULT 1'], ['length_cm', 'REAL DEFAULT 10'], ['width_cm', 'REAL DEFAULT 10'], ['height_cm', 'REAL DEFAULT 10']]) addColumn(db, 'goods', column, definition)
  for (const [column, definition] of [
    ['recipient_name', 'TEXT'], ['recipient_phone', 'TEXT'], ['recipient_street', 'TEXT'], ['recipient_district', 'TEXT'], ['recipient_city', 'TEXT'], ['recipient_state', 'TEXT'], ['recipient_postcode', 'TEXT'], ['parcel_weight_kg', 'REAL DEFAULT 1'], ['parcel_length_cm', 'REAL DEFAULT 10'], ['parcel_width_cm', 'REAL DEFAULT 10'], ['parcel_height_cm', 'REAL DEFAULT 10'], ['failure_reason', 'TEXT'], ['failed_at', 'TEXT'], ['incident_flag', 'INTEGER DEFAULT 0'], ['incident_note', 'TEXT'], ['incident_by', 'INTEGER'], ['incident_at', 'TEXT']
  ]) addColumn(db, 'mx_shipping', column, definition)
  return ['goods.weight_kg', 'goods.length_cm', 'goods.width_cm', 'goods.height_cm', 'mx_shipping.snapshot']
}
if (require.main === module) {
  if (!process.env.MX_DB_PATH) { console.error('未指定 MX_DB_PATH'); process.exitCode = 2 } else {
    const { getDB } = require('../lib/db'); console.log('[028_shipping_parcel] applied:', module.exports(getDB()).join(', '))
  }
}
