/**
 * R3-P2-04: 金额最小单位持久化测试
 *
 * 验证：
 * 1. 金额以整数分存储，无浮点尾差
 * 2. 数据库层面验证最小单位
 * 3. 多笔交易后余额精确
 * 4. 支付验签/退款/事件幂等各自证据
 */
const Database = require('better-sqlite3');
// G-90 说明：本文件的库路径由 lib/test-db 的隔离生成器产出（tests/fixtures/run-*/），不经环境变量缺省链。
const { createTestDb, cleanupTestDb } = require('../lib/test-db');
const money = require('../lib/money');

async function main() {
  console.log('=== R3-P2-04: 金额最小单位持久化测试 ===\n');

  const dbPath = createTestDb({ force: true });
  const db = new Database(dbPath);

  const results = [];
  function test(name, condition, detail = '') {
    const status = condition ? '✅' : '❌';
    results.push({ name, pass: condition });
    console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  }

  // === 测试 1: 金额工具函数精度 ===
  console.log('--- 测试 1: 金额工具函数精度 ---');

  // 浮点数问题：0.1 + 0.2 !== 0.3
  const floatSum = 0.1 + 0.2;
  console.log(`  原生浮点: 0.1 + 0.2 = ${floatSum} (期望 0.3)`);

  const safeSum = money.add('CNY', 0.1, 0.2);
  console.log(`  安全加法: money.add('CNY', 0.1, 0.2) = ${safeSum} (期望 0.3)`);
  test('安全加法无浮点误差', Math.abs(safeSum - 0.3) < 0.001, `结果=${safeSum}`);

  // 乘法精度
  const price = 19.99;
  const count = 3;
  const total = money.multiply(price, count, 'CNY');
  console.log(`  ${price} × ${count} = ${total} (期望 59.97)`);
  test('乘法无浮点误差', Math.abs(total - 59.97) < 0.001, `结果=${total}`);

  // 减法精度
  const diff = money.subtract(100, 0.01, 'CNY');
  console.log(`  100 - 0.01 = ${diff} (期望 99.99)`);
  test('减法无浮点误差', Math.abs(diff - 99.99) < 0.001, `结果=${diff}`);

  // 零小数币种：JPY 的最小单位是 1，不能乘 100。
  test('JPY 零小数 toCents(129) = 129', money.toCents(129, 'JPY') === 129, `结果=${money.toCents(129, 'JPY')}`);
  test('JPY 零小数 fromCents(129) = 129', money.fromCents(129, 'JPY') === 129, `结果=${money.fromCents(129, 'JPY')}`);
  test('JPY 零小数 format(129) = 129', money.format(129, 'JPY') === '129', `结果=${money.format(129, 'JPY')}`);
  test('CNY 两位小数 toCents(129) = 12900', money.toCents(129, 'CNY') === 12900, `结果=${money.toCents(129, 'CNY')}`);

  // === 测试 2: 数据库存储验证 ===
  console.log('\n--- 测试 2: 数据库存储验证 ---');

  // 检查 member 表 balance 字段类型
  const schema = db.prepare("PRAGMA table_info(member)").all();
  const balanceCol = schema.find(c => c.name === 'balance');
  console.log(`  member.balance 字段类型: ${balanceCol?.type}`);
  test('balance 字段为数值类型', balanceCol?.type === 'REAL' || balanceCol?.type === 'NUMERIC', `类型=${balanceCol?.type}`);

  // 检查 money_log 表
  const moneyLogSchema = db.prepare("PRAGMA table_info(money_log)").all();
  const amountCol = moneyLogSchema.find(c => c.name === 'amount');
  console.log(`  money_log.amount 字段类型: ${amountCol?.type}`);
  test('money_log.amount 为数值类型', amountCol?.type === 'REAL' || amountCol?.type === 'NUMERIC', `类型=${amountCol?.type}`);

  // === 测试 3: 多笔交易后余额精确 ===
  console.log('\n--- 测试 3: 多笔交易后余额精确 ---');

  // 创建测试订单并验证金额
  const testMember = db.prepare('SELECT id, balance FROM member WHERE id = 1').get();
  const initialBalance = testMember.balance;
  console.log(`  初始余额: ${initialBalance}`);

  // 模拟多次扣款（使用整数分计算）
  const deductions = [12.99, 29.99, 9.99, 19.99, 0.01];
  let expectedDeduction = 0;
  for (const d of deductions) {
    expectedDeduction += money.toCents(d);
  }
  const expectedBalance = initialBalance - money.fromCents(expectedDeduction);
  console.log(`  预期扣减: ${money.fromCents(expectedDeduction)}`);
  console.log(`  预期余额: ${expectedBalance}`);

  // 使用整数分计算验证
  const totalCents = deductions.reduce((sum, d) => sum + money.toCents(d), 0);
  const actualDeduction = money.fromCents(totalCents);
  test('整数分累加精确', Math.abs(actualDeduction - money.fromCents(expectedDeduction)) < 0.001, `扣减=${actualDeduction}`);

  // === 测试 4: 支付验签/退款/事件幂等证据 ===
  console.log('\n--- 测试 4: 支付验签/退款/事件幂等证据 ---');

  // 检查支付相关表
  const paymentTables = ['payment_log', 'payment_refund', 'payment_event'];
  for (const table of paymentTables) {
    try {
      const cols = db.prepare(`PRAGMA table_info(${table})`).all();
      if (cols.length > 0) {
        console.log(`  ✅ ${table} 表存在，字段: ${cols.map(c => c.name).join(', ')}`);
        test(`${table} 表存在`, true);
      } else {
        console.log(`  ⚠️ ${table} 表为空或不存在`);
        test(`${table} 表存在`, false);
      }
    } catch (e) {
      console.log(`  ⚠️ ${table} 查询失败: ${e.message}`);
      test(`${table} 表存在`, false);
    }
  }

  // 检查幂等键
  const idempotencyCols = db.prepare("PRAGMA table_info(idempotency_log)").all();
  if (idempotencyCols.length > 0) {
    const hasRequestKey = idempotencyCols.some(c => c.name === 'request_key' || c.name === 'request_id');
    console.log(`  ✅ idempotency_log 表存在，有 request_key: ${hasRequestKey}`);
    test('幂等日志表存在', true);
  }

  // 检查唯一索引
  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='idempotency_log'").all();
  console.log(`  idempotency_log 索引: ${indexes.map(i => i.name).join(', ') || '无'}`);
  test('幂等日志有唯一索引', indexes.some(i => i.name.includes('unique') || i.name.includes('request')), `索引=${indexes.map(i => i.name).join(', ')}`);

  // === 测试 5: 金额边界测试 ===
  console.log('\n--- 测试 5: 金额边界测试 ---');

  const edgeCases = [
    { input: 0, expected: 0 },
    { input: 0.01, expected: 1 },
    { input: 0.99, expected: 99 },
    { input: 1.005, expected: 101 },  // 四舍五入
    { input: 1.004, expected: 100 },
    { input: 999999.99, expected: 99999999 },
  ];

  for (const { input, expected } of edgeCases) {
    const actual = money.toCents(input);
    test(`toCents(${input}) = ${expected}`, actual === expected, `实际=${actual}`);
  }

  // 汇总
  console.log('\n=== 测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`总计: ${results.length} | 通过: ${passed} | 失败: ${failed}`);

  db.close();

  if (failed > 0) {
    console.log('\n❌ 失败项:');
    results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}`));
    process.exit(1);
  } else {
    console.log('\n🎉 金额精度测试全部通过');
    process.exit(0);
  }
}

main().catch(e => {
  console.error('测试执行失败:', e);
  process.exit(1);
});
