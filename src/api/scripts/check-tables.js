const Database = require('better-sqlite3');
const path = require('path');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
const db = new Database(dbPath);

for (const table of ['country_currency', 'admin']) {
  console.log(`\n=== ${table} ===`);
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  for (const col of columns) {
    console.log(`  ${col.name}: type=${col.type}, notnull=${col.notnull}, dflt_value=${col.dflt_value}`);
  }
}

db.close();
