/**
 * R3-P1-04: 为现有概率版本补充候选池
 *
 * R6-P1-05: 显式配置 DB_PATH，拒绝主库
 *
 * 将 candidate_pool 写入 snapshot_data，绑定具体候选奖品 ID
 * 同时修复多个激活版本的问题
 *
 * 用法：
 *   DB_PATH=<隔离库> node scripts/backfill-candidate-pool.js
 */
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const { getDbPath, assertNotMainDb } = require('../lib/test-config');

const DB_PATH = getDbPath(true);
assertNotMainDb(DB_PATH);

async function main() {
  console.log('=== R3-P1-04: 补充候选池到版本快照 ===\n');

  const db = new Database(DB_PATH, { readonly: false });

  // 获取所有版本
  const versions = db.prepare('SELECT * FROM probability_version ORDER BY id').all();
  console.log(`版本总数: ${versions.length}\n`);

  let updated = 0;
  let skipped = 0;
  let errors = 0;

  for (const version of versions) {
    try {
      const snapshot = JSON.parse(version.snapshot_data);

      // 检查是否已有 candidate_pool
      if (snapshot.candidate_pool && Array.isArray(snapshot.candidate_pool)) {
        console.log(`  版本 ${version.id}: 已有 candidate_pool，跳过`);
        skipped++;
        continue;
      }

      // 构建候选池
      const pool = [];
      const odds = snapshot.odds || [];
      const boxId = snapshot.blind_box?.id || version.box_id;

      for (const levelOdds of odds) {
        const goods = db.prepare(`
          SELECT id, goods_name, goods_image, goods_level, prize_value, stock, rate, status
          FROM blind_box_goods
          WHERE box_id = ? AND odds_id = ? AND status = 1 AND rate > 0
        `).all(boxId, levelOdds.id);

        pool.push({
          odds_id: levelOdds.id,
          goods_ids: goods.map(g => g.id),
          goods: goods.map(g => ({
            id: g.id,
            goods_name: g.goods_name,
            stock: g.stock,
            rate: g.rate,
          })),
        });
      }

      snapshot.candidate_pool = pool;

      // 重新计算 hash
      const newSnapshotData = JSON.stringify(snapshot);
      const newHash = crypto.createHash('sha256').update(newSnapshotData).digest('hex');

      // 更新数据库（probability_version 没有 updated_at 列）
      db.prepare(`
        UPDATE probability_version
        SET snapshot_data = ?, snapshot_hash = ?
        WHERE id = ?
      `).run(newSnapshotData, newHash, version.id);

      console.log(`  版本 ${version.id}: ✅ 补充 ${pool.length} 个候选池`);
      updated++;
    } catch (e) {
      console.error(`  版本 ${version.id}: ❌ 错误 - ${e.message}`);
      errors++;
    }
  }

  console.log(`\n=== 结果 ===`);
  console.log(`更新: ${updated}`);
  console.log(`跳过: ${skipped}`);
  console.log(`错误: ${errors}`);

  // 修复多个激活版本
  console.log('\n=== 修复多个激活版本 ===');
  const activeVersions = db.prepare('SELECT id, odds_group_id FROM probability_version WHERE is_active = 1').all();
  const groupVersions = {};
  for (const v of activeVersions) {
    if (!groupVersions[v.odds_group_id]) groupVersions[v.odds_group_id] = [];
    groupVersions[v.odds_group_id].push(v.id);
  }

  let fixedGroups = 0;
  for (const [groupId, versionIds] of Object.entries(groupVersions)) {
    if (versionIds.length > 1) {
      console.log(`  odds_group ${groupId}: ${versionIds.length} 个激活版本 [${versionIds.join(', ')}]`);
      // 保留最新的，其他设为非激活
      const keepId = Math.max(...versionIds);
      for (const id of versionIds) {
        if (id !== keepId) {
          db.prepare('UPDATE probability_version SET is_active = 0 WHERE id = ?').run(id);
          console.log(`    -> 版本 ${id} 设为非激活`);
        }
      }
      fixedGroups++;
    }
  }
  console.log(`修复组数: ${fixedGroups}`);

  db.close();
  console.log('\n🎉 候选池补充完成');
}

main().catch(e => {
  console.error('执行失败:', e);
  process.exit(1);
});
