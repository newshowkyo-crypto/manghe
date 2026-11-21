/**
 * MX 二开迁移 010：Upgrade 升级器（任务卡 K08 / M9 / 红线 15 守恒审计）
 * mx_upgrade_record：全程可审计（stake/target/chance/ticket/win）
 * 运行：node migrations/010_mx_upgrade.js
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_upgrade_record (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id      TEXT UNIQUE NOT NULL,
    member_id      INTEGER NOT NULL,
    stake_prize_id INTEGER NOT NULL,
    stake_cents    BIGINT NOT NULL,
    target_bg_id   INTEGER NOT NULL,
    target_cents   BIGINT NOT NULL,
    chance_bps     INTEGER NOT NULL,
    ticket         INTEGER NOT NULL,
    win            INTEGER NOT NULL,
    server_seed_id INTEGER,
    created_at     TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_upg_member ON mx_upgrade_record(member_id)`);
  return ['mx_upgrade_record'];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[010_mx_upgrade] applied:', applied.join(', '));
}
