const Database = require('better-sqlite3');
const db = new Database('E:/逆向/1/database/v6max.db');

const tables = ['country_currency', 'admin'];
for (const table of tables) {
  console.log('=== ' + table + ' ===');
  const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE tbl_name=?").all(table);
  for (const idx of indexes) {
    console.log('  [' + idx.type + '] ' + idx.name + ': ' + idx.sql);
  }
  const rows = db.prepare('SELECT * FROM ' + table + ' LIMIT 3').all();
  console.log('  现有数据: ' + JSON.stringify(rows));
}
db.close();
