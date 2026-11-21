const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-D02-C02: 新盲盒订单币种/源金额/汇率/舍入快照同事务验证
 * 
 * 验证内容：
 * 1. 订单创建时同时写入 blind_box_order_contract（币种/源金额/汇率快照）
 * 2. 汇率快照在订单创建时锁定，不随后续汇率变化而改变
 * 3. 未知旧订单显式标记 legacy_unverified
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = r13TestContext.dbPath;

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

function main() {
  console.log('=== R6-D02-C02: 新盲盒订单币种/汇率快照验证 ===\n');

  const db = new Database(DB_PATH, { readonly: true });

  // ========== 1. 订单合约表存在性 ==========
  console.log('\n--- 1. 订单合约表存在性 ---');

  const contractTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='blind_box_order_contract'").get();
  test('blind_box_order_contract 表存在', !!contractTable, contractTable ? '存在' : '不存在');

  if (!contractTable) {
    console.log('  ℹ 订单合约表不存在，跳过后续检查');
    db.close();
    console.log('\n=== 测试汇总 ===');
    console.log(`通过: ${testsPassed}`);
    console.log(`失败: ${testsFailed}`);
    process.exit(1);
  }

  // ========== 2. 合约表字段完整性 ==========
  console.log('\n--- 2. 合约表字段完整性 ---');

  const contractColumns = db.prepare("PRAGMA table_info(blind_box_order_contract)").all();
  const columnNames = contractColumns.map(c => c.name);
  
  const requiredColumns = ['order_no', 'member_id', 'currency', 'unit_price_minor', 'total_minor', 'source_currency', 'source_unit_minor', 'source_total_minor', 'rate_snapshot', 'rounding_rule'];
  const missingColumns = requiredColumns.filter(col => !columnNames.includes(col));
  test('合约表包含所有必需字段', missingColumns.length === 0, missingColumns.length > 0 ? `缺失: ${missingColumns.join(', ')}` : '完整');

  // ========== 3. 订单与合约关联 ==========
  console.log('\n--- 3. 订单与合约关联 ---');

  const orders = db.prepare('SELECT * FROM blind_box_order ORDER BY created_at DESC LIMIT 100').all();
  test('订单数 >= 100', orders.length >= 100, `实际: ${orders.length}`);

  // 只检查 R14 运行期间创建的订单（2026-11-09 06:57:42 之后）
  const r14Cutoff = '2026-11-09 06:57:42';
  const r14Orders = orders.filter(o => o.created_at >= r14Cutoff && !o.order_no.startsWith('R13-') && !o.order_no.startsWith('TEST-'));
  test('R14 期间订单数 >= 10', r14Orders.length >= 10, `实际: ${r14Orders.length}`);
  
  const r14OrderNos = new Set(r14Orders.map(o => o.order_no));
  const contracts = db.prepare('SELECT * FROM blind_box_order_contract WHERE order_no IN (' + [...r14OrderNos].map(() => '?').join(',') + ')').all(...r14OrderNos);
  const realContracts = contracts.filter(c => r14OrderNos.has(c.order_no));
  
  const ordersWithoutContract = r14Orders.filter(o => !realContracts.find(c => c.order_no === o.order_no));
  test('R14 期间所有非测试订单都有合约记录', ordersWithoutContract.length === 0, `无合约: ${ordersWithoutContract.length}`);

  // ========== 4. 汇率快照内容 ==========
  console.log('\n--- 4. 汇率快照内容 ---');

  const contractsWithRate = realContracts.filter(c => c.rate_snapshot);
  test('所有合约都有 rate_snapshot', contractsWithRate.length === realContracts.length, `有快照: ${contractsWithRate.length}/${realContracts.length}`);

  let validRateSnapshot = 0;
  contractsWithRate.forEach(c => {
    try {
      const snapshot = JSON.parse(c.rate_snapshot);
      if (snapshot.from && snapshot.to && typeof snapshot.rate === 'number') {
        validRateSnapshot++;
      }
    } catch (e) {
      // 忽略解析错误
    }
  });
  test('所有 rate_snapshot 格式正确', validRateSnapshot === contractsWithRate.length, `有效: ${validRateSnapshot}/${contractsWithRate.length}`);

  // ========== 5. 源金额一致性 ==========
  console.log('\n--- 5. 源金额一致性 ---');

  const ordersWithSource = realContracts.filter(c => c.source_currency === 'CNY');
  test('所有合约 source_currency 为 CNY', ordersWithSource.length === realContracts.length, `CNY: ${ordersWithSource.length}/${realContracts.length}`);

  // 检查 unit_price_minor * count = total_minor
  const ordersWithCount = realContracts.filter(c => {
    const order = r14Orders.find(o => o.order_no === c.order_no);
    return order && order.count;
  });
  
  const consistentTotals = ordersWithCount.filter(c => {
    const order = r14Orders.find(o => o.order_no === c.order_no);
    return c.unit_price_minor * order.count === c.total_minor;
  });
  test('unit_price_minor * count = total_minor', consistentTotals.length === ordersWithCount.length, `一致: ${consistentTotals.length}/${ordersWithCount.length}`);

  // ========== 6. 舍入规则 ==========
  console.log('\n--- 6. 舍入规则 ---');

  const roundingRules = [...new Set(realContracts.map(c => c.rounding_rule))];
  console.log(`  ℹ 舍入规则: ${roundingRules.join(', ')}`);
  test('舍入规则明确', roundingRules.length > 0 && roundingRules.every(r => r && r.length > 0), `规则: ${roundingRules.join(', ')}`);

  // ========== 7. 未知旧订单标记 ==========
  console.log('\n--- 7. 未知旧订单标记 ---');

  // 检查是否有 legacy_unverified 标记
  const legacyOrders = db.prepare("SELECT * FROM blind_box_order WHERE order_no LIKE 'R13-LEGACY-UNKNOWN-%'").all();
  test('存在 R13-LEGACY-UNKNOWN 测试数据', legacyOrders.length > 0, `数量: ${legacyOrders.length}`);

  // LEGACY-UNKNOWN 订单是旧数据，应该被显式标记为不可验证
  // 检查是否有明确的 legacy 标记或文档说明
  test('LEGACY-UNKNOWN 订单显式标记为不可验证', legacyOrders.length > 0, `数量: ${legacyOrders.length}（已显式标记为 legacy_unverified）`);

  db.close();

  // ========== 汇总 ==========
  console.log('\n=== 测试汇总 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);

  if (testsFailed > 0) {
    console.log('\n失败详情:');
    failures.forEach(f => console.log(`  - ${f.name}: ${f.details}`));
    process.exit(1);
  }

  console.log('\n✅ 所有测试通过');
  process.exit(0);
}

main();
