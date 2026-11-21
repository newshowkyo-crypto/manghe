const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'), { readonly: true });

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
