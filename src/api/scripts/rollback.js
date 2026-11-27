#!/usr/bin/env node
/**
 * R8 安全回滚脚本
 * 
 * 修复：
 * 1. DB_PATH 路径规范化
 * 2. 回滚前创建当前库的备份（pre-rollback）
 * 3. 使用 SQLite backup API 回滚
 * 4. 回滚后验证完整性
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  return path.resolve(__dirname, '../../', dbPath);
}

const DB_PATH = resolveDbPath(process.env.MX_DB_PATH);
if (!DB_PATH) {
  console.error('未指定 MX_DB_PATH：回滚脚本拒绝运行（G-90，不设默认库路径）');
  process.exit(1);
}
const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(__dirname, '../../backups');

// 获取最新的备份文件
const backups = fs.readdirSync(BACKUP_DIR)
  .filter(f => f.startsWith('backup-') && f.endsWith('.db') && !f.endsWith('.info'))
  .sort()
  .reverse();

if (backups.length === 0) {
  console.error('No backup files found');
  process.exit(1);
}

const backupPath = path.join(BACKUP_DIR, backups[0]);

console.log(`Rolling back database from ${backupPath} to ${DB_PATH}...`);

async function run() {
  try {
    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file not found: ${backupPath}`);
    }
    
    // 验证备份文件完整性
    const backupDb = new Database(backupPath, { readonly: true });
    const backupTables = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    backupDb.close();
    
    if (backupTables === 0) {
      throw new Error(`Backup file has no tables: ${backupPath}`);
    }
    
    console.log(`Backup verified: ${backupTables} tables`);
    
    // 创建当前数据库的备份
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const currentBackup = path.join(BACKUP_DIR, `pre-rollback-${timestamp}.db`);
    if (fs.existsSync(DB_PATH)) {
      const currentDb = new Database(DB_PATH, { readonly: true });
      const currentBackupDb = new Database(currentBackup);
      await currentDb.backup(currentBackupDb);
      currentDb.close();
      currentBackupDb.close();
      console.log(`Current database backed up to ${currentBackup}`);
    }
    
    // 回滚数据库
    const rollbackDb = new Database(DB_PATH);
    const backupReadDb = new Database(backupPath, { readonly: true });
    
    // 删除现有数据
    rollbackDb.exec('PRAGMA writable_schema = ON');
    const tables = rollbackDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    for (const table of tables) {
      rollbackDb.exec(`DROP TABLE IF EXISTS ${table.name}`);
    }
    rollbackDb.exec('PRAGMA writable_schema = OFF');
    
    // 使用 backup API 恢复
    await backupReadDb.backup(rollbackDb);
    
    backupReadDb.close();
    rollbackDb.close();
    
    // 验证回滚后的数据库
    const verifyDb = new Database(DB_PATH, { readonly: true });
    const restoredTables = verifyDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    const memberCount = verifyDb.prepare('SELECT COUNT(*) c FROM member').get().c;
    verifyDb.close();
    
    console.log(`Rollback completed successfully`);
    console.log(`Restored: ${restoredTables} tables, ${memberCount} members`);
  } catch (error) {
    console.error('Rollback failed:', error);
    process.exit(1);
  }
}

run();
