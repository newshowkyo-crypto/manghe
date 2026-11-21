const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.resolve(__dirname, '../../../database/v6max.db');
const db = new Database(dbPath);

const user = db.prepare('SELECT id, mobile, password FROM member WHERE id = 1').get();
console.log('User:', user.mobile);
console.log('Password hash:', user.password);

// 测试常见密码
const passwords = ['123456', 'admin123', 'password', 'test123', '123456789'];
for (const pwd of passwords) {
  const match = bcrypt.compareSync(pwd, user.password);
  console.log(`Password "${pwd}": ${match ? 'MATCH' : 'NO MATCH'}`);
}

db.close();
