/**
 * R4-P1-08: 修复 prize_record 中 snapshot_hash 为 NULL 的记录
 * 
 * 问题：历史订单的 prize_record 没有记录 snapshot_hash
 * 修复：根据 version_id 从 probability_version 表补充正确的 snapshot_hash
 * 
 * 注意：此脚本只修复 snapshot_hash，不修改其他字段
 */
const db = require('../src/api/lib/db').getDB();

console.log('=== R4-P1-08: 修复 prize_record snapshot_hash ===\n');

// 1. 统计 NULL 记录
const nullCount = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE snapshot_hash IS NULL').get().c;
console.log(`NULL snapshot_hash 记录数: ${nullCount}`);

if (nullCount === 0) {
  console.log('无需修复');
  process.exit(0);
}

// 2. 获取所有版本 hash
const versions = db.prepare('SELECT id, snapshot_hash FROM probability_version').all();
const hashMap = new Map(versions.map(v => [v.id, v.snapshot_hash]));

// 3. 修复 NULL 记录
const nullRecords = db.prepare('SELECT id, version_id FROM prize_record WHERE snapshot_hash IS NULL').all();
let fixed = 0;
let skipped = 0;

for (const record of nullRecords) {
  const hash = hashMap.get(record.version_id);
  if (!hash) {
    console.log(`  跳过: prize_record.id=${record.id}, version_id=${record.version_id} (版本不存在)`);
    skipped++;
    continue;
  }
  
  db.prepare('UPDATE prize_record SET snapshot_hash = ? WHERE id = ?').run(hash, record.id);
  fixed++;
}

console.log(`\n修复完成: ${fixed} 条, 跳过: ${skipped} 条`);

// 4. 验证
const remainingNull = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE snapshot_hash IS NULL').get().c;
console.log(`剩余 NULL 记录: ${remainingNull}`);

if (remainingNull > 0) {
  console.log('\n警告: 仍有 NULL 记录，请检查版本是否存在');
  process.exit(1);
}

console.log('\n✓ 所有 prize_record.snapshot_hash 已修复');
