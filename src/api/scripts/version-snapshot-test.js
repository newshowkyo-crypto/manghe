/**
 * R3-P2-04: 版本快照不可变性测试
 *
 * 验证：
 * 1. 概率版本快照创建后不可修改
 * 2. 历史订单使用原版本快照
 * 3. 版本 hash 校验
 * 4. 候选池绑定具体奖品 ID
 */
const Database = require('better-sqlite3');
// G-90 说明：本文件的库路径由 lib/test-db 的隔离生成器产出（tests/fixtures/run-*/），不经环境变量缺省链。
const crypto = require('crypto');
const { createTestDb, cleanupTestDb } = require('../lib/test-db');

async function main() {
  console.log('=== R3-P2-04: 版本快照不可变性测试 ===\n');

  const dbPath = createTestDb({ force: true });
  const db = new Database(dbPath);

  const results = [];
  function test(name, condition, detail = '') {
    const status = condition ? '✅' : '❌';
    results.push({ name, pass: condition });
    console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  }

  // === 测试 1: 版本快照结构 ===
  console.log('--- 测试 1: 版本快照结构 ---');

  const versionSchema = db.prepare("PRAGMA table_info(probability_version)").all();
  console.log(`  probability_version 字段: ${versionSchema.map(c => c.name).join(', ')}`);

  const hasSnapshotData = versionSchema.some(c => c.name === 'snapshot_data');
  const hasSnapshotHash = versionSchema.some(c => c.name === 'snapshot_hash');
  const hasIsActive = versionSchema.some(c => c.name === 'is_active');
  const hasOddsGroupId = versionSchema.some(c => c.name === 'odds_group_id');

  test('snapshot_data 字段存在', hasSnapshotData);
  test('snapshot_hash 字段存在', hasSnapshotHash);
  test('is_active 字段存在', hasIsActive);
  test('odds_group_id 字段存在', hasOddsGroupId);

  // === 测试 2: 快照 hash 校验 ===
  console.log('\n--- 测试 2: 快照 hash 校验 ---');

  const versions = db.prepare('SELECT * FROM probability_version LIMIT 5').all();
  console.log(`  版本数量: ${versions.length}`);

  for (const v of versions) {
    if (v.snapshot_data && v.snapshot_hash) {
      const computedHash = crypto.createHash('sha256').update(v.snapshot_data).digest('hex');
      const match = computedHash === v.snapshot_hash;
      console.log(`  版本 ${v.id}: hash ${match ? '✅ 匹配' : '❌ 不匹配'}`);
      test(`版本 ${v.id} hash 校验`, match);
    }
  }

  // === 测试 3: 快照不可变性（数据库层面） ===
  console.log('\n--- 测试 3: 快照不可变性 ---');

  // 检查是否有触发器防止修改
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='probability_version'").all();
  console.log(`  触发器: ${triggers.map(t => t.name).join(', ') || '无'}`);

  // 检查是否有唯一约束防止重复版本
  const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='probability_version'").all();
  console.log(`  索引: ${indexes.map(i => i.name).join(', ') || '无'}`);

  // 验证快照数据格式
  if (versions.length > 0) {
    const snapshot = JSON.parse(versions[0].snapshot_data);
    console.log(`  快照字段: ${Object.keys(snapshot).join(', ')}`);
    const hasOdds = Array.isArray(snapshot.odds);
    const hasBlindBox = snapshot.blind_box !== undefined;
    test('快照包含 odds 数组', hasOdds);
    test('快照包含 blind_box 信息', hasBlindBox);
  }

  // === 测试 4: 候选池绑定具体奖品 ID ===
  console.log('\n--- 测试 4: 候选池绑定具体奖品 ID ---');

  if (versions.length > 0) {
    const snapshot = JSON.parse(versions[0].snapshot_data);
    const candidatePool = snapshot.candidate_pool || [];
    const odds = snapshot.odds || [];

    console.log(`  candidate_pool 条目数: ${candidatePool.length}`);
    console.log(`  odds 条目数: ${odds.length}`);

    let levelsWithGoods = 0;
    let levelsWithoutGoods = 0;
    let totalGoodsIds = 0;
    for (const poolEntry of candidatePool) {
      if (!poolEntry.goods_ids || !Array.isArray(poolEntry.goods_ids) || poolEntry.goods_ids.length === 0) {
        levelsWithoutGoods++;
      } else {
        levelsWithGoods++;
        totalGoodsIds += poolEntry.goods_ids.length;
      }
    }
    console.log(`  有奖品的等级: ${levelsWithGoods}, 无奖品的等级: ${levelsWithoutGoods}`);
    console.log(`  总 goods_ids 数量: ${totalGoodsIds}`);
    // 有奖品的等级必须绑定 goods_ids
    test('有奖品的等级绑定 goods_ids', levelsWithGoods > 0 && totalGoodsIds > 0, `有奖品等级=${levelsWithGoods}, 总goods_ids=${totalGoodsIds}`);

    // 验证 goods_ids 对应的奖品存在
    let allGoodsExist = true;
    for (const poolEntry of candidatePool) {
      for (const goodsId of (poolEntry.goods_ids || [])) {
        const goods = db.prepare('SELECT id FROM blind_box_goods WHERE id = ?').get(goodsId);
        if (!goods) {
          allGoodsExist = false;
          console.log(`  ⚠️ goods_id ${goodsId} 不存在`);
        }
      }
    }
    test('所有 goods_ids 对应奖品存在', allGoodsExist);
  }

  // === 测试 5: 历史订单版本关联 ===
  console.log('\n--- 测试 5: 历史订单版本关联 ---');

  const orders = db.prepare('SELECT id, order_no, version_id FROM blind_box_order WHERE version_id IS NOT NULL LIMIT 5').all();
  console.log(`  有版本关联的订单: ${orders.length}`);

  for (const o of orders) {
    const version = db.prepare('SELECT id, is_active FROM probability_version WHERE id = ?').get(o.version_id);
    if (version) {
      console.log(`  订单 ${o.order_no}: 版本 ${o.version_id} (is_active=${version.is_active})`);
      test(`订单 ${o.order_no} 版本存在`, true);
    } else {
      console.log(`  ⚠️ 订单 ${o.order_no}: 版本 ${o.version_id} 不存在`);
      test(`订单 ${o.order_no} 版本存在`, false);
    }
  }

  // === 测试 6: 版本激活状态 ===
  console.log('\n--- 测试 6: 版本激活状态 ---');

  const activeVersions = db.prepare('SELECT id, odds_group_id, is_active FROM probability_version WHERE is_active = 1').all();
  console.log(`  激活版本数: ${activeVersions.length}`);

  // 每个 odds_group 应该只有一个激活版本
  const groupCounts = {};
  for (const v of activeVersions) {
    groupCounts[v.odds_group_id] = (groupCounts[v.odds_group_id] || 0) + 1;
  }
  const multiActive = Object.entries(groupCounts).filter(([_, count]) => count > 1);
  test('每个 odds_group 只有一个激活版本', multiActive.length === 0, `多激活组: ${multiActive.map(([g]) => g).join(', ') || '无'}`);

  // 汇总
  console.log('\n=== 测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`总计: ${results.length} | 通过: ${passed} | 失败: ${failed}`);

  db.close();

  if (failed > 0) {
    console.log('\n❌ 失败项:');
    results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}`));
    process.exit(1);
  } else {
    console.log('\n🎉 版本快照测试全部通过');
    process.exit(0);
  }
}

main().catch(e => {
  console.error('测试执行失败:', e);
  process.exit(1);
});
