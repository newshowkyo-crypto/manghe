function hasColumn(db, table, column) { return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column) }
module.exports = function runMigration(db) {
  for (const [name, definition] of [['doc_type', 'TEXT'], ['reject_reason', 'TEXT'], ['document_number', 'TEXT']]) if (!hasColumn(db, 'mx_kyc', name)) db.exec(`ALTER TABLE mx_kyc ADD COLUMN ${name} ${definition}`)
  return ['mx_kyc.doc_type', 'mx_kyc.reject_reason', 'mx_kyc.document_number']
}
if (require.main === module) { if (!process.env.MX_DB_PATH) { console.error('未指定 MX_DB_PATH'); process.exitCode = 2 } else { const { getDB } = require('../lib/db'); console.log('[030_mx_kyc_docs] applied:', module.exports(getDB()).join(', ')) } }
