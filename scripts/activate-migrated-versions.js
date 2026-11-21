/**
 * R4-P1-08: 激活迁移后的版本
 * 
 * 功能：
 * 1. 将 blind_box.odds_group_id 指向新版本
 * 2. 激活新版本（is_active=1）
 * 3. 停用原版本（is_active=0）
 * 4. 保留历史订单的 version_id 不变
 * 
 * 注意：此脚本会修改 blind_box 表的 odds_group_id
 */
const db = require('../src/api/lib/db').getDB();

console.log('=== R4-P1-08: 激活迁移版本 ===\n');

// 1. 获取迁移日志
const migrations = db.prepare('SELECT * FROM version_migration_log ORDER BY id').all();
console.log(`迁移记录数: ${migrations.length}`);

if (migrations.length === 0) {
  console.log('无迁移记录，请先运行 migrate-version-snapshot.js');
  process.exit(1);
}

// 2. 激活新版本并停用原版本
for (const m of migrations) {
  console.log(`\n处理迁移: 原版本 ${m.original_version_id} -> 新版本 ${m.new_version_id} (box ${m.box_id})`);
  
  // 检查新版本是否存在
  const newVersion = db.prepare('SELECT * FROM probability_version WHERE id = ?').get(m.new_version_id);
  if (!newVersion) {
    console.log(`  错误: 新版本 ${m.new_version_id} 不存在`);
    continue;
  }
  
  // 激活新版本
  db.prepare("UPDATE probability_version SET is_active = 1, effective_time = datetime('now') WHERE id = ?").run(m.new_version_id);
  console.log(`  新版本 ${m.new_version_id} 已激活`);
  
  // 停用原版本
  db.prepare('UPDATE probability_version SET is_active = 0 WHERE id = ?').run(m.original_version_id);
  console.log(`  原版本 ${m.original_version_id} 已停用`);
  
  // 更新 blind_box 的 odds_group_id（指向新版本的 odds_group_id）
  // 注意：如果原版本和新版本的 odds_group_id 相同，则不需要更新
  const box = db.prepare('SELECT id, odds_group_id FROM blind_box WHERE id = ?').get(m.box_id);
  if (box && box.odds_group_id === m.original_version_id) {
    db.prepare('UPDATE blind_box SET odds_group_id = ? WHERE id = ?').run(m.new_version_id, m.box_id);
    console.log(`  blind_box ${m.box_id} 的 odds_group_id 已更新为 ${m.new_version_id}`);
  } else if (box) {
    console.log(`  blind_box ${m.box_id} 的 odds_group_id 已是 ${box.odds_group_id}，无需更新`);
  } else {
    console.log(`  警告: blind_box ${m.box_id} 不存在`);
  }
}

console.log('\n激活完成');

// 3. 验证
const activeVersions = db.prepare('SELECT id, box_id, version, is_active FROM probability_version WHERE is_active = 1 ORDER BY id').all();
console.log('\n当前活跃版本:');
activeVersions.forEach(v => {
  console.log(`  ID: ${v.id}, box: ${v.box_id}, version: ${v.version}`);
});

console.log('\n注意: 历史订单的 version_id 保持不变，仍使用原版本快照开奖');
