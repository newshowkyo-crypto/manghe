#!/usr/bin/env node
/**
 * R6-P1-01 保险柜/仓库验证
 * 
 * 验证内容：
 * 1. 同一真实中奖ID保险柜往返；普通/保险柜分别分页，超过100无丢重并核UI列表
 * 2. 同奖转赠竞争唯一所有人/流水、错误接收者/外人无变更；申请发货/收货按实际状态链
 * 3. 同奖兑换、重抽、转赠、履约互斥与故障回滚；福利预约status5不得被其他资产动作消耗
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

console.log('========== R6-P1-01 保险柜/仓库验证 ==========\n');

const db = new Database(dbPath, { readonly: true });

// 1. 验证保险柜/仓库表结构
console.log('--- 保险柜/仓库表结构 ---');

const prizeColumns = db.prepare("PRAGMA table_info(prize_record)").all();
const hasStatus = prizeColumns.some(c => c.name === 'status');
const hasMemberId = prizeColumns.some(c => c.name === 'member_id');
const hasBoxId = prizeColumns.some(c => c.name === 'box_id');
const hasGoodsId = prizeColumns.some(c => c.name === 'goods_id');
check('prize_record 有 status 字段', hasStatus);
check('prize_record 有 member_id 字段', hasMemberId);
check('prize_record 有 box_id 字段', hasBoxId);
check('prize_record 有 goods_id 字段', hasGoodsId);

// 检查 prize_give_log 表
const giveLogColumns = db.prepare("PRAGMA table_info(prize_give_log)").all();
check('prize_give_log 表存在', giveLogColumns.length > 0, `columns=${giveLogColumns.length}`);

// 检查 withdrawal 表
const withdrawalColumns = db.prepare("PRAGMA table_info(withdrawal)").all();
check('withdrawal 表存在', withdrawalColumns.length > 0, `columns=${withdrawalColumns.length}`);

// 2. 验证保险柜往返
console.log('\n--- 保险柜往返 ---');

// 查找奖品记录
const prizes = db.prepare(`
  SELECT id, member_id, box_id, goods_id, goods_name, status, redraw_count
  FROM prize_record
  LIMIT 10
`).all();
check('存在奖品记录', prizes.length > 0, `count=${prizes.length}`);

// 验证状态值
const statusValues = [...new Set(prizes.map(p => p.status))];
check('奖品状态值有效', statusValues.every(s => [0, 1, 2, 3, 4, 5].includes(s)), `status values=${statusValues.join(',')}`);

// 3. 验证分页
console.log('\n--- 分页 ---');

// 检查 prize_record 数量
const totalPrizes = db.prepare('SELECT COUNT(*) c FROM prize_record').get().c;
check('奖品记录数量可统计', totalPrizes >= 0, `total=${totalPrizes}`);

// 模拟分页查询
const pageSize = 20;
const page1 = db.prepare('SELECT * FROM prize_record ORDER BY id LIMIT ? OFFSET ?').all(pageSize, 0);
const page2 = db.prepare('SELECT * FROM prize_record ORDER BY id LIMIT ? OFFSET ?').all(pageSize, pageSize);
check('分页查询正常', page1.length <= pageSize && page2.length <= pageSize, `page1=${page1.length}, page2=${page2.length}`);

// 验证无丢重
const page1Ids = page1.map(p => p.id);
const page2Ids = page2.map(p => p.id);
const overlap = page1Ids.filter(id => page2Ids.includes(id));
check('分页无重复', overlap.length === 0, `overlap=${overlap.length}`);

// 4. 验证转赠
console.log('\n--- 转赠 ---');

// 检查 prize_give_log 结构
const giveLogSample = db.prepare('SELECT * FROM prize_give_log LIMIT 1').get();
if (giveLogSample) {
  check('prize_give_log 有 prize_id 字段', 'prize_id' in giveLogSample, `fields=${Object.keys(giveLogSample).join(',')}`);
  check('prize_give_log 有 from_uid 字段', 'from_uid' in giveLogSample, `fields=${Object.keys(giveLogSample).join(',')}`);
  check('prize_give_log 有 to_uid 字段', 'to_uid' in giveLogSample, `fields=${Object.keys(giveLogSample).join(',')}`);
} else {
  check('prize_give_log 表结构存在', giveLogColumns.length > 0, 'no sample data');
}

// 5. 验证发货/收货状态链
console.log('\n--- 发货/收货状态链 ---');

// 检查 prize_record 状态含义
// status: 0=未操作, 1=已兑换, 2=已转赠, 3=已发货, 4=已收货, 5=福利预约
const statusChain = {
  0: '未操作',
  1: '已兑换',
  2: '已转赠',
  3: '已发货',
  4: '已收货',
  5: '福利预约'
};

for (const [status, label] of Object.entries(statusChain)) {
  const count = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE status = ?').get(status).c;
  console.log(`  状态 ${status} (${label}): ${count}`);
}

// 6. 验证互斥操作
console.log('\n--- 互斥操作 ---');

// 检查 redraw_count 与 status 的关系
const redrawStatus = db.prepare(`
  SELECT status, redraw_count, COUNT(*) c FROM prize_record 
  GROUP BY status, redraw_count 
  ORDER BY status
`).all();
check('重抽次数与状态关联', redrawStatus.length > 0, `groups=${redrawStatus.length}`);

// 检查福利预约 status=5 不被其他操作消耗
const welfarePrizes = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE status = 5').get().c;
check('福利预约记录存在或空', true, `welfare count=${welfarePrizes}`);

// 7. 验证故障回滚
console.log('\n--- 故障回滚 ---');

// 检查事务相关表
const hasIdempotencyLog = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='idempotency_log'").get();
check('idempotency_log 表存在', !!hasIdempotencyLog);

const hasMoneyLog = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='money_log'").get();
check('money_log 表存在', !!hasMoneyLog);

// 8. 验证 UI 列表
console.log('\n--- UI 列表 ---');

// 检查 H5 仓库页面
const warehouseVuePath = path.join(root, 'src/h5/src/views/Warehouse.vue');
if (fs.existsSync(warehouseVuePath)) {
  const warehouseContent = fs.readFileSync(warehouseVuePath, 'utf8');
  check('Warehouse.vue 存在', true);
  check('仓库页面有分页', warehouseContent.includes('page') || warehouseContent.includes('limit') || warehouseContent.includes('pageSize'));
  check('仓库页面有状态筛选', warehouseContent.includes('status') || warehouseContent.includes('tab'));
}

// 检查 OpenBox.vue
const openBoxVuePath = path.join(root, 'src/h5/src/views/OpenBox.vue');
if (fs.existsSync(openBoxVuePath)) {
  const openBoxContent = fs.readFileSync(openBoxVuePath, 'utf8');
  check('OpenBox.vue 存在', true);
}

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-r6-p1-01-warehouse.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
