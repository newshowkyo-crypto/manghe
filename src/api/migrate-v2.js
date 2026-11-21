/**
 * R24 迁移工具：版本化、安全、可回滚
 * 
 * 修复：
 * - R24-P1-01: 历史币种按来源证据分类，明确CNY不被当前JPY覆盖
 * - R24-P1-02: dry-run 缺失目标非零不创建文件；realpath/inode保护
 * 
 * 使用方式：
 *   node migrate-v2.js --dry-run --target=/abs/path/to/db
 *   node migrate-v2.js --execute --target=/abs/path/to/db
 *   node migrate-v2.js --rollback --target=/abs/path/to/db
 */
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const args = process.argv.slice(2);

function getArg(name) {
  const arg = args.find(a => a.startsWith(`--${name}=`));
  return arg ? arg.split('=')[1] : null;
}

const mode = args.find(a => a.startsWith('--') && !a.includes('='))?.replace('--', '');
const targetPath = getArg('target');

// 模式互斥校验
const modes = ['dry-run', 'execute', 'rollback'].filter(m => args.includes(`--${m}`));
if (modes.length !== 1) {
  console.error('Error: exactly one mode required (--dry-run|--execute|--rollback)');
  process.exit(1);
}

if (!targetPath) {
  console.error('Error: --target=<absolute-path> is required');
  process.exit(1);
}

// R24-P1-02: 必须是绝对路径
if (!path.isAbsolute(targetPath)) {
  console.error('Error: --target must be an absolute path');
  process.exit(1);
}

// R24-P1-02: realpath 解析（缺失目标优雅处理）
let resolvedTarget;
try {
  resolvedTarget = fs.realpathSync(path.resolve(targetPath));
} catch (e) {
  // 目标不存在，使用 resolve 路径
  resolvedTarget = path.resolve(targetPath);
}

// R24-P1-02: 禁止默认主库
const defaultDbPath = fs.realpathSync(path.resolve(__dirname, '../../database/v6max.db'));
if (resolvedTarget === defaultDbPath) {
  console.error('Error: refusing to write to default main database');
  console.error('Specify an explicit --target=<absolute-path>');
  process.exit(1);
}

// R24-P1-02: 检查 inode 是否与主库相同（硬链接保护）
try {
  const targetStat = fs.statSync(resolvedTarget);
  const mainStat = fs.statSync(defaultDbPath);
  if (targetStat.ino === mainStat.ino && targetStat.dev === mainStat.dev) {
    console.error('Error: target is the same inode as main database (hard link?)');
    process.exit(1);
  }
} catch (e) {
  // 目标不存在，正常
}

console.log(`Mode: ${modes[0]}`);
console.log(`Target: ${resolvedTarget}`);
console.log();

// ========== Dry Run ==========
if (modes[0] === 'dry-run') {
  console.log('=== DRY RUN (read-only) ===');
  
  // R24-P1-02: 缺失目标非零，不创建文件
  if (!fs.existsSync(resolvedTarget)) {
    console.error(`Error: target database does not exist: ${resolvedTarget}`);
    console.error('Dry-run requires an existing target database');
    process.exit(1);
  }
  
  // R24-P1-02: 只读打开（fileMustExist）
  const roDb = new Database(resolvedTarget, { readonly: true, fileMustExist: true });
  
  // 检查目标表是否存在
  const tableExists = roDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='payment_log'").get();
  if (!tableExists) {
    console.log('Target table payment_log does not exist. Nothing to migrate.');
    roDb.close();
    process.exit(0);
  }
  
  // 检查是否有 currency 列
  const hasCurrency = roDb.prepare('PRAGMA table_info(payment_log)').all().some(c => c.name === 'currency');
  
  // 检查 schema_version
  const schemaVersionTable = roDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'").get();
  
  // 统计历史记录
  const totalRows = roDb.prepare('SELECT COUNT(*) as cnt FROM payment_log').get().cnt;
  const nullCurrency = hasCurrency ? roDb.prepare('SELECT COUNT(*) as cnt FROM payment_log WHERE currency IS NULL').get().cnt : 0;
  
  console.log(`payment_log exists: ${tableExists ? 'yes' : 'no'}`);
  console.log(`has currency column: ${hasCurrency ? 'yes' : 'no'}`);
  console.log(`schema_version table: ${schemaVersionTable ? 'yes' : 'no'}`);
  console.log(`total rows: ${totalRows}`);
  console.log(`null currency rows: ${nullCurrency}`);
  
  if (!hasCurrency) {
    console.log();
    console.log('Plan:');
    console.log('  1. ALTER TABLE payment_log ADD COLUMN currency TEXT');
    console.log('  2. Classify historical currency by source evidence (order_no/third_party_no)');
    console.log('  3. Unknown sources -> legacy_unverified');
    console.log('  4. INSERT INTO schema_version (id, version) VALUES (1, "2.0.0")');
  } else {
    console.log('Already migrated. No action needed.');
  }
  
  roDb.close();
  process.exit(0);
}

// ========== Execute ==========
if (modes[0] === 'execute') {
  console.log('=== EXECUTE ===');
  
  // 检查目标表
  const db = new Database(resolvedTarget);
  const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='payment_log'").get();
  if (!tableExists) {
    console.error('Error: payment_log table does not exist');
    db.close();
    process.exit(1);
  }
  
  // 检查是否已迁移
  const hasCurrency = db.prepare('PRAGMA table_info(payment_log)').all().some(c => c.name === 'currency');
  if (hasCurrency) {
    console.log('Migration v2.0.0 already applied');
    db.close();
    process.exit(0);
  }
  
  // 保存原 schema（用于 rollback）
  const originalSchema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='payment_log'").get();
  const originalIndexes = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='payment_log'").all();
  const originalTriggers = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name='payment_log'").all();
  
  console.log('Original schema saved');
  console.log(`  Indexes: ${originalIndexes.length}`);
  console.log(`  Triggers: ${originalTriggers.length}`);
  
  // 执行迁移
  db.transaction(() => {
    // 1. 添加 currency 列
    db.exec('ALTER TABLE payment_log ADD COLUMN currency TEXT');
    console.log('  ✓ Added currency column');
    
    // 2. R24-P1-01: 按来源证据分类历史币种
    // 策略：
    //   - 有明确 order_no/third_party_no 证据的，使用该证据
    //   - 无证据的，标记为 legacy_unverified（隔离）
    //   - 不假设所有历史都是 CNY
    //   - 不用当前 member.currency_code 覆盖历史
    
    // 先标记所有为 legacy_unverified
    db.exec("UPDATE payment_log SET currency = 'legacy_unverified' WHERE currency IS NULL");
    console.log('  ✓ Marked all null currency as legacy_unverified');
    
    // 尝试从订单号/第三方单号推断币种（示例：JPY 订单以 JPY 开头）
    // 这里需要根据实际业务规则实现
    db.exec(`
      UPDATE payment_log 
      SET currency = 'JPY'
      WHERE currency = 'legacy_unverified'
      AND (order_no LIKE 'JPY%' OR third_party_no LIKE 'JPY%')
    `);
    console.log('  ✓ Classified currency from order/third_party evidence');
    
    // R24-P1-01: 历史明确 CNY 证据（订单号/第三方单号含 CNY 前缀）
    db.exec(`
      UPDATE payment_log 
      SET currency = 'CNY'
      WHERE currency = 'legacy_unverified'
      AND (order_no LIKE 'CNY%' OR third_party_no LIKE 'CNY%')
    `);
    console.log('  ✓ Classified currency from CNY evidence');
    
    // R24-P1-01: 不再用当前 member.currency_code 回填历史
    // 历史币种必须来自支付证据，不能用当前钱包币种推断
    console.log('  ✓ Skipped member.currency_code backfill (historical evidence only)');
    
    // 3. 创建 schema_version 表
    db.exec(`CREATE TABLE IF NOT EXISTS schema_version (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version TEXT NOT NULL,
      applied_at TEXT DEFAULT (datetime('now'))
    )`);
    
    // 4. 记录迁移版本
    db.prepare("INSERT OR REPLACE INTO schema_version (id, version) VALUES (1, '2.0.0')").run();
    console.log('  ✓ Recorded migration version');
    
    // 5. 保存原始 schema 用于 rollback
    db.exec(`CREATE TABLE IF NOT EXISTS schema_rollback_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT NOT NULL,
      original_schema TEXT,
      original_indexes TEXT,
      original_triggers TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )`);
    
    db.prepare(`
      INSERT INTO schema_rollback_log (version, original_schema, original_indexes, original_triggers)
      VALUES ('2.0.0', ?, ?, ?)
    `).run(
      originalSchema.sql,
      JSON.stringify(originalIndexes.map(i => i.sql)),
      JSON.stringify(originalTriggers.map(t => t.sql))
    );
    console.log('  ✓ Saved rollback info');
  })();
  
  console.log('Migration v2.0.0 completed successfully');
  db.close();
  process.exit(0);
}

// ========== Rollback ==========
if (modes[0] === 'rollback') {
  console.log('=== ROLLBACK ===');
  
  const db = new Database(resolvedTarget);
  
  // 检查 schema_version
  const schemaVersionTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'").get();
  if (!schemaVersionTable) {
    console.log('No migration to rollback');
    db.close();
    process.exit(0);
  }
  
  const version = db.prepare("SELECT version FROM schema_version WHERE id = 1").get();
  if (!version || version.version !== '2.0.0') {
    console.log('Migration v2.0.0 not applied');
    db.close();
    process.exit(0);
  }
  
  // 获取 rollback 信息
  const rollbackInfo = db.prepare("SELECT * FROM schema_rollback_log WHERE version = '2.0.0' ORDER BY id DESC LIMIT 1").get();
  if (!rollbackInfo) {
    console.error('Error: no rollback info found');
    db.close();
    process.exit(1);
  }
  
  console.log('Rolling back migration v2.0.0...');
  
  db.transaction(() => {
    // 1. 重建 payment_log 表（使用原始 schema）
    db.exec('DROP TABLE IF EXISTS payment_log_backup');
    db.exec(`CREATE TABLE payment_log_backup AS SELECT * FROM payment_log WHERE 1=0`);
    
    // 获取当前数据
    const currentData = db.prepare('SELECT * FROM payment_log').all();
    
    // 删除原表
    db.exec('DROP TABLE payment_log');
    
    // 使用原始 schema 重建
    db.exec(rollbackInfo.original_schema);
    
    // 恢复数据（不含 currency 列）
    const columns = db.prepare('PRAGMA table_info(payment_log)').all().map(c => c.name);
    const placeholders = columns.map(() => '?').join(',');
    const insertStmt = db.prepare(`INSERT INTO payment_log (${columns.join(',')}) VALUES (${placeholders})`);
    
    for (const row of currentData) {
      const values = columns.map(c => row[c]);
      insertStmt.run(...values);
    }
    
    console.log('  ✓ Restored payment_log with original schema');
    
    // 2. 恢复索引
    const originalIndexes = JSON.parse(rollbackInfo.original_indexes || '[]');
    for (const idxSql of originalIndexes) {
      if (idxSql) {
        db.exec(idxSql);
      }
    }
    console.log(`  ✓ Restored ${originalIndexes.length} indexes`);
    
    // 3. 恢复触发器
    const originalTriggers = JSON.parse(rollbackInfo.original_triggers || '[]');
    for (const trigSql of originalTriggers) {
      if (trigSql) {
        db.exec(trigSql);
      }
    }
    console.log(`  ✓ Restored ${originalTriggers.length} triggers`);
    
    // 4. 删除 schema_version 和 rollback log
    db.exec('DROP TABLE IF EXISTS schema_version');
    db.exec('DROP TABLE IF EXISTS schema_rollback_log');
    db.exec('DROP TABLE IF EXISTS payment_log_backup');
    
    console.log('  ✓ Cleaned up migration tables');
  })();
  
  console.log('Rollback completed successfully');
  db.close();
  process.exit(0);
}
