/**
 * MX 二开迁移 009：Battles 对战（任务卡 K07 / M9 / 红线 15 守恒）
 * mx_battle_room：场次（status waiting|running|settled|refunded）
 * mx_battle_entry：参与（一人一场唯一；drops JSON 快照）
 * 运行：node migrations/009_mx_battle.js
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_battle_room (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id         TEXT UNIQUE NOT NULL,
    box_id          INTEGER NOT NULL,
    rounds          INTEGER NOT NULL,
    entry_fee_cents BIGINT NOT NULL,
    server_seed_id  INTEGER,
    status          TEXT DEFAULT 'waiting',
    winner_member_id INTEGER,
    commission_cents BIGINT DEFAULT 0,
    created_at      TEXT DEFAULT (datetime('now')),
    settled_at      TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS mx_battle_entry (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id    TEXT NOT NULL,
    member_id  INTEGER NOT NULL,
    client_seed TEXT NOT NULL,
    total_cents BIGINT DEFAULT 0,
    drops_json TEXT,
    UNIQUE(room_id, member_id)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_br_room ON mx_battle_entry(room_id)`);
  return ['mx_battle_room', 'mx_battle_entry'];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[009_mx_battle] applied:', applied.join(', '));
}
