const path = require('path');
const Database = require('better-sqlite3');
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(path.resolve(process.env.DB_PATH || process.env.MX_DB_PATH), { readonly: true });

console.log('=== prize_record schema ===');
const schema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='prize_record'").get();
console.log(schema.sql);

console.log('\n=== sample prize_record ===');
const samples = db.prepare("SELECT * FROM prize_record LIMIT 3").all();
console.log(samples);

db.close();
