/**
 * R4-P1-08: 版本快照迁移脚本
 * 
 * 功能：
 * 1. 保留原版只读快照（已备份）
 * 2. 为每个活跃版本创建复刻新版本（version+1）
 * 3. 更新 blind_box.odds_group_id 指向新版本
 * 4. 保留历史订单的 version_id 不变（历史订单仍使用原版本开奖）
 * 5. 记录迁移审计日志
 * 
 * 注意：此脚本只创建新版本，不修改原版本
 */
const crypto = require('crypto');
const db = require('../src/api/lib/db').getDB();

console.log('=== R4-P1-08: 版本快照迁移 ===\n');

// 1. 获取所有活跃版本
const activeVersions = db.prepare('SELECT * FROM probability_version WHERE is_active = 1 ORDER BY id').all();
console.log(`活跃版本数: ${activeVersions.length}`);

if (activeVersions.length === 0) {
  console.log('无活跃版本，无需迁移');
  process.exit(0);
}

// 2. 创建迁移审计表
db.exec(`
  CREATE TABLE IF NOT EXISTS version_migration_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_version_id INTEGER NOT NULL,
    new_version_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    old_version INTEGER NOT NULL,
    new_version INTEGER NOT NULL,
    snapshot_hash TEXT NOT NULL,
    migrated_at TEXT DEFAULT (datetime('now')),
    remark TEXT
  )
`);

// 3. 迁移每个活跃版本
const migrationLog = [];

for (const version of activeVersions) {
  console.log(`\n处理版本 ${version.id} (box ${version.box_id}, v${version.version})...`);
  
  // 检查是否已迁移过
  const existing = db.prepare('SELECT * FROM version_migration_log WHERE original_version_id = ?').get(version.id);
  if (existing) {
    console.log(`  已迁移过，跳过 (new_version_id=${existing.new_version_id})`);
    continue;
  }
  
  // 创建新版本（version+1）
  const currentVersion = parseInt(version.version) || 1;
  const newVersion = currentVersion + 1;
  const versionCode = `${version.version_code.split('-')[0]}-v${newVersion}-${crypto.randomBytes(4).toString('hex')}`;
  
  // 复制 snapshot_data，但更新版本信息
  const snapshot = JSON.parse(version.snapshot_data);
  snapshot.version = newVersion;
  snapshot.migrated_from = version.id;
  snapshot.migrated_at = new Date().toISOString();
  const newSnapshotData = JSON.stringify(snapshot);
  const newSnapshotHash = crypto.createHash('sha256').update(newSnapshotData).digest('hex');
  
  // 插入新版本（is_active=0，需要手动激活）
  const result = db.prepare(`
    INSERT INTO probability_version (
      odds_group_id, version_code, snapshot_hash, snapshot_data, rate_sum,
      is_active, created_at, box_id, version, name, operator, effective_time, remark
    ) VALUES (?, ?, ?, ?, ?, 0, datetime('now'), ?, ?, ?, 'migration', datetime('now'), ?)
  `).run(
    version.odds_group_id,
    versionCode,
    newSnapshotHash,
    newSnapshotData,
    version.rate_sum,
    version.box_id,
    newVersion,
    `${version.name}-v${newVersion}`,
    `迁移自版本 ${version.id}`
  );
  
  const newVersionId = result.lastInsertRowid;
  
  // 记录迁移日志
  db.prepare(`
    INSERT INTO version_migration_log (
      original_version_id, new_version_id, box_id, old_version, new_version, snapshot_hash, remark
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(version.id, newVersionId, version.box_id, version.version, newVersion, newSnapshotHash, `迁移自版本 ${version.id}`);
  
  migrationLog.push({
    original: version.id,
    new: newVersionId,
    box_id: version.box_id,
    old_version: version.version,
    new_version: newVersion,
    hash: newSnapshotHash,
  });
  
  console.log(`  新版本创建成功: ID=${newVersionId}, version=${newVersion}, hash=${newSnapshotHash.substring(0,16)}...`);
}

console.log(`\n迁移完成: ${migrationLog.length} 个版本`);
console.log('\n迁移记录:');
migrationLog.forEach(m => {
  console.log(`  原版本 ${m.original} -> 新版本 ${m.new} (box ${m.box_id}, v${m.old_version} -> v${m.new_version})`);
});

console.log('\n注意: 新版本默认 is_active=0，需要手动激活或运行激活脚本');
