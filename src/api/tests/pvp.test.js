// PVP 拆红包测试（任务卡 K09 / 红线 15 守恒）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const pvp = require('../services/fair/pvp');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  require('../migrations/009_mx_battle')(db);
  require('../migrations/021_country_price')(db); // E09：房间 country 列+定价表
  db.prepare(`INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES ('pvp-seed-01', 'h', 'active', datetime('now'))`).run();
  db.prepare(`INSERT INTO blind_box (id, name, price, status) VALUES (8009, 'Caja PVP', 99, 1)`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (1, 8009, 'Item A', 'SR', 1, '{"odds_bps":5000,"value_cents":10000,"fulfill_type":"digital","cashout_rate_bps":9200}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (2, 8009, 'Item B', 'SSR', 1, '{"odds_bps":5000,"value_cents":20000,"fulfill_type":"stock","cashout_rate_bps":8000}')`).run();
  const ins = db.prepare('INSERT INTO member (id, balance_mx, status) VALUES (?, ?, 1)');
  for (let i = 1; i <= 5; i++) ins.run(i, 50000);
  return db;
}

test('PVP 全流程：胜者拿双份（守恒=双方 drops 总价值）', () => {
  const db = memDb();
  const c = pvp.createRoom(db, 1, 8009);
  assert.strictEqual(c.entry_fee_cents, 10000);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 40000);
  const j = pvp.joinRoom(db, 2, c.room_id);
  assert.strictEqual(j.joined, true);
  const st = db.prepare('SELECT * FROM mx_battle_room WHERE room_id = ?').get(c.room_id);
  assert.strictEqual(st.status, 'settled');
  assert.ok(st.winner_member_id === 1 || st.winner_member_id === 2);
  // 守恒：胜者新增 prize 总价值 = 双方 drops 总价值（红钱 15）
  const winnerPrizes = db.prepare("SELECT COALESCE(SUM(value_basis),0) s FROM prize_record WHERE order_no LIKE ?").get('PVP-' + c.room_id + '%').s;
  const dropsSum = db.prepare('SELECT COALESCE(SUM(total_cents),0) s FROM mx_battle_entry WHERE room_id = ?').get(c.room_id).s;
  assert.strictEqual(winnerPrizes, dropsSum);
  // 输家零 prize
  const loserId = st.winner_member_id === 1 ? 2 : 1;
  const loserPrizes = db.prepare("SELECT count(*) c FROM prize_record WHERE order_no LIKE ? AND member_id = ?").get('PVP-' + c.room_id + '%', loserId).c;
  assert.strictEqual(loserPrizes, 0);
});

test('重复加入 409 / 进行中限一场', () => {
  const db = memDb();
  const c = pvp.createRoom(db, 1, 8009);
  assert.throws(() => pvp.joinRoom(db, 1, c.room_id), /ERR_ALREADY_JOINED/);
  assert.throws(() => pvp.createRoom(db, 1, 8009), /ERR_BATTLE_ACTIVE/);
});

test('超时退款：waiting>30min 原路退', () => {
  const db = memDb();
  const c = pvp.createRoom(db, 1, 8009);
  db.prepare("UPDATE mx_battle_room SET created_at = datetime('now', '-31 minutes') WHERE room_id = ?").run(c.room_id);
  // D04：捕获 wallet.credit，断言退款走专用源 game_refund（不虚增 deposit 充值口径）
  const wallet = require('../lib/wallet');
  const origCredit = wallet.credit;
  const calls = [];
  wallet.credit = (...args) => { calls.push(args); return origCredit(...args); };
  let n;
  try { n = pvp.sweepTimeout(db, 30); } finally { wallet.credit = origCredit; }
  assert.strictEqual(n, 1);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 50000); // 全额退回
  assert.strictEqual(db.prepare('SELECT status FROM mx_battle_room WHERE room_id = ?').get(c.room_id).status, 'refunded');
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0][4], 'game_refund');      // source（D04 修正：原误用 'deposit'）
  assert.strictEqual(calls[0][5], 'pvp_refund:' + c.room_id); // bizRef 保留
});
