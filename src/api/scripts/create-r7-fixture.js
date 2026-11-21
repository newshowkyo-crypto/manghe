/**
 * R8 合成fixture创建脚本（bcrypt修复版）
 *
 * 创建两会员四角色的隔离测试环境：
 * - 2个会员（member_level表）
 * - 4个后台管理员角色（admin_role表）
 * - BOX92×10 连续开奖fixture
 *
 * R8修复：密码使用bcrypt哈希（与正式登录一致），不再使用SHA-256
 *
 * 用法：
 *   DB_PATH=<隔离库> RUN_ID=<run-id> node scripts/create-r7-fixture.js
 */
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const DB_PATH = getDbPath(true);
const RUN_ID = process.env.RUN_ID;

assertNotMainDb(DB_PATH);
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R8] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R8] run-id: ${identity.runId}`);

const db = new Database(DB_PATH);

console.log('\n=== R8 合成fixture创建 ===\n');

// 1. 创建两会员（使用现有ID 1和2）
console.log('--- 创建两会员 ---');
const existingMembers = db.prepare('SELECT id, mobile FROM member ORDER BY id LIMIT 2').all();
let memberIds = [];

if (existingMembers.length >= 2) {
  // 使用现有会员
  memberIds = existingMembers.map(m => m.id);
  console.log(`  使用现有会员: ${memberIds.join(', ')}`);
  
  // R8修复：使用bcrypt哈希密码
  const hashedPassword = bcrypt.hashSync('test123456', 10);
  db.prepare('UPDATE member SET password = ?, balance = ?, updated_at = datetime(\'now\') WHERE id = ?').run(hashedPassword, 1000000, memberIds[0]);
  db.prepare('UPDATE member SET password = ?, balance = ?, updated_at = datetime(\'now\') WHERE id = ?').run(hashedPassword, 2000000, memberIds[1]);
  console.log(`  余额已更新: ${memberIds[0]}=1000000, ${memberIds[1]}=2000000`);
  console.log(`  密码已使用bcrypt哈希更新`);
} else {
  console.log('  现有会员不足，需要创建');
  // 创建新会员
  const maxId = db.prepare('SELECT MAX(id) as maxId FROM member').get();
  const startId = (maxId.maxId || 0) + 100;
  
  const members = [
    { id: startId, mobile: '18800000001', password: 'test123456', nickname: 'R8测试会员1', level: 1, balance: 1000000 },
    { id: startId + 1, mobile: '18800000002', password: 'test123456', nickname: 'R8测试会员2', level: 2, balance: 2000000 },
  ];
  
  for (const m of members) {
    const hashedPassword = bcrypt.hashSync(m.password, 10);
    db.prepare(`
      INSERT INTO member (id, mobile, password, nickname, balance, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
    `).run(m.id, m.mobile, hashedPassword, m.nickname, m.balance);
    
    console.log(`  会员 ${m.id}: ${m.nickname} (等级${m.level}, 余额${m.balance})`);
  }
  memberIds = members.map(m => m.id);
}

// 更新member的level_id
for (let i = 0; i < memberIds.length; i++) {
  const level = i + 1;
  db.prepare(`
    UPDATE member SET level_id = ?, updated_at = datetime('now') WHERE id = ?
  `).run(level, memberIds[i]);
  console.log(`  会员等级 ${memberIds[i]}: level_id=${level}`);
}

// 2. 创建四后台管理员角色
console.log('\n--- 创建四后台管理员角色 ---');

// 创建四个权限组
const authGroups = [
  { id: 101, name: 'R8超级管理员', rules: '["*"]', status: 1 },
  { id: 102, name: 'R8运营管理员', rules: '["dashboard","gameplay","shop","member"]', status: 1 },
  { id: 103, name: 'R8财务管理员', rules: '["finance","order","withdrawal","report"]', status: 1 },
  { id: 104, name: 'R8审计管理员', rules: '["audit","log","report"]', status: 1 },
];

for (const g of authGroups) {
  db.prepare(`
    INSERT OR REPLACE INTO auth_group (id, name, rules, status)
    VALUES (?, ?, ?, ?)
  `).run(g.id, g.name, g.rules, g.status);
  console.log(`  权限组 ${g.id}: ${g.name}`);
}

// R8修复：使用bcrypt哈希密码
const adminHashedPassword = bcrypt.hashSync('admin123456', 10);
const adminUsers = [
  { id: 9101, username: 'r8_admin', password: adminHashedPassword, nickname: 'R8超级管理员', group_id: 101, status: 1 },
  { id: 9102, username: 'r8_operator', password: bcrypt.hashSync('operator123456', 10), nickname: 'R8运营管理员', group_id: 102, status: 1 },
  { id: 9103, username: 'r8_finance', password: bcrypt.hashSync('finance123456', 10), nickname: 'R8财务管理员', group_id: 103, status: 1 },
  { id: 9104, username: 'r8_auditor', password: bcrypt.hashSync('auditor123456', 10), nickname: 'R8审计管理员', group_id: 104, status: 1 },
];

for (const a of adminUsers) {
  db.prepare(`
    INSERT OR REPLACE INTO admin (id, username, password, nickname, group_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(a.id, a.username, a.password, a.nickname, a.group_id, a.status);
  
  console.log(`  管理员 ${a.id}: ${a.username} (${a.nickname})`);
}

// 3. 确保BOX92存在且有足够库存
console.log('\n--- 确保BOX92存在 ---');
const box92 = db.prepare('SELECT id, name, price, stock FROM blind_box WHERE id = 92').get();
if (box92) {
  console.log(`  BOX92: ${box92.name} ¥${box92.price} 库存${box92.stock}`);
  // 确保库存充足（-1表示无限）
  if (box92.stock !== -1 && box92.stock < 20) {
    db.prepare('UPDATE blind_box SET stock = 100 WHERE id = 92').run();
    console.log('  库存已补充至100');
  }
} else {
  console.log('  BOX92不存在，创建...');
  db.prepare(`
    INSERT INTO blind_box (id, name, price, stock, status, created_at, updated_at)
    VALUES (92, 'R8测试盲盒', 12900, 100, 1, datetime('now'), datetime('now'))
  `).run();
  console.log('  BOX92已创建');
}

// 4. 确保BOX92有足够奖品
console.log('\n--- 确保BOX92奖品池 ---');
const prizeCount = db.prepare('SELECT COUNT(*) as count FROM blind_box_goods WHERE box_id = 92').get();
console.log(`  BOX92奖品数: ${prizeCount.count}`);

if (prizeCount.count < 5) {
  console.log('  奖品不足，添加测试奖品...');
  const testPrizes = [
    { id: 9201, name: 'R8测试奖品1', level: 'SSR', rate: 10, stock: 100 },
    { id: 9202, name: 'R8测试奖品2', level: 'SR', rate: 20, stock: 100 },
    { id: 9203, name: 'R8测试奖品3', level: 'R', rate: 30, stock: 100 },
    { id: 9204, name: 'R8测试奖品4', level: 'N', rate: 25, stock: 100 },
    { id: 9205, name: 'R8测试奖品5', level: '普通', rate: 15, stock: 100 },
  ];
  
  for (const p of testPrizes) {
    db.prepare(`
      INSERT OR REPLACE INTO blind_box_goods (id, box_id, goods_name, goods_level, rate, stock, status, created_at, updated_at)
      VALUES (?, 92, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
    `).run(p.id, p.name, p.level, p.rate, p.stock);
    console.log(`    添加: ${p.name} (${p.level}, rate=${p.rate})`);
  }
}

// 5. 验证fixture
console.log('\n--- Fixture验证 ---');
const memberCount = db.prepare('SELECT COUNT(*) as count FROM member WHERE id IN (?, ?)').get(memberIds[0], memberIds[1]);
const levelCount = db.prepare('SELECT COUNT(*) as count FROM member WHERE id IN (?, ?) AND level_id > 0').get(memberIds[0], memberIds[1]);
const adminCount = db.prepare('SELECT COUNT(*) as count FROM admin WHERE id IN (9101, 9102, 9103, 9104)').get();
const groupCount = db.prepare('SELECT COUNT(*) as count FROM auth_group WHERE id IN (101, 102, 103, 104)').get();
const boxCount = db.prepare('SELECT COUNT(*) as count FROM blind_box WHERE id = 92').get();
const prizeCount2 = db.prepare('SELECT COUNT(*) as count FROM blind_box_goods WHERE box_id = 92').get();

console.log(`  会员: ${memberCount.count}/2`);
console.log(`  会员等级: ${levelCount.count}/2`);
console.log(`  管理员: ${adminCount.count}/4`);
console.log(`  权限组: ${groupCount.count}/4`);
console.log(`  BOX92: ${boxCount.count}/1`);
console.log(`  BOX92奖品: ${prizeCount2.count}`);

// 6. 记录fixture信息
const fixtureInfo = {
  runId: RUN_ID,
  createdAt: new Date().toISOString(),
  passwordScheme: 'bcrypt',
  members: memberIds.map((id, i) => ({ id, level: i + 1 })),
  adminRoles: adminUsers.map(a => ({ id: a.id, username: a.username, group_id: a.group_id })),
  authGroups: authGroups.map(g => ({ id: g.id, name: g.name })),
  box92: { id: 92, prizes: prizeCount2.count },
  dbIdentity: identity,
};

const fs = require('fs');
const path = require('path');
const infoPath = path.join(path.dirname(DB_PATH), 'fixture-info.json');
fs.writeFileSync(infoPath, JSON.stringify(fixtureInfo, null, 2));
console.log(`\n✅ Fixture信息已保存: ${infoPath}`);

db.close();
console.log('\n✅ R8 fixture创建完成');
