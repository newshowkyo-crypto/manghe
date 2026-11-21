/**
 * MX 二开迁移 008：mx_shipping（任务卡 J19 / M6）
 * 实体奖品发货单（仅 MX 白名单）；轨迹状态机 queued→picked→in_transit→delivered
 * 运行：node migrations/008_mx_shipping.js
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_shipping (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    shipping_id     TEXT UNIQUE NOT NULL,
    member_id       INTEGER NOT NULL,
    prize_record_id INTEGER NOT NULL,
    address_id      INTEGER,
    carrier         TEXT DEFAULT 'estafeta',
    label_no        TEXT,
    fee             BIGINT DEFAULT 0,
    status          TEXT DEFAULT 'queued',
    created_at      TEXT DEFAULT (datetime('now')),
    updated_at      TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_mxship_member ON mx_shipping(member_id, status)`);
  return ['mx_shipping'];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[008_mx_shipping] applied:', applied.join(', '));
}
