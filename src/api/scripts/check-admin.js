const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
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
