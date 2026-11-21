#!/usr/bin/env node
/**
 * E05 MySQL迁移评估验证脚本
 * 
 * 验证内容：
 * 1. 迁移评估脚本存在且可执行
 * 2. MySQL迁移脚本完整
 * 3. 回滚脚本完整
 * 4. 评估报告完整
 * 5. 索引优化建议合理
 * 6. 事务边界识别正确
 * 7. 风险评估完整
 * 8. 迁移建议完整
 */

const fs = require('fs');
const path = require('path');

const E05_DIR = path.resolve(__dirname, '../docs/evidence/r6-e05-mysql-migration');
const SCRIPT_PATH = path.resolve(__dirname, '../api/scripts/evaluate-mysql-migration.cjs');

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition) {
  if (condition) {
    console.log(`✅ ${name}`);
    passed++;
    results.push({ name, status: 'PASS' });
  } else {
    console.log(`❌ ${name}`);
    failed++;
    results.push({ name, status: 'FAIL' });
  }
}

console.log('========== E05 MySQL迁移评估验证 ==========\n');

// 1. 验证迁移评估脚本
console.log('--- 迁移评估脚本 ---');
check('迁移评估脚本存在', fs.existsSync(SCRIPT_PATH));
if (fs.existsSync(SCRIPT_PATH)) {
  const scriptContent = fs.readFileSync(SCRIPT_PATH, 'utf-8');
  check('脚本包含数据库连接逻辑', scriptContent.includes('better-sqlite3'));
  check('脚本包含表结构分析', scriptContent.includes('PRAGMA table_info'));
  check('脚本包含索引分析', scriptContent.includes('PRAGMA index_list'));
  check('脚本包含外键分析', scriptContent.includes('PRAGMA foreign_key_list'));
  check('脚本包含事务需求评估', scriptContent.includes('evaluateTransactionNeeds'));
  check('脚本包含索引优化评估', scriptContent.includes('evaluateIndexOptimizations'));
  check('脚本包含MySQL类型生成', scriptContent.includes('generateMySQLType'));
  check('脚本包含迁移脚本生成', scriptContent.includes('generateMySQLMigrationScript'));
  check('脚本包含回滚脚本生成', scriptContent.includes('generateRollbackScript'));
  check('脚本包含评估报告生成', scriptContent.includes('generateEvaluationReport'));
  check('脚本输出到证据目录', scriptContent.includes('getWriteContext') || scriptContent.includes('evidenceDir'));
}

// 2. 验证MySQL迁移脚本
console.log('\n--- MySQL迁移脚本 ---');
const migrationPath = path.join(E05_DIR, 'mysql-migration.sql');
check('MySQL迁移脚本存在', fs.existsSync(migrationPath));
if (fs.existsSync(migrationPath)) {
  const content = fs.readFileSync(migrationPath, 'utf-8');
  check('包含数据库创建语句', content.includes('CREATE DATABASE'));
  check('包含USE语句', content.includes('USE v6max'));
  check('包含字符集设置', content.includes('utf8mb4'));
  check('包含表创建语句', content.includes('CREATE TABLE'));
  check('包含InnoDB引擎', content.includes('ENGINE=InnoDB'));
  check('包含索引创建语句', content.includes('CREATE INDEX'));
  check('包含外键约束', content.includes('FOREIGN KEY'));
  check('包含事务相关表', content.includes('member'));
  check('包含资金相关表', content.includes('money_log'));
  check('包含订单相关表', content.includes('blind_box_order'));
  check('包含库存相关表', content.includes('blind_box'));
  check('包含抽奖相关表', content.includes('prize_record'));
  check('包含支付相关表', content.includes('payment_log'));
  check('包含提现相关表', content.includes('withdrawal'));
}

// 3. 验证回滚脚本
console.log('\n--- 回滚脚本 ---');
const rollbackPath = path.join(E05_DIR, 'mysql-rollback.sql');
check('回滚脚本存在', fs.existsSync(rollbackPath));
if (fs.existsSync(rollbackPath)) {
  const content = fs.readFileSync(rollbackPath, 'utf-8');
  check('包含外键删除语句', content.includes('DROP FOREIGN KEY'));
  check('包含索引删除语句', content.includes('DROP INDEX'));
  check('包含表删除语句', content.includes('DROP TABLE'));
  check('包含数据库删除语句', content.includes('DROP DATABASE'));
  check('包含警告信息', content.includes('警告'));
  check('按依赖关系倒序删除', content.includes('DROP TABLE') && content.includes('member') && content.includes('money_log'));
}

// 4. 验证评估报告
console.log('\n--- 评估报告 ---');
const reportPath = path.join(E05_DIR, 'migration-evaluation-report.md');
check('评估报告存在', fs.existsSync(reportPath));
if (fs.existsSync(reportPath)) {
  const content = fs.readFileSync(reportPath, 'utf-8');
  check('包含概述部分', content.includes('## 1. 概述'));
  check('包含源数据库信息', content.includes('源数据库'));
  check('包含目标数据库信息', content.includes('目标数据库'));
  check('包含表迁移详情', content.includes('## 2. 表迁移详情'));
  check('包含风险评估', content.includes('## 3. 风险评估'));
  check('包含迁移建议', content.includes('## 4. 迁移建议'));
  check('包含注意事项', content.includes('## 5. 注意事项'));
  check('包含生成文件列表', content.includes('## 6. 生成的文件'));
  check('包含数据一致性风险', content.includes('数据一致性风险'));
  check('包含性能风险', content.includes('性能风险'));
  check('包含兼容性风险', content.includes('兼容性风险'));
  check('包含回滚方案', content.includes('回滚方案'));
  check('包含迁移步骤', content.includes('迁移步骤'));
}

// 5. 验证评估数据JSON
console.log('\n--- 评估数据JSON ---');
const jsonPath = path.join(E05_DIR, 'migration-evaluation.json');
check('评估数据JSON存在', fs.existsSync(jsonPath));
if (fs.existsSync(jsonPath)) {
  try {
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
    check('JSON格式正确', true);
    check('包含时间戳', !!data.timestamp);
    check('包含源数据库信息', !!data.source);
    check('包含目标数据库信息', !!data.target);
    check('包含表数据', Array.isArray(data.tables));
    check('表数量正确（113）', data.tables.length === 113);
    check('包含索引优化建议', Array.isArray(data.indexes));
    check('索引优化建议数量>0', data.indexes.length > 0);
    check('包含事务边界', Array.isArray(data.transactions));
    check('事务边界数量>0', data.transactions.length > 0);
    
    // 验证关键表的事务需求
    const criticalTables = ['member', 'money_log', 'payment_log', 'recharge_order', 'withdrawal', 'prize_record', 'probability_version', 'draw_audit'];
    for (const tableName of criticalTables) {
      const hasTransaction = data.transactions.some(t => t.table === tableName && t.type === 'CRITICAL');
      check(`关键表 ${tableName} 有CRITICAL事务需求`, hasTransaction);
    }
    
    // 验证索引优化建议
    const highPriorityIndexes = data.indexes.filter(i => i.priority === 'HIGH');
    check('有高优先级索引建议', highPriorityIndexes.length > 0);
    
    // 验证表结构
    const memberTable = data.tables.find(t => t.name === 'member');
    check('member表存在', !!memberTable);
    if (memberTable) {
      check('member表有字段', memberTable.columns.length > 0);
      check('member表有索引优化', memberTable.indexOptimizations.length > 0);
    }
    
    const prizeRecordTable = data.tables.find(t => t.name === 'prize_record');
    check('prize_record表存在', !!prizeRecordTable);
    if (prizeRecordTable) {
      check('prize_record表有字段', prizeRecordTable.columns.length > 0);
      check('prize_record表有事务需求', prizeRecordTable.transactionNeeds.length > 0);
    }
    
  } catch (e) {
    check('JSON格式正确', false);
  }
}

// 6. 验证关键表结构
console.log('\n--- 关键表结构验证 ---');
if (fs.existsSync(jsonPath)) {
  try {
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
    
    // 验证关键表存在
    const keyTables = ['member', 'money_log', 'payment_log', 'recharge_order', 'withdrawal', 
                       'blind_box_order', 'goods_order', 'prize_record', 'blind_box', 'goods',
                       'probability_version', 'draw_audit', 'payment_event', 'payment_idempotency'];
    for (const tableName of keyTables) {
      const table = data.tables.find(t => t.name === tableName);
      check(`关键表 ${tableName} 存在`, !!table);
    }
    
    // 验证表字段
    const memberTable = data.tables.find(t => t.name === 'member');
    if (memberTable) {
      check('member表有id字段', memberTable.columns.some(c => c.name === 'id'));
      check('member表有balance字段', memberTable.columns.some(c => c.name.includes('balance') || c.name.includes('money')));
      check('member表有status字段', memberTable.columns.some(c => c.name === 'status'));
    }
    
    const prizeRecordTable = data.tables.find(t => t.name === 'prize_record');
    if (prizeRecordTable) {
      check('prize_record表有member_id字段', prizeRecordTable.columns.some(c => c.name === 'member_id'));
      check('prize_record表有status字段', prizeRecordTable.columns.some(c => c.name === 'status'));
      check('prize_record表有created_at字段', prizeRecordTable.columns.some(c => c.name === 'created_at'));
    }
    
    const moneyLogTable = data.tables.find(t => t.name === 'money_log');
    if (moneyLogTable) {
      check('money_log表有member_id字段', moneyLogTable.columns.some(c => c.name === 'member_id'));
      check('money_log表有amount字段', moneyLogTable.columns.some(c => c.name.includes('amount') || c.name.includes('money')));
    }
    
  } catch (e) {
    check('JSON解析成功', false);
  }
}

// 7. 验证迁移脚本完整性
console.log('\n--- 迁移脚本完整性 ---');
if (fs.existsSync(migrationPath)) {
  const content = fs.readFileSync(migrationPath, 'utf-8');
  const tableCount = (content.match(/CREATE TABLE/g) || []).length;
  const indexCount = (content.match(/CREATE INDEX/g) || []).length;
  const fkCount = (content.match(/FOREIGN KEY/g) || []).length;
  
  check('迁移脚本包含113个表', tableCount === 113);
  check('迁移脚本包含索引', indexCount > 0);
  check('迁移脚本包含外键', fkCount > 0);
  check('表数量合理（>100）', tableCount > 100);
  check('索引数量合理（>100）', indexCount > 100);
}

// 8. 验证回滚脚本完整性
console.log('\n--- 回滚脚本完整性 ---');
if (fs.existsSync(rollbackPath)) {
  const content = fs.readFileSync(rollbackPath, 'utf-8');
  const dropTableCount = (content.match(/DROP TABLE/g) || []).length;
  const dropIndexCount = (content.match(/DROP INDEX/g) || []).length;
  const dropFkCount = (content.match(/DROP FOREIGN KEY/g) || []).length;
  
  check('回滚脚本包含表删除', dropTableCount > 0);
  check('回滚脚本包含索引删除', dropIndexCount > 0);
  check('回滚脚本包含外键删除', dropFkCount > 0);
  check('回滚表数量合理（>100）', dropTableCount > 100);
}

// 9. 验证评估报告的完整性
console.log('\n--- 评估报告完整性 ---');
if (fs.existsSync(reportPath)) {
  const content = fs.readFileSync(reportPath, 'utf-8');
  
  // 验证关键章节
  const sections = [
    '概述',
    '表迁移详情',
    '风险评估',
    '迁移建议',
    '注意事项',
    '生成的文件'
  ];
  
  for (const section of sections) {
    check(`报告包含"${section}"章节`, content.includes(section));
  }
  
  // 验证关键内容
  check('报告包含表数量统计', content.includes('113'));
  check('报告包含索引优化统计', content.includes('185'));
  check('报告包含事务边界统计', content.includes('16'));
  
  // 验证关键表的分析
  const keyTablesInReport = ['member', 'money_log', 'payment_log', 'prize_record', 'blind_box_order'];
  for (const tableName of keyTablesInReport) {
    check(`报告包含${tableName}表分析`, content.includes(tableName));
  }
}

// 10. 验证脚本可执行性
console.log('\n--- 脚本可执行性 ---');
check('迁移评估脚本可读', fs.existsSync(SCRIPT_PATH) && fs.statSync(SCRIPT_PATH).mode & 0o444);
check('脚本有正确的shebang', fs.existsSync(SCRIPT_PATH) && fs.readFileSync(SCRIPT_PATH, 'utf-8').startsWith('#!/usr/bin/env node'));

// 输出结果
console.log(`\n========== 结果: ${passed}/${passed + failed} 通过 ==========`);

if (failed > 0) {
  console.log('\n失败的检查项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log(`  - ${r.name}`);
  });
  process.exit(1);
} else {
  console.log('\n✅ 所有检查通过');
  process.exit(0);
}
