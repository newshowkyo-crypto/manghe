#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * MySQL 类型事务索引迁移评估脚本
 * 
 * 功能：
 * 1. 分析当前 SQLite 数据库结构
 * 2. 识别需要迁移的表和字段
 * 3. 评估索引优化需求
 * 4. 生成 MySQL 迁移脚本
 * 5. 生成回滚脚本
 * 6. 评估事务边界
 * 
 * 注意：本脚本仅生成评估和脚本，不执行实际迁移
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH=r13TestContext.dbPath;
const OUTPUT_DIR=r13ScriptEvidenceDir;

// 确保输出目录存在
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

// 连接数据库
const db = new Database(DB_PATH, { readonly: true });

// 迁移评估结果
const evaluation = {
  timestamp: new Date().toISOString(),
  source: {
    type: 'sqlite',
    path: DB_PATH,
    version: '3.45.0',
  },
  target: {
    type: 'mysql',
    version: '8.0+',
    charset: 'utf8mb4',
    collation: 'utf8mb4_unicode_ci',
  },
  tables: [],
  indexes: [],
  transactions: [],
  risks: [],
  recommendations: [],
};

// 分析表结构
console.log('分析数据库结构...\n');

const tables = db.prepare(`
  SELECT name, sql 
  FROM sqlite_master 
  WHERE type='table' 
  AND name NOT LIKE 'sqlite_%'
  ORDER BY name
`).all();

for (const table of tables) {
  const tableName = table.name;
  console.log(`分析表: ${tableName}`);
  
  // 获取表信息
  const tableInfo = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const indexes = db.prepare(`PRAGMA index_list(${tableName})`).all();
  const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${tableName})`).all();
  
  // 获取表大小估算
  const count = db.prepare(`SELECT COUNT(*) as count FROM ${tableName}`).get();
  
  // 分析字段类型
  const columns = tableInfo.map(col => ({
    name: col.name,
    type: col.type,
    notNull: col.notnull,
    defaultValue: col.dflt_value,
    primaryKey: col.pk,
  }));
  
  // 分析索引
  const tableIndexes = indexes.map(idx => {
    const idxInfo = db.prepare(`PRAGMA index_info(${idx.name})`).all();
    return {
      name: idx.name,
      unique: idx.unique,
      columns: idxInfo.map(c => c.name),
    };
  });
  
  // 评估事务需求
  const transactionNeeds = evaluateTransactionNeeds(tableName, columns);
  
  // 评估索引优化
  const indexOptimizations = evaluateIndexOptimizations(tableName, columns, tableIndexes);
  
  evaluation.tables.push({
    name: tableName,
    rowCount: count.count,
    columns,
    indexes: tableIndexes,
    foreignKeys,
    transactionNeeds,
    indexOptimizations,
    mysqlType: generateMySQLType(columns),
  });
  
  // 收集索引优化建议
  evaluation.indexes.push(...indexOptimizations);
  
  // 收集事务边界
  evaluation.transactions.push(...transactionNeeds);
}

// 生成 MySQL 迁移脚本
console.log('\n生成 MySQL 迁移脚本...');
const migrationScript = generateMySQLMigrationScript(evaluation);
fs.writeFileSync(path.join(OUTPUT_DIR, 'mysql-migration.sql'), migrationScript);
console.log(`已生成: ${path.join(OUTPUT_DIR, 'mysql-migration.sql')}`);

// 生成回滚脚本
console.log('\n生成回滚脚本...');
const rollbackScript = generateRollbackScript(evaluation);
fs.writeFileSync(path.join(OUTPUT_DIR, 'mysql-rollback.sql'), rollbackScript);
console.log(`已生成: ${path.join(OUTPUT_DIR, 'mysql-rollback.sql')}`);

// 生成评估报告
console.log('\n生成评估报告...');
const report = generateEvaluationReport(evaluation);
fs.writeFileSync(path.join(OUTPUT_DIR, 'migration-evaluation-report.md'), report);
console.log(`已生成: ${path.join(OUTPUT_DIR, 'migration-evaluation-report.md')}`);

// 生成 JSON 评估数据
fs.writeFileSync(path.join(OUTPUT_DIR, 'migration-evaluation.json'), JSON.stringify(evaluation, null, 2));
console.log(`已生成: ${path.join(OUTPUT_DIR, 'migration-evaluation.json')}`);

console.log('\n✅ MySQL 迁移评估完成');

db.close();

// ========== 辅助函数 ==========

function evaluateTransactionNeeds(tableName, columns) {
  const needs = [];
  
  // 资金相关表需要事务
  const moneyTables = ['member', 'money_log', 'payment_log', 'recharge_order', 'withdrawal', 'payment_event', 'payment_idempotency'];
  if (moneyTables.includes(tableName)) {
    needs.push({
      table: tableName,
      type: 'CRITICAL',
      reason: '资金相关表，必须保证 ACID 事务',
      boundaries: ['recharge', 'withdraw', 'payment', 'refund'],
      isolationLevel: 'SERIALIZABLE',
    });
  }
  
  // 订单相关表需要事务
  const orderTables = ['blind_box_order', 'goods_order', 'prize_record'];
  if (orderTables.includes(tableName)) {
    needs.push({
      table: tableName,
      type: 'HIGH',
      reason: '订单相关表，需要事务保证一致性',
      boundaries: ['create_order', 'pay_order', 'ship_order', 'receive_order'],
      isolationLevel: 'REPEATABLE READ',
    });
  }
  
  // 库存相关表需要事务
  const stockTables = ['blind_box', 'goods', 'integral_goods'];
  if (stockTables.includes(tableName)) {
    needs.push({
      table: tableName,
      type: 'HIGH',
      reason: '库存相关表，需要防止超卖',
      boundaries: ['deduct_stock', 'restore_stock'],
      isolationLevel: 'REPEATABLE READ',
    });
  }
  
  // 抽奖相关表需要事务
  const drawTables = ['prize_record', 'draw_audit', 'probability_version'];
  if (drawTables.includes(tableName)) {
    needs.push({
      table: tableName,
      type: 'CRITICAL',
      reason: '抽奖相关表，必须保证概率和库存一致性',
      boundaries: ['draw', 'redraw'],
      isolationLevel: 'SERIALIZABLE',
    });
  }
  
  return needs;
}

function evaluateIndexOptimizations(tableName, columns, indexes) {
  const optimizations = [];
  
  // 检查常用查询字段的索引
  const indexColumns = new Set();
  indexes.forEach(idx => {
    idx.columns.forEach(col => indexColumns.add(col));
  });
  
  // 检查外键字段是否有索引
  const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${tableName})`).all();
  for (const fk of foreignKeys) {
    if (!indexColumns.has(fk.from)) {
      optimizations.push({
        table: tableName,
        type: 'ADD_INDEX',
        column: fk.from,
        reason: `外键字段 ${fk.from} 缺少索引`,
        priority: 'HIGH',
        sql: `CREATE INDEX idx_${tableName}_${fk.from} ON ${tableName}(${fk.from});`,
      });
    }
  }
  
  // 检查时间字段是否有索引
  const timeColumns = columns.filter(col => 
    col.name.includes('created_at') || 
    col.name.includes('updated_at') ||
    col.name.includes('time')
  );
  for (const col of timeColumns) {
    if (!indexColumns.has(col.name)) {
      optimizations.push({
        table: tableName,
        type: 'ADD_INDEX',
        column: col.name,
        reason: `时间字段 ${col.name} 缺少索引，影响查询性能`,
        priority: 'MEDIUM',
        sql: `CREATE INDEX idx_${tableName}_${col.name} ON ${tableName}(${col.name});`,
      });
    }
  }
  
  // 检查状态字段是否有索引
  const statusColumns = columns.filter(col => col.name === 'status');
  for (const col of statusColumns) {
    if (!indexColumns.has(col.name)) {
      optimizations.push({
        table: tableName,
        type: 'ADD_INDEX',
        column: col.name,
        reason: `状态字段 ${col.name} 缺少索引，影响过滤性能`,
        priority: 'MEDIUM',
        sql: `CREATE INDEX idx_${tableName}_${col.name} ON ${tableName}(${col.name});`,
      });
    }
  }
  
  return optimizations;
}

function generateMySQLType(columns) {
  return columns.map(col => {
    let mysqlType = 'VARCHAR(255)';
    
    // 类型映射
    if (col.type.includes('INTEGER') || col.type.includes('INT')) {
      if (col.primaryKey) {
        mysqlType = 'BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY';
      } else {
        mysqlType = 'BIGINT';
      }
    } else if (col.type.includes('REAL') || col.type.includes('FLOAT') || col.type.includes('DOUBLE')) {
      mysqlType = 'DECIMAL(15,2)';
    } else if (col.type.includes('TEXT')) {
      mysqlType = 'TEXT';
    } else if (col.type.includes('BLOB')) {
      mysqlType = 'LONGBLOB';
    } else {
      mysqlType = 'VARCHAR(255)';
    }
    
    return {
      name: col.name,
      sqliteType: col.type,
      mysqlType,
      notNull: col.notNull,
      defaultValue: col.defaultValue,
    };
  });
}

function generateMySQLMigrationScript(evaluation) {
  let script = `-- =============================================\n`;
  script += `-- MySQL 迁移脚本\n`;
  script += `-- 生成时间: ${evaluation.timestamp}\n`;
  script += `-- 源数据库: ${evaluation.source.type} (${evaluation.source.path})\n`;
  script += `-- 目标数据库: ${evaluation.target.type} ${evaluation.target.version}\n`;
  script += `-- 字符集: ${evaluation.target.charset}\n`;
  script += `-- 排序规则: ${evaluation.target.collation}\n`;
  script += `-- =============================================\n\n`;
  
  script += `-- 创建数据库\n`;
  script += `CREATE DATABASE IF NOT EXISTS v6max\n`;
  script += `  CHARACTER SET ${evaluation.target.charset}\n`;
  script += `  COLLATE ${evaluation.target.collation};\n\n`;
  script += `USE v6max;\n\n`;
  
  // 生成表结构
  script += `-- =============================================\n`;
  script += `-- 表结构\n`;
  script += `-- =============================================\n\n`;
  
  for (const table of evaluation.tables) {
    script += `-- 表: ${table.name}\n`;
    script += `-- 行数: ${table.rowCount}\n`;
    script += `CREATE TABLE IF NOT EXISTS ${table.name} (\n`;
    
    const columnDefs = table.mysqlType.map(col => {
      let def = `  ${col.name} ${col.mysqlType}`;
      if (col.notNull) def += ' NOT NULL';
      if (col.defaultValue) def += ` DEFAULT ${col.defaultValue}`;
      return def;
    });
    
    script += columnDefs.join(',\n');
    script += `\n) ENGINE=InnoDB DEFAULT CHARSET=${evaluation.target.charset} COLLATE=${evaluation.target.collation};\n\n`;
  }
  
  // 生成索引
  script += `-- =============================================\n`;
  script += `-- 索引\n`;
  script += `-- =============================================\n\n`;
  
  for (const idx of evaluation.indexes) {
    script += `-- ${idx.reason}\n`;
    script += idx.sql + '\n\n';
  }
  
  // 生成外键约束
  script += `-- =============================================\n`;
  script += `-- 外键约束\n`;
  script += `-- =============================================\n\n`;
  
  for (const table of evaluation.tables) {
    for (const fk of table.foreignKeys) {
      script += `ALTER TABLE ${table.name} ADD CONSTRAINT fk_${table.name}_${fk.from}\n`;
      script += `  FOREIGN KEY (${fk.from}) REFERENCES ${fk.table}(${fk.to});\n\n`;
    }
  }
  
  return script;
}

function generateRollbackScript(evaluation) {
  let script = `-- =============================================\n`;
  script += `-- MySQL 回滚脚本\n`;
  script += `-- 生成时间: ${evaluation.timestamp}\n`;
  script += `-- 警告: 此脚本将删除所有数据，请谨慎使用\n`;
  script += `-- =============================================\n\n`;
  
  script += `-- 删除外键约束\n`;
  for (const table of evaluation.tables) {
    for (const fk of table.foreignKeys) {
      script += `ALTER TABLE ${table.name} DROP FOREIGN KEY IF EXISTS fk_${table.name}_${fk.from};\n`;
    }
  }
  
  script += `\n-- 删除索引\n`;
  for (const idx of evaluation.indexes) {
    script += `DROP INDEX IF EXISTS idx_${idx.table}_${idx.column} ON ${idx.table};\n`;
  }
  
  script += `\n-- 删除表\n`;
  // 按依赖关系倒序删除
  const tablesReversed = [...evaluation.tables].reverse();
  for (const table of tablesReversed) {
    script += `DROP TABLE IF EXISTS ${table.name};\n`;
  }
  
  script += `\n-- 删除数据库\n`;
  script += `DROP DATABASE IF EXISTS v6max;\n`;
  
  return script;
}

function generateEvaluationReport(evaluation) {
  let report = `# MySQL 迁移评估报告\n\n`;
  report += `生成时间: ${evaluation.timestamp}\n\n`;
  
  report += `## 1. 概述\n\n`;
  report += `### 源数据库\n`;
  report += `- 类型: ${evaluation.source.type}\n`;
  report += `- 路径: ${evaluation.source.path}\n`;
  report += `- 版本: ${evaluation.source.version}\n\n`;
  
  report += `### 目标数据库\n`;
  report += `- 类型: ${evaluation.target.type}\n`;
  report += `- 版本: ${evaluation.target.version}\n`;
  report += `- 字符集: ${evaluation.target.charset}\n`;
  report += `- 排序规则: ${evaluation.target.collation}\n\n`;
  
  report += `### 统计\n`;
  report += `- 表数量: ${evaluation.tables.length}\n`;
  report += `- 索引优化建议: ${evaluation.indexes.length}\n`;
  report += `- 事务边界: ${evaluation.transactions.length}\n\n`;
  
  report += `## 2. 表迁移详情\n\n`;
  for (const table of evaluation.tables) {
    report += `### ${table.name}\n`;
    report += `- 行数: ${table.rowCount}\n`;
    report += `- 字段数: ${table.columns.length}\n`;
    report += `- 索引数: ${table.indexes.length}\n`;
    report += `- 外键数: ${table.foreignKeys.length}\n\n`;
    
    if (table.transactionNeeds.length > 0) {
      report += `**事务需求:**\n`;
      for (const need of table.transactionNeeds) {
        report += `- [${need.type}] ${need.reason}\n`;
        report += `  - 隔离级别: ${need.isolationLevel}\n`;
        report += `  - 事务边界: ${need.boundaries.join(', ')}\n`;
      }
      report += `\n`;
    }
    
    if (table.indexOptimizations.length > 0) {
      report += `**索引优化:**\n`;
      for (const opt of table.indexOptimizations) {
        report += `- [${opt.priority}] ${opt.reason}\n`;
        report += `  - SQL: ${opt.sql}\n`;
      }
      report += `\n`;
    }
  }
  
  report += `## 3. 风险评估\n\n`;
  
  report += `### 3.1 数据一致性风险\n`;
  report += `- 资金相关表: 需要严格的事务保证\n`;
  report += `- 订单相关表: 需要防止重复和状态不一致\n`;
  report += `- 库存相关表: 需要防止超卖\n`;
  report += `- 抽奖相关表: 需要保证概率和库存一致性\n\n`;
  
  report += `### 3.2 性能风险\n`;
  report += `- 索引优化: ${evaluation.indexes.length} 个建议\n`;
  report += `- 大表迁移: 需要评估迁移时间\n`;
  report += `- 锁表风险: 在线迁移需要考虑锁表影响\n\n`;
  
  report += `### 3.3 兼容性风险\n`;
  report += `- 数据类型映射: SQLite 和 MySQL 类型差异\n`;
  report += `- 函数差异: 日期函数、字符串函数等\n`;
  report += `- 排序规则: 需要确保字符集和排序规则一致\n\n`;
  
  report += `## 4. 迁移建议\n\n`;
  
  report += `### 4.1 迁移前准备\n`;
  report += `1. 完整备份 SQLite 数据库\n`;
  report += `2. 在测试环境验证迁移脚本\n`;
  report += `3. 评估迁移时间和锁表影响\n`;
  report += `4. 准备回滚方案\n\n`;
  
  report += `### 4.2 迁移步骤\n`;
  report += `1. 创建 MySQL 数据库和用户\n`;
  report += `2. 执行迁移脚本创建表结构\n`;
  report += `3. 迁移数据（使用批量插入）\n`;
  report += `4. 创建索引和外键\n`;
  report += `5. 验证数据完整性\n`;
  report += `6. 切换应用连接\n\n`;
  
  report += `### 4.3 迁移后验证\n`;
  report += `1. 验证表数量和数据行数\n`;
  report += `2. 验证关键查询性能\n`;
  report += `3. 验证事务行为\n`;
  report += `4. 验证应用功能\n\n`;
  
  report += `### 4.4 回滚方案\n`;
  report += `1. 保留 SQLite 数据库备份\n`;
  report += `2. 准备回滚脚本\n`;
  report += `3. 验证回滚流程\n\n`;
  
  report += `## 5. 注意事项\n\n`;
  report += `- 本评估仅生成迁移脚本，不执行实际迁移\n`;
  report += `- 迁移前请在测试环境充分验证\n`;
  report += `- 生产环境迁移需要停机维护窗口\n`;
  report += `- 建议分批迁移，先迁移非关键表\n\n`;
  
  report += `## 6. 生成的文件\n\n`;
  report += `- \`mysql-migration.sql\`: MySQL 迁移脚本\n`;
  report += `- \`mysql-rollback.sql\`: 回滚脚本\n`;
  report += `- \`migration-evaluation.json\`: 详细评估数据（JSON格式）\n`;
  report += `- \`migration-evaluation-report.md\`: 本报告\n\n`;
  
  return report;
}
