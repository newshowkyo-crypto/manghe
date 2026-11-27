const Database = require('better-sqlite3');
const path = require('path');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(path.resolve(process.env.DB_PATH || process.env.MX_DB_PATH), { readonly: true });

console.log('=== 审计日志敏感数据检查 ===\n');

const logs = db.prepare('SELECT * FROM admin_audit_log ORDER BY id DESC LIMIT 10').all();

for (const log of logs) {
  console.log(`ID: ${log.id}`);
  console.log(`  Action: ${log.action}`);
  console.log(`  Target: ${log.target}`);
  console.log(`  Data: ${log.data || 'null'}`);
  console.log(`  Created: ${log.created_at}`);
  
  // 检查敏感字段
  const content = JSON.stringify(log);
  const sensitiveFields = ['password', 'secret', 'token', 'key', 'credential'];
  const found = sensitiveFields.filter(f => content.toLowerCase().includes(f));
  if (found.length > 0) {
    console.log(`  ⚠️ 包含敏感字段: ${found.join(', ')}`);
  }
  console.log('');
}

db.close();
