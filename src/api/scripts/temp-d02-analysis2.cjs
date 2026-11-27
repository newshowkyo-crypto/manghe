const __dbPath = require('./require-db-path')();
const Database = require('better-sqlite3');
const db = new Database(__dbPath, { readonly: true });

// 检查不匹配的 prize_record（排除版本31）
const mismatches = db.prepare(`
  SELECT pr.id, pr.version_id, pr.snapshot_hash, pv.snapshot_hash as version_hash, pr.order_no, pr.created_at
  FROM prize_record pr
  JOIN probability_version pv ON pr.version_id = pv.id
  WHERE pr.snapshot_hash != pv.snapshot_hash AND pr.version_id != 31
`).all();
console.log('Mismatched prize_records (excluding version 31):');
mismatches.forEach(r => console.log(JSON.stringify(r)));

// 检查版本52-69的 prize_record 数量
const versionCounts = db.prepare(`
  SELECT version_id, COUNT(*) as cnt
  FROM prize_record
  WHERE version_id IN (52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69)
  GROUP BY version_id
`).all();
console.log('\nVersion 52-69 prize_record counts:');
versionCounts.forEach(r => console.log(JSON.stringify(r)));

// 检查这些版本的 snapshot_hash
const versionHashes = db.prepare(`
  SELECT id, snapshot_hash, version_code
  FROM probability_version
  WHERE id IN (52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69)
`).all();
console.log('\nVersion 52-69 snapshot hashes:');
versionHashes.forEach(r => console.log(JSON.stringify(r)));

db.close();
