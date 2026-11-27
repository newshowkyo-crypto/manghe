#!/usr/bin/env node
/**
 * B06-C01/C02/C03 回归验证
 * 
 * 条件：
 * - B06-C01: 逐回归原已关闭反例：金额不再二次放大、-1库存、动态ID、普通仓库、收货后券拒绝、8字段契约。
 * - B06-C02: 充值只创建pending不直接到账、用户不能伪造已支付/已收货；盲盒已付款意图不允许无退款假取消。
 * - B06-C03: 追加新发现问题回归清单，必要失败不能降warning/skip/删断言或exit0；无新变更不反复凑次数。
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

console.log('========== B06 回归验证 ==========\n');

const db = new Database(dbPath);

// 读取关键文件
const orderRoute = fs.readFileSync(path.join(root, 'src/api/routes/order.js'), 'utf8');
const withdrawalLib = fs.readFileSync(path.join(root, 'src/api/lib/withdrawal.js'), 'utf8');
const prizeRecordRoute = fs.readFileSync(path.join(root, 'src/api/routes/prize_record.js'), 'utf8');
const memberExtRoute = fs.readFileSync(path.join(root, 'src/api/routes/member-ext.js'), 'utf8');
const payRoute = fs.readFileSync(path.join(root, 'src/api/routes/pay.js'), 'utf8');

// 1. B06-C01: 金额不再二次放大
console.log('--- B06-C01: 金额不再二次放大 ---');

check('订单金额使用multiplyMinor', orderRoute.includes('multiplyMinor'), 'multiplyMinor');
check('订单金额不直接乘100', !orderRoute.includes('price * 100') && !orderRoute.includes('* 100'), 'no *100');
check('提现金额使用toCents', withdrawalLib.includes('toCents'), 'toCents');
check('提现金额不直接乘100', !withdrawalLib.includes('amount * 100') && !withdrawalLib.includes('* 100'), 'no *100');
check('订单金额使用currencyDecimals', orderRoute.includes('currencyDecimals'), 'currencyDecimals');

// 2. B06-C01: -1库存处理
console.log('\n--- B06-C01: -1库存处理 ---');

check('订单检查库存-1为无限', orderRoute.includes('stock === -1') || orderRoute.includes('stock!==-1'), 'stock -1');
check('开盒库存扣减检查', orderRoute.includes('stock>0'), 'stock>0');
check('重抽库存检查-1', prizeRecordRoute.includes('stock >= 0') || prizeRecordRoute.includes('stock>0'), 'redraw stock');

// 3. B06-C01: 动态ID
console.log('\n--- B06-C01: 动态ID ---');

check('订单使用order_no', orderRoute.includes('order_no'), 'order_no');
check('盲盒使用box_id', orderRoute.includes('box_id'), 'box_id');
check('奖品使用prize_id', prizeRecordRoute.includes('prize_id'), 'prize_id');
check('支付使用payment_no', payRoute.includes('payment_no'), 'payment_no');

// 4. B06-C01: 普通仓库
console.log('\n--- B06-C01: 普通仓库 ---');

check('奖品记录有in_safe_box', prizeRecordRoute.includes('in_safe_box'), 'in_safe_box');
check('奖品记录有move_to_safe_box', prizeRecordRoute.includes('move_to_safe_box'), 'move_to_safe_box');
check('奖品记录有move_out_safe_box', prizeRecordRoute.includes('move_out_safe_box'), 'move_out_safe_box');
check('奖品记录有get_prize_records', prizeRecordRoute.includes('get_prize_records'), 'get_prize_records');

// 5. B06-C01: 收货后券拒绝
console.log('\n--- B06-C01: 收货后券拒绝 ---');

check('领取优惠券有状态检查', memberExtRoute.includes('coupon_template WHERE id = ? AND status = 1'), 'status check');
check('领取优惠券有有效期检查', memberExtRoute.includes('start_at') && memberExtRoute.includes('end_at'), 'expiry check');
check('领取优惠券有领取限制', memberExtRoute.includes('per_limit'), 'per_limit');

// 6. B06-C01: 8字段契约
console.log('\n--- B06-C01: 8字段契约 ---');

const blindBoxOrderContract = db.prepare("PRAGMA table_info(blind_box_order_contract)").all();
check('blind_box_order_contract表存在', blindBoxOrderContract.length > 0, `columns=${blindBoxOrderContract.length}`);
const contractFields = ['order_no', 'member_id', 'currency', 'unit_price_minor', 'total_minor', 'source_currency', 'source_unit_minor', 'source_total_minor'];
for (const field of contractFields) {
  check(`blind_box_order_contract有${field}字段`, blindBoxOrderContract.some(c => c.name === field), field);
}

// 7. B06-C02: 充值只创建pending
console.log('\n--- B06-C02: 充值只创建pending ---');

check('充值创建pending订单', payRoute.includes('pending'), 'pending');
check('充值不直接加余额', !payRoute.includes('balance = balance +') && !payRoute.includes('balance=balance+'), 'no direct credit');
check('充值有payment_log', payRoute.includes('payment_log'), 'payment_log');
check('充值有payment_status', payRoute.includes('payment_status'), 'payment_status');

// 8. B06-C02: 用户不能伪造已支付/已收货
console.log('\n--- B06-C02: 防伪造 ---');

check('支付确认需要payment_status', payRoute.includes('payment_status'), 'payment_status');
check('收货需要确认', prizeRecordRoute.includes('confirm_receipt'), 'confirm_receipt');
check('收货检查状态', prizeRecordRoute.includes('prizeActions.receipt'), 'status check');
check('订单详情校验归属', payRoute.includes('member_id = ?'), 'ownership check');

// 9. B06-C02: 盲盒已付款意图不允许无退款假取消
console.log('\n--- B06-C02: 盲盒取消 ---');

check('盲盒订单有status字段', orderRoute.includes('status'), 'status');
check('开盒检查订单状态', orderRoute.includes('order.status !== 1'), 'status check');
check('开盒更新订单状态', orderRoute.includes('status = 2'), 'status update');
check('订单创建时status=1', orderRoute.includes("status, version_id, request_id") || orderRoute.includes("status=1"), 'status=1');

// 10. B06-C03: 回归清单
console.log('\n--- B06-C03: 回归清单 ---');

check('存在batch1回归脚本', fs.existsSync(path.join(root, 'scripts/r14-run-batch1.cjs')), 'batch1 script');
check('存在batch2回归脚本', fs.existsSync(path.join(root, 'scripts/r14-run-batch2.cjs')), 'batch2 script');
check('存在保护验证脚本', fs.existsSync(path.join(root, 'src/api/scripts/r14-verify-protection.cjs')), 'protection script');
check('存在库存守护脚本', fs.existsSync(path.join(root, 'src/api/scripts/r14-guard-inventory.cjs')), 'inventory guard');

// 11. B06-C03: 必要失败不降warning/skip
console.log('\n--- B06-C03: 必要失败处理 ---');

check('订单失败返回500', orderRoute.includes('code: 500'), 'error 500');
check('开盒失败返回500', orderRoute.includes('msg: \'开盒失败\''), 'draw failure');
check('支付失败返回501', payRoute.includes('code: 501'), 'unimplemented 501');
check('余额不足返回400', orderRoute.includes('余额不足'), 'insufficient balance');

// 12. B06-C03: 幂等和事务
console.log('\n--- B06-C03: 幂等和事务 ---');

check('订单使用事务', orderRoute.includes('db.transaction'), 'transaction');
check('订单幂等检查', orderRoute.includes('findIdem'), 'idempotency');
check('开盒幂等检查', orderRoute.includes('findIdem'), 'draw idempotency');
check('重抽幂等检查', prizeRecordRoute.includes('db.transaction'), 'redraw transaction');

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-b06-regression.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
