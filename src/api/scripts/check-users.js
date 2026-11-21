const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.resolve(__dirname, '../../../database/v6max.db');
const db = new Database(dbPath);

const users = db.prepare('SELECT id, mobile, nickname, balance FROM member ORDER BY id LIMIT 10').all();
console.log('Users:', JSON.stringify(users, null, 2));

db.close();
