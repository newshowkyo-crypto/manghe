const Database = require('better-sqlite3');
const db = new Database('database/v6max.db', { readonly: true });

console.log('=== blind_box_goods schema ===');
const r = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='blind_box_goods'").get();
console.log(r.sql);

console.log('\n=== sample prize_value values ===');
const samples = db.prepare("SELECT id, goods_name, prize_value, stock FROM blind_box_goods LIMIT 10").all();
console.log(samples);

console.log('\n=== member balance samples ===');
const members = db.prepare("SELECT id, phone, balance FROM member LIMIT 5").all();
console.log(members);

console.log('\n=== blind_box price samples ===');
const boxes = db.prepare("SELECT id, name, price FROM blind_box LIMIT 5").all();
console.log(boxes);

console.log('\n=== prize_record prize_value samples ===');
const prizes = db.prepare("SELECT id, goods_name, prize_value FROM prize_record LIMIT 5").all();
console.log(prizes);

console.log('\n=== money_log amount samples ===');
const logs = db.prepare("SELECT id, member_id, type, amount, before_bal, after_bal FROM money_log LIMIT 5").all();
console.log(logs);

db.close();
