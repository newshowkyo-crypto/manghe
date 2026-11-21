/**
 * MX 二开迁移 015：大逃杀 BR（任务卡 K15 / M22-A / 红线 15 守恒）
 * mx_br_room（场次）· mx_br_entry（玩家）· mx_br_round（轮次淘汰记录）
 * 运行：node migrations/015_mx_br.js
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_br_room (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id          TEXT UNIQUE NOT NULL,
    box_id           INTEGER NOT NULL,
    n_players        INTEGER NOT NULL,
    entry_fee_cents  BIGINT NOT NULL,
    pool_cents       BIGINT DEFAULT 0,
    commission_cents BIGINT DEFAULT 0,
    server_seed_id   INTEGER,
    status           TEXT DEFAULT 'enrolling',
    round            INTEGER DEFAULT 0,
    winner_member_id INTEGER,
    created_at       TEXT DEFAULT (datetime('now')),
    settled_at       TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS mx_br_entry (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id      TEXT NOT NULL,
    member_id    INTEGER NOT NULL,
    client_seed  TEXT NOT NULL,
    cum_cents    BIGINT DEFAULT 0,
    alive        INTEGER DEFAULT 1,
    drops_json   TEXT,
    UNIQUE(room_id, member_id)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS mx_br_round (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id        TEXT NOT NULL,
    round_no       INTEGER NOT NULL,
    eliminated_json TEXT,
    seed_hash      TEXT,
    created_at     TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_br_entry ON mx_br_entry(room_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_br_round ON mx_br_round(room_id)`);
  return ['mx_br_room', 'mx_br_entry', 'mx_br_round'];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[015_mx_br] applied:', applied.join(', '));
}
