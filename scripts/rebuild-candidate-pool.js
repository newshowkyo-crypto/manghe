/**
 * R4-P1-09: 重新构建候选池
 * 
 * 问题：旧版本的 candidate_pool 为空，导致无法开奖
 * 修复：根据当前 blind_box_goods 表重新构建候选池
 * 
 * 注意：此脚本会修改 probability_version.snapshot_data
 * 但保留原 snapshot_hash 用于审计
 */
const crypto = require('crypto');
const db = require('../src/api/lib/db').getDB();
const { buildCandidatePool } = require('../src/api/lib/probability');

console.log('=== R4-P1-09: 重新构建候选池 ===\n');

// 1. 获取所有版本（包括非活跃版本）
const versions = db.prepare('SELECT * FROM probability_version ORDER BY id').all();
console.log(`总版本数: ${versions.length}`);

let rebuilt = 0;
let skipped = 0;

for (const version of versions) {
  let snapshot;
  try {
    snapshot = JSON.parse(version.snapshot_data);
  } catch (e) {
    console.log(`  跳过: 版本 ${version.id} snapshot_data 解析失败`);
    skipped++;
    continue;
  }
  
  // 检查候选池是否为空
  const poolEmpty = !snapshot.candidate_pool || 
    snapshot.candidate_pool.every(p => !p.goods_ids || p.goods_ids.length === 0);
  
  if (!poolEmpty) {
    console.log(`  跳过: 版本 ${version.id} 候选池已存在`);
    skipped++;
    continue;
  }
  
  console.log(`\n处理版本 ${version.id} (box ${version.box_id})...`);
  
  // 重新构建候选池
  const newPool = buildCandidatePool(db, version.box_id, snapshot);
  
  // 统计
  const totalGoods = newPool.reduce((sum, p) => sum + p.goods_ids.length, 0);
  console.log(`  新候选池: ${newPool.length} 个等级, ${totalGoods} 个奖品`);
  
  if (totalGoods === 0) {
    console.log(`  警告: 候选池为空，该 box 可能没有奖品`);
    skipped++;
    continue;
  }
  
  // 更新 snapshot_data
  snapshot.candidate_pool = newPool;
  snapshot.rebuilt_at = new Date().toISOString();
  snapshot.rebuilt_from = version.snapshot_hash;
  
  const newSnapshotData = JSON.stringify(snapshot);
  const newSnapshotHash = crypto.createHash('sha256').update(newSnapshotData).digest('hex');
  
  // 保留原 hash 用于审计，更新 snapshot_data 和 hash
  db.prepare(`
    UPDATE probability_version 
    SET snapshot_data = ?, snapshot_hash = ?, remark = remark || ' [rebuilt]'
    WHERE id = ?
  `).run(newSnapshotData, newSnapshotHash, version.id);
  
  rebuilt++;
  console.log(`  已更新: hash ${newSnapshotHash.substring(0, 16)}...`);
}

console.log(`\n重建完成: ${rebuilt} 个版本, 跳过: ${skipped} 个版本`);

// 2. 验证
const activeVersions = db.prepare('SELECT id, box_id FROM probability_version WHERE is_active = 1').all();
console.log('\n活跃版本候选池验证:');
activeVersions.forEach(v => {
  const version = db.prepare('SELECT snapshot_data FROM probability_version WHERE id = ?').get(v.id);
  const snapshot = JSON.parse(version.snapshot_data);
  const totalGoods = snapshot.candidate_pool.reduce((sum, p) => sum + (p.goods_ids ? p.goods_ids.length : 0), 0);
  console.log(`  版本 ${v.id} (box ${v.box_id}): ${snapshot.candidate_pool.length} 个等级, ${totalGoods} 个奖品`);
});
