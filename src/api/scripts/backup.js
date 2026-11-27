#!/usr/bin/env node
/**
 * R8 安全备份脚本
 * 
 * 修复：
 * 1. DB_PATH 路径规范化（与 lib/db.js 一致）
 * 2. 使用 SQLite backup API 创建一致性备份（非逐表复制）
 * 3. 备份文件包含完整表/索引/触发器/视图
 * 4. 记录源库和备份库的 SHA-256 hash
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const crypto = require('crypto');

// 路径规范化：相对路径按项目根解析（与 lib/db.js/backup-db.js/restore.js 一致）；G-90：必须显式指定 MX_DB_PATH
function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  return path.resolve(__dirname, '../../../', dbPath);
}

const DB_PATH = resolveDbPath(process.env.MX_DB_PATH);
if (!DB_PATH) {
  console.error('未指定 MX_DB_PATH：备份脚本拒绝运行（G-90，不设默认库路径）');
  process.exit(90); // L01：与 lib/db.js / db-tripwire 的「未带库路径」退出码约定一致
}
const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(__dirname, '../../../backups');

// 创建备份目录
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = path.join(BACKUP_DIR, `backup-${timestamp}.db`);

console.log(`Backing up database from ${DB_PATH} to ${backupPath}...`);

try {
  // 验证源库存在
  if (!fs.existsSync(DB_PATH)) {
    throw new Error(`Source database not found: ${DB_PATH}`);
  }

  const sourceDb = new Database(DB_PATH, { readonly: true });
  
  // 使用 VACUUM INTO 创建一致性备份（包含所有表/索引/触发器/视图）
  const backupPathForward = backupPath.split(path.sep).join('/').replace(/'/g, "''");
  sourceDb.exec(`VACUUM INTO '${backupPathForward}'`);
  sourceDb.close();
  
  // 验证备份完整性
  const backupDb = new Database(backupPath, { readonly: true });
  const tableCount = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
  const indexCount = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='index'").get().c;
  const triggerCount = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='trigger'").get().c;
  const viewCount = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='view'").get().c;
  backupDb.close();
  
  // 计算 hash
  function computeFileHash(filePath) {
    const hash = crypto.createHash('sha256');
    const data = fs.readFileSync(filePath);
    hash.update(data);
    return hash.digest('hex');
  }
  
  const sourceHash = computeFileHash(DB_PATH);
  const backupHash = computeFileHash(backupPath);
  
  // 创建备份信息文件
  const infoPath = `${backupPath}.info`;
  const info = {
    timestamp: new Date().toISOString(),
    source: DB_PATH,
    backup: backupPath,
    size: fs.statSync(backupPath).size,
    sourceSha256: sourceHash,
    backupSha256: backupHash,
    objects: {
      tables: tableCount,
      indexes: indexCount,
      triggers: triggerCount,
      views: viewCount,
    },
  };
  fs.writeFileSync(infoPath, JSON.stringify(info, null, 2));
  
  console.log(`Backup completed successfully: ${backupPath}`);
  console.log(`Backup info: ${infoPath}`);
  console.log(`Objects: ${tableCount} tables, ${indexCount} indexes, ${triggerCount} triggers, ${viewCount} views`);
} catch (error) {
  console.error('Backup failed:', error);
  process.exit(1);
}
