const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.resolve(__dirname, '../../../database/v6max.db');
const db = new Database(dbPath);

for (const table of ['country_currency', 'admin']) {
  console.log(`\n=== ${table} ===`);
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  for (const col of columns) {
    console.log(`  ${col.name}: type=${col.type}, notnull=${col.notnull}, dflt_value=${col.dflt_value}`);
  }
}

db.close();
