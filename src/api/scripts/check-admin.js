const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.resolve(__dirname, '../../../database/v6max.db');
const db = new Database(dbPath);

const admin = db.prepare('SELECT id, username, password, status, group_id FROM admin LIMIT 1').get();
console.log('Admin:', admin.username);
console.log('Status:', admin.status);
console.log('Group:', admin.group_id);

// 测试常见密码
const passwords = ['admin123', '123456', 'admin', 'password', 'test123'];
for (const pwd of passwords) {
  const match = bcrypt.compareSync(pwd, admin.password);
  console.log(`Password "${pwd}": ${match ? 'MATCH' : 'NO MATCH'}`);
}

db.close();
