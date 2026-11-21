// R6-P1-05: 显式配置 DB_PATH，拒绝主库
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const { getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const dbPath = getDbPath(true);
assertNotMainDb(dbPath);

// R7: 验证库身份
const RUN_ID = process.env.RUN_ID;
const identity = verifyDbIdentity(dbPath, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);
const sqlPath = path.resolve(__dirname, '../../../database/migrate-r5-p1-06-fields.sql');

const db = new Database(dbPath);
const sql = fs.readFileSync(sqlPath, 'utf-8');

console.log('执行迁移脚本...');
db.exec(sql);
console.log('✅ 迁移完成');

// 验证字段
const tables = ['currency', 'country_currency', 'member_level', 'member_tag', 'notice', 'red_packet', 'short_link', 'risk_alert'];
for (const table of tables) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  const hasStatus = columns.some(c => c.name === 'status');
  const hasSort = columns.some(c => c.name === 'sort');
  console.log(`${table}: status=${hasStatus}, sort=${hasSort}`);
}

db.close();
