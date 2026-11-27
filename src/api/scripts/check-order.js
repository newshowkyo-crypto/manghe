const path = require('path');
const Database = require('better-sqlite3');
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(path.resolve(process.env.DB_PATH || process.env.MX_DB_PATH), { readonly: true });

console.log('=== 检查 member 表 ===');
const members = db.prepare("SELECT id, mobile, balance, status FROM member WHERE id IN (3, 4)").all();
console.log('Member 3, 4:', members);

console.log('\n=== 检查 blind_box 26 ===');
const box = db.prepare("SELECT id, name, price, status FROM blind_box WHERE id = 26").get();
console.log('Box 26:', box);

console.log('\n=== 检查 blind_box_order 表结构 ===');
const schema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='blind_box_order'").get();
console.log(schema.sql);

db.close();
