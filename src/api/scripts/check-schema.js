const path = require('path');
const Database = require('better-sqlite3');
const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'), { readonly: true });

console.log('=== member table schema ===');
const mSchema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='member'").get();
console.log(mSchema.sql);

console.log('\n=== member balance samples ===');
const members = db.prepare("SELECT id, username, balance FROM member LIMIT 5").all();
console.log(members);

console.log('\n=== blind_box price samples ===');
const boxes = db.prepare("SELECT id, name, price FROM blind_box LIMIT 5").all();
console.log(boxes);

console.log('\n=== money_log amount samples ===');
const logs = db.prepare("SELECT id, member_id, type, amount, before_bal, after_bal FROM money_log LIMIT 5").all();
console.log(logs);

console.log('\n=== prize_record prize_value samples ===');
const prizes = db.prepare("SELECT id, goods_name, prize_value, exchange_integral FROM prize_record LIMIT 5").all();
console.log(prizes);

db.close();
