/**
 * 测试用户初始化脚本
 * 
 * 在隔离测试数据库中创建测试用户并设置余额。
 * 仅用于测试环境，禁止在生产环境使用。
 * 
 * 使用方式：
 *   node scripts/init-test-users.js
 * 
 * 前置条件：
 *   - DB_PATH 环境变量已设置
 */
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const dbPath = process.env.DB_PATH;
if (!dbPath) {
  console.error('错误：未设置 DB_PATH 环境变量');
  process.exit(1);
}

const db = new Database(dbPath);

// 测试用户配置
const TEST_USERS = [
  { id: 3, mobile: '13800138001', password: 'test123456', balance: 1000000 },
  { id: 4, mobile: '13800138002', password: 'test123456', balance: 1000000 },
];

console.log('=== 初始化测试用户 ===\n');

for (const user of TEST_USERS) {
  const hashedPassword = bcrypt.hashSync(user.password, 10);
  
  // 检查用户是否存在
  const existing = db.prepare('SELECT id FROM member WHERE id = ?').get(user.id);
  
  if (existing) {
    // 更新密码和余额
    db.prepare(`
      UPDATE member 
      SET password = ?, balance = ?, status = 1
      WHERE id = ?
    `).run(hashedPassword, user.balance, user.id);
    console.log(`✓ 更新用户 ${user.mobile} (ID: ${user.id})，余额: ${user.balance}分`);
  } else {
    // 创建新用户
    db.prepare(`
      INSERT INTO member (id, mobile, password, balance, status, created_at)
      VALUES (?, ?, ?, ?, 1, datetime('now'))
    `).run(user.id, user.mobile, hashedPassword, user.balance);
    console.log(`✓ 创建用户 ${user.mobile} (ID: ${user.id})，余额: ${user.balance}分`);
  }
}

db.close();
console.log('\n✅ 测试用户初始化完成');
