const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const Database = require('better-sqlite3');
const path = require('path');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
const db = new Database(dbPath);

console.log('=== 验证 8 项字段差异修复 ===\n');

const checks = [
  { table: 'currency', field: 'sort' },
  { table: 'country_currency', field: 'status' },
  { table: 'member_level', field: 'status' },
  { table: 'member_tag', field: 'status' },
  { table: 'notice', field: 'status' },
  { table: 'red_packet', field: 'status' },
  { table: 'short_link', field: 'status' },
  { table: 'risk_alert', field: 'status' },
];

let passCount = 0;
let failCount = 0;

for (const check of checks) {
  const columns = db.prepare(`PRAGMA table_info(${check.table})`).all();
  const hasField = columns.some(c => c.name === check.field);
  console.log(`${check.table}.${check.field}: ${hasField ? '✅' : '❌'}`);
  if (hasField) passCount++; else failCount++;
}

db.close();

console.log(`\n=== 验证完成: ${passCount} PASS / ${failCount} FAIL ===`);
process.exit(failCount > 0 ? 1 : 0);
