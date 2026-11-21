const path = require('path');
const Database = require('better-sqlite3');
const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'), { readonly: true });

console.log('=== prize_record schema ===');
const schema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='prize_record'").get();
console.log(schema.sql);

console.log('\n=== sample prize_record ===');
const samples = db.prepare("SELECT * FROM prize_record LIMIT 3").all();
console.log(samples);

db.close();
