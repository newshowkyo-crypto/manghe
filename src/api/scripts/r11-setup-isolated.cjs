#!/usr/bin/env node
/**
 * R11 金额契约隔离验证副本
 * 新一致性副本 + 显式 DB_PATH + 实际服务库身份
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const RUN_ID = process.env.RUN_ID || 'r11-2026-11-08T19-39-05Z';
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);
const DB_PATH = process.env.DB_PATH || path.join(EVIDENCE_DIR, 'runtime.db');
const SOURCE_DB = path.resolve(__dirname, '../../../database/v6max.db');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

// 清理旧副本
for (const suffix of ['', '-wal', '-shm']) {
  const p = DB_PATH + suffix;
  if (fs.existsSync(p)) fs.rmSync(p, { force: true });
}

// 创建一致性副本
const sourceDb = new Database(SOURCE_DB, { readonly: true });
sourceDb.backup(DB_PATH).then(() => {
  sourceDb.close();
  console.log('DB copied:', DB_PATH);

  // 记录身份
  const identity = {
    run_id: RUN_ID,
    db_path: DB_PATH,
    source_db: SOURCE_DB,
    db_size: fs.statSync(DB_PATH).size,
    db_mtime: fs.statSync(DB_PATH).mtime.toISOString(),
    sha256: crypto.createHash('sha256').update(fs.readFileSync(DB_PATH)).digest('hex'),
    created_at: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'db-identity.json'), JSON.stringify(identity, null, 2));
  console.log('Identity:', JSON.stringify(identity, null, 2));
}).catch(e => { console.error(e); process.exit(1); });
