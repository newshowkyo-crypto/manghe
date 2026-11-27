/**
 * LOOP-L L02：迁移台账 + 统一执行器（lib/migrate.js）
 *
 * 目标：让全部迁移按目录顺序执行并写入台账——台账行数等于目录内迁移文件数；
 * 重复执行幂等（已记录且 checksum 一致的迁移跳过；checksum 变化视为篡改，拒绝继续）。
 *
 * 台账表 mx_schema_migration：
 *   id INTEGER PRIMARY KEY AUTOINCREMENT
 *   name TEXT UNIQUE NOT NULL          -- 迁移文件名（003_mx_funds_prizes.js）
 *   checksum TEXT NOT NULL             -- 文件 SHA-256（记录时的文件内容）
 *   applied_at TEXT DEFAULT (datetime('now'))
 *   applied_by TEXT                    -- 'init-mx-db' | 'migrate'（谁执行的）
 *
 * 与 init-mx-db.js 的关系：init-mx-db 调用 runAllMigrations(db, { appliedBy })；
 * 旧库（没有台账但已有迁移效果）首次接入时按「基线模式」补账：逐个执行迁移
 * （迁移自身幂等：PRAGMA 探测列存在性），成功后写入台账——不要求台账先于效果存在。
 *
 * 运行（直接运行时 G-90：必须显式指定 MX_DB_PATH，不设默认值）：
 *   MX_DB_PATH=<路径> node lib/migrate.js           # 执行全部未记录的迁移并记台账
 *   MX_DB_PATH=<路径> node lib/migrate.js --status  # 只打印台账状态
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIGRATION_DIR = path.resolve(__dirname, '../migrations');

function checksumOf(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

/** 确保台账表存在（幂等） */
function ensureLedger(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_schema_migration (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    checksum TEXT NOT NULL,
    applied_at TEXT DEFAULT (datetime('now')),
    applied_by TEXT
  )`);
}

/** 读台账（按名字）；返回 Map<name, row> */
function readLedger(db) {
  ensureLedger(db);
  const rows = db.prepare('SELECT name, checksum, applied_at, applied_by FROM mx_schema_migration ORDER BY id').all();
  return new Map(rows.map((r) => [r.name, r]));
}

/** 目录内迁移文件清单（按文件名排序；只有 \d{3}_*.js） */
function listMigrationFiles(dir = MIGRATION_DIR) {
  return fs.readdirSync(dir).filter((f) => /^\d{3}_.*\.js$/.test(f)).sort();
}

/**
 * 执行全部迁移并写台账（幂等、可重复执行）。
 * @param db 打开的 better-sqlite3 连接
 * @param opts { appliedBy?: string, dir?: string, onFile?: (name, applied: boolean) => void }
 * @returns {{ files: string[], applied: string[], skipped: string[], ledgerRows: number, checksumMismatch: string[] }}
 *   checksumMismatch 非空 = 已记录的迁移文件内容变了（篡改/回填）——调用方必须中止并告警。
 */
function runAllMigrations(db, opts = {}) {
  const dir = opts.dir || MIGRATIONS_DIR_SAFE();
  const appliedBy = opts.appliedBy || 'migrate';
  const files = listMigrationFiles(dir);
  const ledger = readLedger(db);
  const applied = [];
  const skipped = [];
  const checksumMismatch = [];
  for (const name of files) {
    const filePath = path.join(dir, name);
    const sum = checksumOf(filePath);
    const row = ledger.get(name);
    if (row) {
      if (row.checksum !== sum) {
        checksumMismatch.push(name);
        continue;
      }
      skipped.push(name);
      if (opts.onFile) opts.onFile(name, false);
      continue;
    }
    const run = require(filePath);
    run(db); // 迁移自身幂等（PRAGMA 探测 / IF NOT EXISTS）；失败抛出由调用方决定回滚
    db.prepare('INSERT OR IGNORE INTO mx_schema_migration (name, checksum, applied_by) VALUES (?, ?, ?)').run(name, sum, appliedBy);
    applied.push(name);
    if (opts.onFile) opts.onFile(name, true);
  }
  const ledgerRows = db.prepare('SELECT count(*) c FROM mx_schema_migration').get().c;
  return { files, applied, skipped, ledgerRows, checksumMismatch };
}

function MIGRATIONS_DIR_SAFE() { return MIGRATION_DIR; }

/** 台账状态（--status 用）：返回每文件 { name, recorded, checksumMatch } */
function status(db, dir = MIGRATION_DIR) {
  const ledger = readLedger(db);
  return listMigrationFiles(dir).map((name) => {
    const row = ledger.get(name);
    const recorded = !!row;
    const checksumMatch = recorded && row.checksum === checksumOf(path.join(dir, name));
    return { name, recorded, checksumMatch: recorded ? checksumMatch : null, applied_at: row ? row.applied_at : null };
  });
}

module.exports = { ensureLedger, readLedger, listMigrationFiles, runAllMigrations, status, checksumOf, MIGRATION_DIR };

// 直接运行（G-90）：必须显式指定 MX_DB_PATH，不设默认值；检查在打开任何库之前
if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-90——迁移台账执行器不设默认库路径，防止误碰受保护的库）');
    process.exit(90); // L01 约定：未带库路径 → 90
  }
  const { getDB } = require('../lib/db');
  const db = getDB();
  if (process.argv.includes('--status')) {
    const rows = status(db);
    for (const r of rows) console.log((r.recorded ? (r.checksumMatch ? '✔' : '✘checksum') : '—'), r.name, r.applied_at || '');
    const recorded = rows.filter((r) => r.recorded).length;
    console.log(`[migrate] 台账 ${recorded}/${rows.length}`);
    process.exit(0);
  }
  const r = runAllMigrations(db, { appliedBy: 'migrate' });
  if (r.checksumMismatch.length) {
    console.error('[migrate] FATAL: 已记录迁移的文件内容与台账 checksum 不符（篡改或回填）——中止:', r.checksumMismatch.join(', '));
    process.exit(1);
  }
  console.log(`[migrate] applied=${r.applied.length} skipped=${r.skipped.length} 台账=${r.ledgerRows}/${r.files.length}`);
  process.exit(0);
}
