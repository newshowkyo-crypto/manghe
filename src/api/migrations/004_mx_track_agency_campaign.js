/**
 * MX 二开迁移 004：追踪/裂变/活动引擎/fair 种子 12 表（任务卡 J03）
 * SQL 源稿：database/mx-migrations/track-agency-campaign.sql（本执行器逐条应用，幂等）
 * 运行：node migrations/004_mx_track_agency_campaign.js
 */
module.exports = function runMigration(db) {
  const fs = require('fs');
  const path = require('path');
  const sqlPath = path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql');
  const before = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c;
  db.exec(fs.readFileSync(sqlPath, 'utf-8'));
  const after = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c;
  return { tables_before: before, tables_after: after, created: after - before };
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const r = module.exports(getDB());
  console.log('[004_mx_track_agency_campaign]', JSON.stringify(r));
}
