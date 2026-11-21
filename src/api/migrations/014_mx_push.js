/**
 * MX 二开迁移 014：推送订阅 + 追回触点（任务卡 K11 / B04+B07 / M15）
 * 运行：node migrations/014_mx_push.js
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS push_subscription (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id  INTEGER NOT NULL,
    endpoint   TEXT UNIQUE NOT NULL,
    keys_json  TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS recall_touch (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id  INTEGER NOT NULL,
    touch_no   INTEGER NOT NULL,
    channel    TEXT DEFAULT 'push',
    status     TEXT DEFAULT 'pending',
    sent_at    TEXT,
    UNIQUE(member_id, touch_no)
  )`);
  return ['push_subscription', 'recall_touch'];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[014_mx_push] applied:', applied.join(', '));
}
