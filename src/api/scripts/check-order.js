const path = require('path');
const Database = require('better-sqlite3');
const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'), { readonly: true });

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
