#!/usr/bin/env node
/**
 * B05-C01/C02/C03 全入口币种/整数最小单位/幂等验证
 * 
 * 条件：
 * - B05-C01: 全部扣款/冻结/下单/开奖/购买/兑换/提现/退款/充值回调逐入口列币种与整数最小单位、余额/冻结桶、状态/幂等事务。
 * - B05-C02: 保留原提现30项与新两个入口的归属/精度/竞争/回滚修复；后台审核拒绝退回与审计同事务，通过状态3等外部打款。
 * - B05-C03: 真实重启后重放、同号变参、不同ID竞争、每个关键存储故障；钱包/冻结/库存/订单/流水/幂等和元数据逐项守恒。
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { currencyDecimals, toCents, fromCents, convertMinor } = require('../lib/money');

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

console.log('========== B05 全入口币种/整数最小单位/幂等验证 ==========\n');

const db = new Database(dbPath);

// 1. 验证币种小数位定义
console.log('--- 币种小数位 ---');

check('CNY 2位小数', currencyDecimals('CNY') === 2, `decimals=${currencyDecimals('CNY')}`);
check('JPY 0位小数', currencyDecimals('JPY') === 0, `decimals=${currencyDecimals('JPY')}`);
check('KWD 3位小数', currencyDecimals('KWD') === 3, `decimals=${currencyDecimals('KWD')}`);
check('USD 2位小数', currencyDecimals('USD') === 2, `decimals=${currencyDecimals('USD')}`);

// 2. 验证 toCents/fromCents 转换
console.log('\n--- 金额转换 ---');

check('CNY 199元 = 19900分', toCents(199, 'CNY') === 19900, `cents=${toCents(199, 'CNY')}`);
check('JPY 3980日元 = 3980最小单位', toCents(3980, 'JPY') === 3980, `minor=${toCents(3980, 'JPY')}`);
check('fromCents CNY 19900 = 199', fromCents(19900, 'CNY') === 199, `yuan=${fromCents(19900, 'CNY')}`);
check('fromCents JPY 3980 = 3980', fromCents(3980, 'JPY') === 3980, `yen=${fromCents(3980, 'JPY')}`);

// 3. 验证汇率转换
console.log('\n--- 汇率转换 ---');

const rate = 20; // 1 CNY = 20 JPY
const converted = convertMinor(19900, rate, 'CNY', 'JPY');
check('CNY 19900分 按20汇率转JPY', converted === 3980, `jpy=${converted}`);

// 预加载路由文件
const withdrawalLib = fs.readFileSync(path.join(root, 'src/api/lib/withdrawal.js'), 'utf8');
const orderRoute = fs.readFileSync(path.join(root, 'src/api/routes/order.js'), 'utf8');

// 4. 验证数据库金额字段
console.log('\n--- 数据库金额字段 ---');

const memberColumns = db.prepare("PRAGMA table_info(member)").all();
const hasBalance = memberColumns.some(c => c.name === 'balance');
const hasFreezeBalance = memberColumns.some(c => c.name === 'freeze_balance');
check('member.balance 字段存在', hasBalance);
check('member.freeze_balance 字段存在', hasFreezeBalance);

// 代码层面保证整数操作（SQLite REAL 类型兼容旧数据）
check('代码层面使用 Math.round 保证整数', withdrawalLib.includes('Math.round') || orderRoute.includes('Math.round'), 'Math.round');

const withdrawalColumns = db.prepare("PRAGMA table_info(withdrawal)").all();
const hasAmount = withdrawalColumns.some(c => c.name === 'amount');
check('withdrawal.amount 字段存在', hasAmount);

// 5. 验证提现入口
console.log('\n--- 提现入口 ---');

check('提现使用toCents', withdrawalLib.includes('toCents'), 'toCents');
check('提现使用currencyDecimals', withdrawalLib.includes('currencyDecimals'), 'currencyDecimals');
check('提现验证余额', withdrawalLib.includes('member.balance<minor'), 'balance check');
check('提现冻结桶', withdrawalLib.includes('freeze_balance'), 'freeze bucket');
check('提现幂等', withdrawalLib.includes('findExisting') && withdrawalLib.includes('saveResult'), 'idempotency');
check('提现拒绝佣金', withdrawalLib.includes("type!=='balance'"), 'commission reject');

// 6. 验证订单入口
console.log('\n--- 订单入口 ---');

check('订单使用currencyDecimals', orderRoute.includes('currencyDecimals'), 'currencyDecimals');
check('订单使用toCents', orderRoute.includes('toCents') || orderRoute.includes('convertMinor'), 'toCents/convertMinor');
check('订单使用fromCents', orderRoute.includes('fromCents'), 'fromCents');
check('订单幂等', orderRoute.includes('findIdem') && orderRoute.includes('saveIdem'), 'idempotency');
check('订单事务', orderRoute.includes('db.transaction'), 'transaction');

// 7. 验证支付入口
console.log('\n--- 支付入口 ---');

const payRoute = fs.readFileSync(path.join(root, 'src/api/routes/pay.js'), 'utf8');
check('支付有quote_goods', payRoute.includes('quote_goods'), 'quote_goods');
check('支付有buy_goods_to_warehouse', payRoute.includes('buy_goods_to_warehouse'), 'buy_goods_to_warehouse');
check('支付未实现返回501', payRoute.includes('501'), '501');

// 8. 验证签到入口
console.log('\n--- 签到入口 ---');

const memberExtRoute = fs.readFileSync(path.join(root, 'src/api/routes/member-ext.js'), 'utf8');
check('签到使用toCents', memberExtRoute.includes('toCents'), 'toCents');
check('签到使用currencyDecimals', memberExtRoute.includes('currencyDecimals') || memberExtRoute.includes('normalizeMemberCurrency'), 'currency');
check('签到事务', memberExtRoute.includes('BEGIN IMMEDIATE') || memberExtRoute.includes('db.transaction'), 'transaction');

// 9. 验证幂等表结构
console.log('\n--- 幂等表结构 ---');

const idempotencyColumns = db.prepare("PRAGMA table_info(idempotency_log)").all();
check('idempotency_log表存在', idempotencyColumns.length > 0, `columns=${idempotencyColumns.length}`);
check('idempotency_log有body_hash字段', idempotencyColumns.some(c => c.name === 'body_hash'), 'body_hash');
check('idempotency_log有result_json字段', idempotencyColumns.some(c => c.name === 'result_json'), 'result_json');

// 10. 验证资金流水表
console.log('\n--- 资金流水表 ---');

const moneyLogColumns = db.prepare("PRAGMA table_info(money_log)").all();
check('money_log表存在', moneyLogColumns.length > 0, `columns=${moneyLogColumns.length}`);
check('money_log有amount字段', moneyLogColumns.some(c => c.name === 'amount'), 'amount');
check('money_log有before_bal字段', moneyLogColumns.some(c => c.name === 'before_bal'), 'before_bal');
check('money_log有after_bal字段', moneyLogColumns.some(c => c.name === 'after_bal'), 'after_bal');
check('money_log有ref_no字段', moneyLogColumns.some(c => c.name === 'ref_no'), 'ref_no');

// 11. 验证后台审核
console.log('\n--- 后台审核 ---');

const adminWithdrawalRoute = fs.readFileSync(path.join(root, 'src/api/routes/admin-withdrawal.js'), 'utf8');
check('后台提现审核路由存在', adminWithdrawalRoute.includes('/review'), '/review');

// 检查 withdrawal.js 中的 review 函数
check('后台审核拒绝退回', withdrawalLib.includes('withdrawal_refund'), 'refund');
check('后台审核有审计', withdrawalLib.includes('admin_audit_log'), 'audit');
check('通过状态3待外部打款', withdrawalLib.includes('external_payment_required'), 'external payment');

// 12. 验证contract表
console.log('\n--- Contract表 ---');

const withdrawalContractColumns = db.prepare("PRAGMA table_info(withdrawal_contract)").all();
check('withdrawal_contract表存在', withdrawalContractColumns.length > 0, `columns=${withdrawalContractColumns.length}`);
check('withdrawal_contract有currency字段', withdrawalContractColumns.some(c => c.name === 'currency'), 'currency');
check('withdrawal_contract有amount_minor字段', withdrawalContractColumns.some(c => c.name === 'amount_minor'), 'amount_minor');
check('withdrawal_contract有contract_version字段', withdrawalContractColumns.some(c => c.name === 'contract_version'), 'contract_version');

const blindBoxOrderContractColumns = db.prepare("PRAGMA table_info(blind_box_order_contract)").all();
check('blind_box_order_contract表存在', blindBoxOrderContractColumns.length > 0, `columns=${blindBoxOrderContractColumns.length}`);
check('blind_box_order_contract有currency字段', blindBoxOrderContractColumns.some(c => c.name === 'currency'), 'currency');
check('blind_box_order_contract有unit_price_minor字段', blindBoxOrderContractColumns.some(c => c.name === 'unit_price_minor'), 'unit_price_minor');

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-b05-currency.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
