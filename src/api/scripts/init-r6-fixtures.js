const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6 合成 fixture 初始化脚本 v2
 *
 * 在隔离库中创建：
 * - 2 个合成会员（正常状态，独立 ID 段）
 * - 4 个后台管理员（superadmin/admin/editor/viewer）
 * - 四角色组
 *
 * 用法：
 *   DB_PATH=<隔离库路径> node scripts/init-r6-fixtures.js
 *
 * 安全：
 * - 拒绝主库路径
 * - 缺 DB_PATH 非零退出
 */
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = r13TestContext.dbPath;
if (!DB_PATH) {
  console.error('错误：未设置 DB_PATH 环境变量');
  process.exit(1);
}

const resolved = path.resolve(DB_PATH);
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const mainDb = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
if (resolved === mainDb) {
  console.error('错误：拒绝使用主库作为测试库');
  process.exit(1);
}

const db = new Database(DB_PATH);

// 不跳过已存在的用户，确保密码和状态一致
const existing = db.prepare("SELECT COUNT(*) c FROM member WHERE mobile LIKE '139000000%' AND id >= 1001").get();
if (existing.c >= 2) {
  console.log('R6 fixture 用户已存在，更新密码和状态');
}

const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

// 创建四角色组（如果不存在）
const groups = [
  { id: 1, name: '超级管理员', rules: '["*"]', status: 1 },
  { id: 2, name: '管理员', rules: '["member.*","box.*","order.*"]', status: 1 },
  { id: 3, name: '编辑', rules: '["member.index","member.level","box.index","box.goods"]', status: 1 },
  { id: 4, name: '只读', rules: '["member.index","box.index"]', status: 1 },
];

for (const g of groups) {
  const exists = db.prepare('SELECT id FROM auth_group WHERE id = ?').get(g.id);
  if (!exists) {
    db.prepare('INSERT INTO auth_group (id, name, rules, status) VALUES (?, ?, ?, ?)').run(g.id, g.name, g.rules, g.status);
    console.log(`Created group: ${g.name}`);
  } else {
    // 更新规则确保一致
    db.prepare('UPDATE auth_group SET rules = ?, status = ? WHERE id = ?').run(g.rules, g.status, g.id);
    console.log(`Updated group: ${g.name}`);
  }
}

// 创建合成会员（ID 1001, 1002）
const insertMember = db.prepare(`
  INSERT INTO member (id, mobile, password, nickname, balance, integral, status, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
`);

const testPassword = '$2b$10$yMN4BSA2skj/cRO0lOuvJel4YxoJz9/uUVS7bfUhUVzALf7jYwiBu'; // R6Test@2026

// 会员1: 13900001001
const m1 = db.prepare('SELECT id FROM member WHERE id = 1001').get();
if (!m1) {
  insertMember.run(1001, '13900001001', testPassword, 'R6TestUser1', 100000, 0, now, now);
  console.log('Created member: 13900001001');
} else {
  db.prepare('UPDATE member SET password = ?, nickname = ?, balance = 100000, status = 1 WHERE id = 1001').run(testPassword, 'R6TestUser1');
  console.log('Updated member: 13900001001');
}

// 会员2: 13900001002
const m2 = db.prepare('SELECT id FROM member WHERE id = 1002').get();
if (!m2) {
  insertMember.run(1002, '13900001002', testPassword, 'R6TestUser2', 50000, 0, now, now);
  console.log('Created member: 13900001002');
} else {
  db.prepare('UPDATE member SET password = ?, nickname = ?, balance = 50000, status = 1 WHERE id = 1002').run(testPassword, 'R6TestUser2');
  console.log('Updated member: 13900001002');
}

// 创建四角色管理员（ID 101-104）
const insertAdmin = db.prepare(`
  INSERT INTO admin (id, username, password, nickname, group_id, status, created_at)
  VALUES (?, ?, ?, ?, ?, 1, ?)
`);

const adminPassword = '$2b$10$yMN4BSA2skj/cRO0lOuvJel4YxoJz9/uUVS7bfUhUVzALf7jYwiBu'; // R6Test@2026

const admins = [
  { id: 101, username: 'sa_r6', nickname: 'SA_R6', group_id: 1 },
  { id: 102, username: 'admin_r6', nickname: 'Admin_R6', group_id: 2 },
  { id: 103, username: 'editor_r6', nickname: 'Editor_R6', group_id: 3 },
  { id: 104, username: 'viewer_r6', nickname: 'Viewer_R6', group_id: 4 },
];

for (const a of admins) {
  const exists = db.prepare('SELECT id FROM admin WHERE id = ?').get(a.id);
  if (!exists) {
    insertAdmin.run(a.id, a.username, adminPassword, a.nickname, a.group_id, now);
    console.log(`Created admin: ${a.username} (group ${a.group_id})`);
  } else {
    db.prepare('UPDATE admin SET group_id = ?, status = 1 WHERE id = ?').run(a.group_id, a.id);
    console.log(`Updated admin: ${a.username} (group ${a.group_id})`);
  }
}

// 验证
const memberCount = db.prepare("SELECT COUNT(*) c FROM member WHERE id IN (1001, 1002)").get().c;
const adminCount = db.prepare("SELECT COUNT(*) c FROM admin WHERE id IN (101, 102, 103, 104)").get().c;
const groupCount = db.prepare("SELECT COUNT(*) c FROM auth_group WHERE id IN (1, 2, 3, 4)").get().c;

console.log(`\nR6 Fixture 初始化完成:`);
console.log(`  合成会员: ${memberCount} (13900001001, 13900001002)`);
console.log(`  后台管理员: ${adminCount} (sa_r6, admin_r6, editor_r6, viewer_r6)`);
console.log(`  角色组: ${groupCount} (超级管理员/管理员/编辑/只读)`);
console.log(`  密码: R6Test@2026 (所有账号)`);

db.close();
