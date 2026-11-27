#!/usr/bin/env node
/**
 * R10 隔离运行准备：从主库创建一致性副本，写入独立 run-id 身份。
 * 只读主库；目标必须位于 docs/evidence/<run-id>/ 且不是主库。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const ROOT = path.resolve(__dirname, '../../../');
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const MAIN_DB = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH); // G-90：副本源必须显式指定
const RUN_ID = process.env.RUN_ID || `r10-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const RUN_DIR = path.join(ROOT, 'docs', 'evidence', RUN_ID);
const DB_PATH = path.join(RUN_DIR, 'runtime.db');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

if (path.resolve(MAIN_DB) === path.resolve(DB_PATH)) throw new Error('REFUSE_MAIN_DB');
if (!RUN_DIR.includes(RUN_ID)) throw new Error('INVALID_RUN_ID_PATH');
fs.mkdirSync(RUN_DIR, { recursive: true });

// 重建副本前清理旧文件，避免 VACUUM INTO 报 output file already exists。
for (const suffix of ['', '-wal', '-shm']) {
  const p = DB_PATH + suffix;
  if (fs.existsSync(p)) fs.rmSync(p, { force: true });
}

const source = new Database(MAIN_DB, { readonly: true });
source.exec(`VACUUM INTO '${DB_PATH.replace(/'/g, "''")}'`);
source.close();

const db = new Database(DB_PATH);
const tables = db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
const indexes = db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='index'").get().c;
const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
const stat = fs.statSync(DB_PATH);
const identity = {
  runId: RUN_ID,
  source: path.resolve(MAIN_DB),
  path: path.resolve(DB_PATH),
  size: stat.size,
  mtime: stat.mtime.toISOString(),
  sha256: sha256(DB_PATH),
  tables,
  indexes,
  integrity,
  createdAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(RUN_DIR, 'identity.json'), JSON.stringify(identity, null, 2));
console.log(JSON.stringify(identity, null, 2));
if (integrity !== 'ok' || tables === 0) process.exit(1);
db.close();
