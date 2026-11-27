const path = require('path');
const Database = require('better-sqlite3');
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(path.resolve(process.env.DB_PATH || process.env.MX_DB_PATH), { readonly: true });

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
