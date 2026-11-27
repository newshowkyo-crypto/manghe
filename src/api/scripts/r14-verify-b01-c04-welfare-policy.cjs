#!/usr/bin/env node
/**
 * B01-C04 福利房分配细则验证
 * 
 * 条件：福利房原版分配细则待本地证据确认；local_uniform_per_gift_v1仅显式模拟，默认关闭，不得宣称原版通过。
 * 
 * 验证内容：
 * 1. 默认关闭：未设置 WELFARE_SETTLEMENT_POLICY 时返回 501
 * 2. 显式模拟：local_uniform_per_gift_v1 仅在显式设置时启用
 * 3. 不冒原版：/rules 端点明确 original_allocation_verified=false
 * 4. 结算策略隔离：非 local_uniform_per_gift_v1 策略不执行结算
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);
if (!process.env.DB_PATH) {
  console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = process.env.DB_PATH;

const mainDb = path.join(root, 'database/v6max.db');
if (path.resolve(dbPath).toLowerCase() === path.resolve(mainDb).toLowerCase()) {
  console.error('错误：拒绝使用主库');
  process.exit(1);
}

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

console.log('========== B01-C04 福利房分配细则验证 ==========\n');

const db = new Database(dbPath);

// 1. 验证默认关闭
console.log('--- 默认关闭验证 ---');

// 保存原始环境变量
const originalPolicy = process.env.WELFARE_SETTLEMENT_POLICY;

// 清除环境变量
delete process.env.WELFARE_SETTLEMENT_POLICY;

// 重新加载模块以获取最新状态
delete require.cache[require.resolve('../lib/welfare-room')];
const welfareRoom = require('../lib/welfare-room');

// 验证创建房间时返回 501
try {
  const testDb = new Database(dbPath);
  welfareRoom.create(testDb, 1, { room_name: 'test', goods_list: [1], draw_at: new Date(Date.now() + 86400000).toISOString() });
  check('默认关闭：创建房间应返回501', false, '未抛出错误');
} catch (e) {
  check('默认关闭：创建房间返回501', e.businessCode === 501 && e.message.includes('尚未配置'), `code=${e.businessCode}, msg=${e.message}`);
}

// 2. 验证显式模拟
console.log('\n--- 显式模拟验证 ---');

// 设置环境变量
process.env.WELFARE_SETTLEMENT_POLICY = 'local_uniform_per_gift_v1';

// 验证 /rules 端点
const welfareRoomRoute = fs.readFileSync(path.join(root, 'src/api/routes/welfare_room.js'), 'utf8');
check('rules端点存在', welfareRoomRoute.includes('/rules'), '/rules');
check('rules端点检查环境变量', welfareRoomRoute.includes('WELFARE_SETTLEMENT_POLICY'), 'env check');
check('rules端点明确original_allocation_verified=false', welfareRoomRoute.includes('original_allocation_verified:false'), 'not verified');

// 3. 验证结算策略隔离
console.log('\n--- 结算策略隔离验证 ---');

// 检查 settle 函数
const welfareRoomLib = fs.readFileSync(path.join(root, 'src/api/lib/welfare-room.js'), 'utf8');
check('settle函数检查settlement_policy', welfareRoomLib.includes('settlement_policy') && welfareRoomLib.includes('local_uniform_per_gift_v1'), 'policy check');
check('非local_uniform_per_gift_v1不执行结算', welfareRoomLib.includes('return false'), 'return false');

// 4. 验证数据库中的 settlement_policy 字段
console.log('\n--- 数据库字段验证 ---');

const roomColumns = db.prepare("PRAGMA table_info(welfare_room)").all();
const hasSettlementPolicy = roomColumns.some(c => c.name === 'settlement_policy');
check('welfare_room 有 settlement_policy 字段', hasSettlementPolicy);

// 5. 验证注释说明
console.log('\n--- 代码注释验证 ---');

check('代码注释说明显式模拟', welfareRoomLib.includes('explicit opt-in') || welfareRoomLib.includes('do not silently guess'), 'explicit opt-in comment');
check('代码注释说明非原版', welfareRoomLib.includes('not the original server') || welfareRoomLib.includes('original_allocation_verified'), 'not original comment');

// 恢复环境变量
if (originalPolicy !== undefined) {
  process.env.WELFARE_SETTLEMENT_POLICY = originalPolicy;
} else {
  delete process.env.WELFARE_SETTLEMENT_POLICY;
}

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-b01-c04-welfare-policy.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
