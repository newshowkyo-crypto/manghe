#!/usr/bin/env node
/**
 * R8 安全恢复脚本
 * 
 * 修复：
 * 1. DB_PATH 路径规范化
 * 2. 恢复前验证备份文件存在且非主库
 * 3. 恢复前创建当前库的备份（pre-restore）
 * 4. 使用 SQLite backup API 恢复（一致性）
 * 5. 恢复后验证完整性
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  // __dirname = src/api/scripts → ../../../ 到项目根
  return path.resolve(__dirname, '../../../', dbPath);
}

const DB_PATH = resolveDbPath(process.env.MX_DB_PATH);
if (!DB_PATH) {
  console.error('未指定 MX_DB_PATH：恢复脚本拒绝运行（G-90，不设默认库路径）');
  process.exit(1);
}
const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(__dirname, '../../../backups');

// 主库保护：拒绝直接恢复主库（非 production 环境）
const mainDbPath = path.resolve(__dirname, '../../../database/v6max.db');
if (process.env.NODE_ENV !== 'production' &&
    path.resolve(DB_PATH).toLowerCase() === mainDbPath.toLowerCase()) {
  console.error('ERROR: Refusing to restore main database in non-production mode');
  console.error(`  DB_PATH: ${DB_PATH}`);
  process.exit(1);
}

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

console.log(`Restoring database from ${backupPath} to ${DB_PATH}...`);

async function run() {
  try {
    // 验证备份文件存在
    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file not found: ${backupPath}`);
    }
    
    // 验证备份文件完整性（能否打开）
    const backupDb = new Database(backupPath, { readonly: true });
    const backupTables = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    backupDb.close();
    
    if (backupTables === 0) {
      throw new Error(`Backup file has no tables: ${backupPath}`);
    }
    
    console.log(`Backup verified: ${backupTables} tables`);
    
    // 创建当前数据库的备份（如果存在且有效）
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const currentBackup = path.join(BACKUP_DIR, `pre-restore-${timestamp}.db`);
    if (fs.existsSync(DB_PATH)) {
      try {
        const currentDb = new Database(DB_PATH, { readonly: true });
        // 验证数据库完整性
        currentDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get();
        const currentBackupPath = currentBackup.split(path.sep).join('/').replace(/'/g, "''");
        currentDb.exec(`VACUUM INTO '${currentBackupPath}'`);
        currentDb.close();
        console.log(`Current database backed up to ${currentBackup}`);
      } catch (e) {
        console.log(`Current database is corrupted or unreadable: ${e.message}`);
        console.log(`Skipping pre-restore backup of corrupted database`);
      }
    }
    
    // 恢复数据库：先恢复到暂存文件，验证后再原子替换
    // 不在目标文件上直接清空/删除，保护在线库和失败回滚
    const backupReadDb = new Database(backupPath, { readonly: true });
    
    const stagingPath = `${DB_PATH}.restore-staging`;
    
    // 清理可能存在的旧暂存文件
    if (fs.existsSync(stagingPath)) {
      fs.unlinkSync(stagingPath);
    }
    // 清理暂存文件的 WAL/SHM
    const stagingWal = `${stagingPath}-wal`;
    const stagingShm = `${stagingPath}-shm`;
    if (fs.existsSync(stagingWal)) fs.unlinkSync(stagingWal);
    if (fs.existsSync(stagingShm)) fs.unlinkSync(stagingShm);
    
    // 恢复到暂存文件
    await backupReadDb.backup(stagingPath);
    backupReadDb.close();
    
    // 验证暂存文件完整性
    const stagingDb = new Database(stagingPath, { readonly: true });
    const stagingTables = stagingDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    const integrityResult = stagingDb.pragma('integrity_check');
    // pragma 返回 [{integrity_check: 'ok'}] 或错误详情
    const integrityOk = Array.isArray(integrityResult) && integrityResult.length === 1 && integrityResult[0].integrity_check === 'ok';
    stagingDb.close();
    
    if (stagingTables === 0) {
      throw new Error('Staging restore produced empty database');
    }
    if (!integrityOk) {
      throw new Error(`Staging restore integrity check failed: ${JSON.stringify(integrityResult)}`);
    }
    console.log(`Staging restore verified: ${stagingTables} tables, integrity ok`);
    
    // 受控切换：备份当前目标（如果存在），然后原子替换
    if (fs.existsSync(DB_PATH)) {
      const rollbackPath = `${DB_PATH}.rollback-${Date.now()}`;
      fs.renameSync(DB_PATH, rollbackPath);
      console.log(`Current database moved to rollback: ${rollbackPath}`);
      
      // 同时移动 WAL/SHM（如果存在）
      const targetWal = `${DB_PATH}-wal`;
      const targetShm = `${DB_PATH}-shm`;
      if (fs.existsSync(targetWal)) {
        try { fs.renameSync(targetWal, `${rollbackPath}-wal`); } catch (e) {}
      }
      if (fs.existsSync(targetShm)) {
        try { fs.renameSync(targetShm, `${rollbackPath}-shm`); } catch (e) {}
      }
    }
    
    // 原子替换：暂存文件 → 目标文件
    fs.renameSync(stagingPath, DB_PATH);
    console.log(`Staging file atomically moved to target`);
    
    // 验证恢复后的数据库
    const verifyDb = new Database(DB_PATH, { readonly: true });
    const restoredTables = verifyDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    const memberCount = verifyDb.prepare('SELECT COUNT(*) c FROM member').get().c;
    verifyDb.close();
    
    console.log(`Restore completed successfully`);
    console.log(`Restored: ${restoredTables} tables, ${memberCount} members`);
  } catch (error) {
    console.error('Restore failed:', error);
    process.exit(1);
  }
}

run();
