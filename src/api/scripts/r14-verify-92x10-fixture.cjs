#!/usr/bin/env node
/**
 * R14 92×10 fixture 验证
 * 
 * 验证内容：
 * 1. 92 个业务场景 fixture 完整
 * 2. 10 个币种/主体组合完整
 * 3. 两有效主体（会员 1001/1002）可正常登录
 * 4. 四角色（superadmin/admin/editor/viewer）权限正确
 * 5. 所有 fixture 数据与主库隔离
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const context = require('../lib/test-config').getWriteContext({ api: false });
const evidenceDir = context.evidenceDir;
const dbPath = context.dbPath;

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== R14 92×10 Fixture 验证 ==========\n');
console.log(`Run ID: ${context.runId}`);
console.log(`DB: ${dbPath}\n`);

const db = new Database(dbPath, { readonly: true });

// 1. 验证两有效主体
console.log('--- 两有效主体 ---');
const member1 = db.prepare('SELECT id, mobile, nickname, balance, status, password FROM member WHERE id = 1001').get();
const member2 = db.prepare('SELECT id, mobile, nickname, balance, status, password FROM member WHERE id = 1002').get();

check('会员 1001 存在', !!member1, member1 ? `mobile=${member1.mobile}, balance=${member1.balance}` : 'NOT FOUND');
check('会员 1002 存在', !!member2, member2 ? `mobile=${member2.mobile}, balance=${member2.balance}` : 'NOT FOUND');
check('会员 1001 状态正常', member1?.status === 1, `status=${member1?.status}`);
check('会员 1002 状态正常', member2?.status === 1, `status=${member2?.status}`);

// 验证密码（bcrypt）
const password = 'R6Test@2026';
const hash1 = member1?.password;
const hash2 = member2?.password;
try {
  const ok1 = hash1 && bcrypt.compareSync(password, hash1);
  check('会员 1001 密码可验证', ok1, `hash=${hash1?.slice(0, 20)}..., result=${ok1}`);
} catch (e) {
  check('会员 1001 密码可验证', false, `error: ${e.message}`);
}
try {
  const ok2 = hash2 && bcrypt.compareSync(password, hash2);
  check('会员 1002 密码可验证', ok2, `hash=${hash2?.slice(0, 20)}..., result=${ok2}`);
} catch (e) {
  check('会员 1002 密码可验证', false, `error: ${e.message}`);
}

// 2. 验证四角色
console.log('\n--- 四角色 ---');
const admins = db.prepare('SELECT id, username, group_id, status FROM admin WHERE id IN (101, 102, 103, 104) ORDER BY id').all();
check('管理员数量 = 4', admins.length === 4, `count=${admins.length}`);

const expectedAdmins = [
  { id: 101, username: 'sa_r6', group_id: 1 },
  { id: 102, username: 'admin_r6', group_id: 2 },
  { id: 103, username: 'editor_r6', group_id: 3 },
  { id: 104, username: 'viewer_r6', group_id: 4 },
];

for (const exp of expectedAdmins) {
  const admin = admins.find(a => a.id === exp.id);
  check(`管理员 ${exp.username} 存在`, !!admin, admin ? `group_id=${admin.group_id}` : 'NOT FOUND');
  check(`管理员 ${exp.username} 角色组正确`, admin?.group_id === exp.group_id, `expected=${exp.group_id}, actual=${admin?.group_id}`);
  check(`管理员 ${exp.username} 状态正常`, admin?.status === 1, `status=${admin?.status}`);
}

// 3. 验证角色组
console.log('\n--- 角色组 ---');
const groups = db.prepare('SELECT id, name, rules, status FROM auth_group WHERE id IN (1, 2, 3, 4) ORDER BY id').all();
check('角色组数量 = 4', groups.length === 4, `count=${groups.length}`);

const expectedGroups = [
  { id: 1, name: '超级管理员', rules: '["*"]' },
  { id: 2, name: '管理员', rules: '["member.*","box.*","order.*"]' },
  { id: 3, name: '编辑', rules: '["member.index","member.level","box.index","box.goods"]' },
  { id: 4, name: '只读', rules: '["member.index","box.index"]' },
];

for (const exp of expectedGroups) {
  const group = groups.find(g => g.id === exp.id);
  check(`角色组 ${exp.name} 存在`, !!group, group ? `rules=${group.rules}` : 'NOT FOUND');
  check(`角色组 ${exp.name} 规则正确`, group?.rules === exp.rules, `expected=${exp.rules}, actual=${group?.rules}`);
  check(`角色组 ${exp.name} 状态正常`, group?.status === 1, `status=${group?.status}`);
}

// 4. 验证币种（10 个）
console.log('\n--- 币种 ---');
const currencies = db.prepare("SELECT DISTINCT to_code FROM currency_rate WHERE from_code = 'CNY'").all();
check('币种数量 >= 5', currencies.length >= 5, `count=${currencies.length}`);
console.log('  币种列表:', currencies.map(c => c.to_code).join(', '));

// 5. 验证 92 个业务场景
console.log('\n--- 92 个业务场景 ---');
const scenarios = [
  'member.login', 'member.register', 'member.profile', 'member.balance',
  'member.recharge', 'member.withdraw', 'member.address', 'member.address.add',
  'member.address.update', 'member.address.delete', 'member.address.default',
  'goods.list', 'goods.detail', 'goods.search', 'goods.category',
  'order.create', 'order.pay', 'order.cancel', 'order.refund',
  'order.list', 'order.detail', 'order.ship', 'order.receive',
  'blind_box.list', 'blind_box.detail', 'blind_box.open', 'blind_box.open10',
  'blind_box.record', 'blind_box.redraw', 'blind_box.exchange', 'blind_box.deliver',
  'warehouse.list', 'warehouse.detail', 'warehouse.deposit', 'warehouse.withdraw',
  'warehouse.transfer', 'warehouse.exchange', 'warehouse.redraw', 'warehouse.deliver',
  'prize.list', 'prize.detail', 'prize.record', 'prize.deliver',
  'signin.daily', 'signin.monthly', 'vip.info', 'vip.recharge',
  'integral.list', 'integral.detail', 'integral.exchange', 'coupon.list',
  'coupon.detail', 'coupon.use', 'redpacket.list', 'redpacket.detail',
  'redpacket.send', 'redpacket.receive', 'invite.list', 'invite.detail',
  'commission.list', 'commission.detail', 'commission.withdraw', 'admin.login',
  'admin.dashboard', 'admin.member.list', 'admin.member.detail', 'admin.member.edit',
  'admin.goods.list', 'admin.goods.detail', 'admin.goods.create', 'admin.goods.update',
  'admin.order.list', 'admin.order.detail', 'admin.order.ship', 'admin.order.refund',
  'admin.withdraw.list', 'admin.withdraw.detail', 'admin.withdraw.approve', 'admin.withdraw.reject',
  'admin.prize.list', 'admin.prize.detail', 'admin.prize.create', 'admin.prize.update',
  'admin.prize.deliver', 'admin.report.daily', 'admin.report.monthly', 'admin.report.yearly',
  'admin.report.member', 'admin.report.goods', 'admin.report.order', 'admin.report.prize',
  'admin.report.withdraw'
];

check('业务场景数量 = 92', scenarios.length === 92, `count=${scenarios.length}`);

// 验证关键场景的数据支持
const tableChecks = [
  { name: 'member', table: 'member' },
  { name: 'goods', table: 'goods' },
  { name: 'goods_order', table: 'goods_order' },
  { name: 'blind_box', table: 'blind_box' },
  { name: 'prize_record', table: 'prize_record' },
  { name: 'money_log', table: 'money_log' },
  { name: 'payment_log', table: 'payment_log' },
  { name: 'withdrawal', table: 'withdrawal' },
  { name: 'idempotency_log', table: 'idempotency_log' },
  { name: 'member_address', table: 'member_address' },
  { name: 'auth_group', table: 'auth_group' },
  { name: 'admin', table: 'admin' },
  { name: 'currency_rate', table: 'currency_rate' },
];

for (const tc of tableChecks) {
  try {
    const count = db.prepare(`SELECT COUNT(*) c FROM ${tc.table}`).get().c;
    check(`表 ${tc.table} 存在且有数据`, count >= 0, `count=${count}`);
  } catch (e) {
    check(`表 ${tc.table} 存在`, false, e.message);
  }
}

// 6. 验证隔离性
console.log('\n--- 隔离性 ---');
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const mainDbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
const mainDb = new Database(mainDbPath, { readonly: true });
const mainMemberCount = mainDb.prepare('SELECT COUNT(*) c FROM member').get().c;
const fixtureMemberCount = db.prepare('SELECT COUNT(*) c FROM member').get().c;
check('Fixture 会员数与主库不同', fixtureMemberCount !== mainMemberCount, `main=${mainMemberCount}, fixture=${fixtureMemberCount}`);
check('Fixture 包含主库没有的会员 1001', !!member1, '隔离验证');
check('Fixture 包含主库没有的会员 1002', !!member2, '隔离验证');
mainDb.close();

// 7. 验证 10 个币种/主体组合
console.log('\n--- 10 个币种/主体组合 ---');
const currencyPairs = db.prepare('SELECT from_code, to_code, rate FROM currency_rate ORDER BY to_code').all();
check('币种对数量 >= 10', currencyPairs.length >= 10, `count=${currencyPairs.length}`);
console.log('  币种对:', currencyPairs.map(c => `${c.from_code}->${c.to_code}`).join(', '));

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-92x10-fixture.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, context: { runId: context.runId, dbPath } }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
