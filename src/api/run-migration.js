// 执行数据库迁移
const { getDB } = require('./lib/db');
const fs = require('fs');
const path = require('path');

const sqlFile = process.argv[2];
if (!sqlFile) {
  console.error('Usage: node run-migration.js <sql-file>');
  process.exit(1);
}

const sql = fs.readFileSync(path.resolve(__dirname, sqlFile), 'utf8');
const db = getDB();
db.exec(sql);
console.log('Migration completed');

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(t => t.name);
console.log('Total tables:', tables.length);
