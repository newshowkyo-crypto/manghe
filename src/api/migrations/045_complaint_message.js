/**
 * 045：complaint_message（意见反馈 / 投诉的消息表）
 *
 * /admin/complaint/process（后台回复）与 /api/complaint_api/send_message 都往这张表写，
 * 后台通用表清单也列了它，但 schema.sql 与既有迁移都没有建表：后台带回复处理反馈时
 * INSERT 报「no such table」→ 整个请求 500，而此前的 UPDATE 已经落库（回复其实存下了，
 * 操作员却看到失败）。本迁移补建表；可重复执行。
 *
 * 直接运行块（G-06）：必须显式指定 MX_DB_PATH，不设默认值。
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS complaint_message (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_id  INTEGER,
    member_id     INTEGER,
    content       TEXT,
    created_at    TEXT DEFAULT (datetime('now'))
  )`);
  return { ok: true, table: 'complaint_message' };
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-06：迁移不得设默认库路径）');
    process.exitCode = 2;
  } else {
    const { getDB } = require('../lib/db');
    const r = module.exports(getDB());
    console.log('[045_complaint_message] applied:', JSON.stringify(r));
  }
}
