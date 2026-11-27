const Database = require('better-sqlite3');
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH));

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
