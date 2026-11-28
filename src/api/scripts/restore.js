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
  process.exit(90); // L01：与 lib/db.js / db-tripwire 的「未带库路径」退出码约定一致
}
const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(__dirname, '../../../backups');

// 主库保护：拒绝恢复受保护的库目录里的任何库（G-90/L01：库目录里的库文件同受保护；
// 不再只比对单一文件名）。非 production 环境一律拒绝恢复到 <repo>/base/database/ 下的库文件。
const REPO_DB_DIR = path.resolve(__dirname, '../../../database').toLowerCase();
const resolvedTarget = path.resolve(DB_PATH).toLowerCase();
const inProtectedDir = resolvedTarget.startsWith(REPO_DB_DIR + path.sep) || resolvedTarget.startsWith(REPO_DB_DIR + '/');
if (process.env.NODE_ENV !== 'production' && inProtectedDir) {
  console.error('ERROR: Refusing to restore into the protected database directory in non-production mode');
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
    
    // N56 演练修复：不再打开现有目标库做 pre-restore 探测——better-sqlite3 打开损坏库失败时
    // 会在 Windows 上泄漏句柄（OS 锁），之后的 rename 永远 EBUSY。
    // 现有目标整体 rename 为 .rollback-（见下方受控切换），损坏现状本身随之留档。
    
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
      // N56 演练修复：WAL 模式库的 -wal/-shm 必须先于主文件移走——Windows 上 WAL 侧车还挂着
      // 内部状态时会令主文件 rename EBUSY。
      const targetWal = `${DB_PATH}-wal`;
      const targetShm = `${DB_PATH}-shm`;
      if (fs.existsSync(targetWal)) {
        try { fs.renameSync(targetWal, `${rollbackPath}-wal`); } catch (e) {}
      }
      if (fs.existsSync(targetShm)) {
        try { fs.renameSync(targetShm, `${rollbackPath}-shm`); } catch (e) {}
      }
      // Windows 上早前打开过该文件的连接关闭后句柄释放有延迟——短重试兜底
      let renamed = false, lastErr = null;
      for (let attempt = 0; attempt < 5 && !renamed; attempt++) {
        try { fs.renameSync(DB_PATH, rollbackPath); renamed = true; }
        catch (e) { lastErr = e; if (e.code === 'EBUSY' && attempt < 4) { const until = Date.now() + 250 * (attempt + 1); while (Date.now() < until) {} continue; } throw e; }
      }
      console.log(`Current database moved to rollback: ${rollbackPath}`);
    }
    
    // 原子替换：暂存文件 → 目标文件
    fs.renameSync(stagingPath, DB_PATH);
    console.log(`Staging file atomically moved to target`);
    
    // 验证恢复后的数据库
    // N34：版本兼容语义——member 是业务基座表，无它的备份视为版本不兼容（L60(c)），默认拒绝；
    // 演练/通用库经 --allow-generic 显式豁免（restore/backup 演练不绑业务表，但豁免必须显式声明）。
    const allowGeneric = process.argv.includes('--allow-generic');
    const verifyDb = new Database(DB_PATH, { readonly: true });
    const restoredTables = verifyDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    const hasMember = verifyDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name='member'").get().c;
    if (!hasMember && !allowGeneric) {
      verifyDb.close();
      throw new Error('Restored database has no member table (version-incompatible backup); pass --allow-generic for drill/generic dbs');
    }
    const memberCount = hasMember ? verifyDb.prepare('SELECT COUNT(*) c FROM member').get().c : null;
    verifyDb.close();

    console.log(`Restore completed successfully`);
    console.log(`Restored: ${restoredTables} tables` + (memberCount !== null ? `, ${memberCount} members` : ' (generic drill db — no member table)'));
  } catch (error) {
    console.error('Restore failed:', error);
    process.exit(1);
  }
}

run();
