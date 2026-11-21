/**
 * R7 迁移：添加 redraw_count 字段到 prize_record 表
 *
 * 用途：记录重抽次数，替代 version_id 误用
 * 用法：DB_PATH=<隔离库> node scripts/migrate-r7-add-redraw-count.js
 */
const Database = require('better-sqlite3');
const { getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const DB_PATH = getDbPath(true);
const RUN_ID = process.env.RUN_ID;

assertNotMainDb(DB_PATH);
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);

const db = new Database(DB_PATH);

console.log('\n=== R7 迁移：添加 redraw_count 字段 ===\n');

// 检查字段是否已存在
const columns = db.prepare("PRAGMA table_info(prize_record)").all();
const hasRedrawCount = columns.some(c => c.name === 'redraw_count');

if (hasRedrawCount) {
  console.log('✅ redraw_count 字段已存在，跳过迁移');
} else {
  console.log('添加 redraw_count 字段...');
  db.exec('ALTER TABLE prize_record ADD COLUMN redraw_count INTEGER DEFAULT 0');
  console.log('✅ redraw_count 字段已添加');
  
  // 验证
  const newColumns = db.prepare("PRAGMA table_info(prize_record)").all();
  const newHasRedrawCount = newColumns.some(c => c.name === 'redraw_count');
  if (newHasRedrawCount) {
    console.log('✅ 验证通过：redraw_count 字段存在');
  } else {
    console.error('❌ 验证失败：redraw_count 字段不存在');
    process.exit(1);
  }
}

db.close();
console.log('\n✅ R7 迁移完成');
