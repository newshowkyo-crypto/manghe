// 创建隔离测试数据库
const { createTestDb, TEST_DB_PATH, cleanupTestDb } = require('../lib/test-db');
const Database = require('better-sqlite3');
// G-90 说明：本文件的库路径由 lib/test-db 的隔离生成器产出（tests/fixtures/run-*/），不经环境变量缺省链。

console.log('=== 创建隔离测试数据库 ===\n');

// 清理旧测试库
cleanupTestDb();

// 创建新测试库
createTestDb({ force: true });
console.log(`测试数据库: ${TEST_DB_PATH}\n`);

// 验证
const db = new Database(TEST_DB_PATH);
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
console.log(`表数量: ${tables.length}`);

const memberCount = db.prepare('SELECT COUNT(*) c FROM member').get();
console.log(`会员数量: ${memberCount.c}`);

const boxCount = db.prepare('SELECT COUNT(*) c FROM blind_box').get();
console.log(`盲盒数量: ${boxCount.c}`);

db.close();
console.log('\n✅ 测试数据库创建成功');
