const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.resolve(__dirname, '../../../database/v6max.db');
const db = new Database(dbPath);

const user = db.prepare('SELECT id, mobile, status, last_login_ip, last_login_at FROM member WHERE id = 1').get();
console.log('User:', JSON.stringify(user, null, 2));

db.close();
