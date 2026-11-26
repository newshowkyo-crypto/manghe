// BR 大逃杀测试（任务卡 K15 / M22-A / 红线 15 守恒多场模拟）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const br = require('../services/fair/br-engine');

function memDb(seed) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, last_one INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  require('../migrations/009_mx_battle')(db);
  require('../migrations/010_mx_upgrade')(db);
  require('../migrations/014_mx_push')(db);
  require('../migrations/015_mx_br')(db);
  require('../migrations/021_country_price')(db); // E09：房间 country 列+定价表
  db.prepare(`INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES (?, 'h', 'active', datetime('now'))`).run(seed || 'br-seed-01');
  db.prepare(`INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8001, 'Caja Gamer', 299, 1, '{"mx":{"price_cents":10000}}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (1, 8001, 'A', null, 'SR', 1, '{"odds_bps":5000,"value_cents":10000,"fulfill_type":"digital","cashout_rate_bps":9200}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (2, 8001, 'B', null, 'SSR', 1, '{"odds_bps":5000,"value_cents":20000,"fulfill_type":"stock","cashout_rate_bps":8000}')`).run();
  const ins = db.prepare('INSERT INTO member (id, balance_mx, status) VALUES (?, ?, 1)');
  for (let i = 1; i <= 70; i++) ins.run(i, 1000000);
  return db;
}

function playToSettled(db, roomId) {
  let last = null;
  let guard = 0;
  while (guard++ < 12) {
    const st = db.prepare('SELECT status FROM mx_br_room WHERE room_id = ?').get(roomId);
    if (st.status === 'settled') break;
    last = br.playRound(db, roomId);
  }
  return last;
}

test('8人档全流程：缩圈8→4→2→1 + 幸存者池×85%（守恒）', () => {
  const db = memDb('br-sim-8');
  const c = br.createRoom(db, 1, 8001, 8);
  for (let m = 2; m <= 8; m++) br.joinRoom(db, m, c.room_id);
  const room = db.prepare('SELECT * FROM mx_br_room WHERE room_id = ?').get(c.room_id);
  assert.strictEqual(room.status, 'running');
  assert.strictEqual(room.pool_cents, 8 * 10000);
  const last = playToSettled(db, c.room_id);
  assert.strictEqual(last.finished, true);
  const st = br.state(db, c.room_id);
  assert.strictEqual(st.status, 'settled');
  assert.strictEqual(st.round, 3);
  const elimValue = db.prepare(`SELECT COALESCE(SUM(cum_cents),0) s FROM mx_br_entry WHERE room_id = ? AND alive = 0`).get(c.room_id).s;
  const winnerId = st.winner_member_id;
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id = ?').get(winnerId).prize_cash, Math.floor(elimValue * 0.85));
  assert.strictEqual(db.prepare('SELECT commission_cents FROM mx_br_room WHERE room_id = ?').get(c.room_id).commission_cents, 12000);
});

test('多场随机模拟（20场）守恒：每场 pool_net = elim×0.85', () => {
  for (let sim = 1; sim <= 20; sim++) {
    const db = memDb('br-rnd-' + sim);
    const c = br.createRoom(db, 1, 8001, 8);
    for (let m = 2; m <= 8; m++) br.joinRoom(db, m, c.room_id);
    playToSettled(db, c.room_id);
    const elimValue = db.prepare(`SELECT COALESCE(SUM(cum_cents),0) s FROM mx_br_entry WHERE room_id = ? AND alive = 0`).get(c.room_id).s;
    const winnerId = db.prepare('SELECT winner_member_id FROM mx_br_room WHERE room_id = ?').get(c.room_id).winner_member_id;
    const poolNet = db.prepare('SELECT prize_cash FROM member WHERE id = ?').get(winnerId).prize_cash;
    assert.strictEqual(poolNet, Math.floor(elimValue * 0.85), 'sim ' + sim + ' 守恒失败');
    const comm = db.prepare('SELECT commission_cents FROM mx_br_room WHERE room_id = ?').get(c.room_id).commission_cents;
    assert.strictEqual(comm, 12000);
  }
});

test('限2场 + 未满自动解散退款', () => {
  const db = memDb();
  br.createRoom(db, 1, 8001, 8);
  const c2 = br.createRoom(db, 1, 8001, 8);
  assert.throws(() => br.createRoom(db, 1, 8001, 8), /ERR_BR_LIMIT/);
  db.prepare("UPDATE mx_br_room SET created_at = datetime('now', '-31 minutes') WHERE room_id = ?").run(c2.room_id);
  // D04：捕获 wallet.credit，断言解散退款走 game_refund（不虚增 deposit 充值口径）
  const wallet = require('../lib/wallet');
  const origCredit = wallet.credit;
  const calls = [];
  wallet.credit = (...args) => { calls.push(args); return origCredit(...args); };
  let n;
  try { n = br.sweepTimeout(db, 30); } finally { wallet.credit = origCredit; }
  assert.strictEqual(n, 1);
  assert.strictEqual(db.prepare("SELECT status FROM mx_br_room WHERE room_id = ?").get(c2.room_id).status, 'refunded');
  assert.ok(calls.length >= 1, '解散退款应向创建者退入场费');
  for (const call of calls) {
    assert.strictEqual(call[4], 'game_refund'); // source（D04 修正：原误用 'deposit'）
    assert.strictEqual(call[5], 'br_refund:' + c2.room_id); // bizRef 保留
  }
  const c3 = br.createRoom(db, 1, 8001, 8);
  assert.ok(c3.room_id);
});

test('确定性重放：同 server_seed + 同 client_seeds → 同淘汰序列', () => {
  // 第一局：随机 client seeds，捕获
  const db1 = memDb('br-det-seed');
  const c1 = br.createRoom(db1, 1, 8001, 8);
  for (let m = 2; m <= 8; m++) br.joinRoom(db1, m, c1.room_id);
  const seeds = {};
  for (let m = 1; m <= 8; m++) seeds[m] = db1.prepare('SELECT client_seed FROM mx_br_entry WHERE room_id = ? AND member_id = ?').get(c1.room_id, m).client_seed;
  let elim1 = [];
  let guard = 0;
  while (guard++ < 12) {
    const st = db1.prepare('SELECT status FROM mx_br_room WHERE room_id = ?').get(c1.room_id);
    if (st.status === 'settled') break;
    elim1 = br.playRound(db1, c1.room_id).eliminated;
  }
  // 第二局：同 server_seed + 回放 client_seeds
  const db2 = memDb('br-det-seed');
  const c2 = br.createRoom(db2, 1, 8001, 8);
  for (let m = 2; m <= 8; m++) br.joinRoom(db2, m, c2.room_id);
  for (let m = 1; m <= 8; m++) db2.prepare('UPDATE mx_br_entry SET client_seed = ? WHERE room_id = ? AND member_id = ?').run(seeds[m], c2.room_id, m);
  let elim2 = [];
  guard = 0;
  while (guard++ < 12) {
    const st = db2.prepare('SELECT status FROM mx_br_room WHERE room_id = ?').get(c2.room_id);
    if (st.status === 'settled') break;
    elim2 = br.playRound(db2, c2.room_id).eliminated;
  }
  assert.deepStrictEqual(elim2, elim1); // 确定性：同输入同输出（provably fair 复算语义）
});

test('D02 原子性：dup join 409 时余额不变；create/join 三写可见性一致', () => {
  const db = memDb('br-d02');
  const c = br.createRoom(db, 1, 8001, 8);
  // createRoom 三写同事务：扣款/建房/占号可见性一致
  const bal1 = db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx;
  assert.strictEqual(bal1, 1000000 - 10000); // 只扣一次报名费
  assert.strictEqual(db.prepare('SELECT pool_cents FROM mx_br_room WHERE room_id=?').get(c.room_id).pool_cents, 10000);
  assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_br_entry WHERE room_id=?').get(c.room_id).c, 1);
  // 正常 join
  br.joinRoom(db, 2, c.room_id);
  const bal2 = db.prepare('SELECT balance_mx FROM member WHERE id=2').get().balance_mx;
  assert.strictEqual(bal2, 1000000 - 10000);
  // dup join 抛 409 且余额/占号数/池不变（事务回滚语义）
  assert.throws(() => br.joinRoom(db, 2, c.room_id), (e) => e.businessCode === 409);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=2').get().balance_mx, bal2);
  assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_br_entry WHERE room_id=? AND member_id=2').get(c.room_id).c, 1);
  assert.strictEqual(db.prepare('SELECT pool_cents FROM mx_br_room WHERE room_id=?').get(c.room_id).pool_cents, 20000);
});
