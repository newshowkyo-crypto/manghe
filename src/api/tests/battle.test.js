// Battles 测试（任务卡 K07）：冻结向量 / 守恒 / 并发防重 / 余额不足
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const battle = require('../services/fair/battle');
const svc = require('../services/fair/battle-service');
const wallet = require('../lib/wallet');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  require('../migrations/009_mx_battle')(db);
  require('../migrations/021_country_price')(db); // E09：房间 country 列+定价表
  db.prepare(`INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES ('battle-seed-01', 'h', 'active', datetime('now'))`).run();
  db.prepare(`INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8001, 'Caja Gamer', 299, 1, '{"mx":{"price_cents":10000}}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (1, 8001, 'Item A', 'SR', 1, '{"odds_bps":5000,"value_cents":10000,"fulfill_type":"digital","cashout_rate_bps":9200}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (2, 8001, 'Item B', 'SSR', 1, '{"odds_bps":5000,"value_cents":20000,"fulfill_type":"stock","cashout_rate_bps":8000}')`).run();
  db.prepare('INSERT INTO member (id, balance_mx, status) VALUES (1, 100000, 1)').run();
  db.prepare('INSERT INTO member (id, balance_mx, status) VALUES (2, 100000, 1)').run();
  db.prepare('INSERT INTO member (id, balance_mx, status) VALUES (3, 10000, 1)').run();
  return db;
}

test('simulateBattle 冻结向量（逐 drop）', () => {
  const r = battle.simulateBattle({
    serverSeed: 'battle-seed-01',
    players: [{ id: 'P1', clientSeed: 'battle-client-1' }, { id: 'P2', clientSeed: 'battle-client-2' }],
    rounds: 3,
    table: { id: 'x', version: 1, createdAt: '', note: '', items: [
      { id: 'a', name: 'A', rarity: 'c', weight: 1, valueUsd: 10 },
      { id: 'b', name: 'B', rarity: 'c', weight: 1, valueUsd: 20 } ] },
  });
  const dv = (p, rd) => r.drops.find((d) => d.playerId === p && d.round === rd);
  assert.strictEqual(dv('P1', 1).ticket, 95149702);
  assert.strictEqual(dv('P1', 1).itemId, 'b');
  assert.strictEqual(dv('P2', 3).ticket, 99323939);
  assert.strictEqual(dv('P2', 3).itemId, 'b');
  assert.deepStrictEqual(r.totals, { P1: 40, P2: 50 });
  assert.strictEqual(r.standardWinner, 'P2');
});

test('全流程：建房→加入→结算，胜者获双方物品（守恒）', () => {
  const db = memDb();
  const c = svc.createRoom(db, 1, 8001, 3);
  const j = svc.joinRoom(db, 2, c.room_id);
  assert.strictEqual(j.started, true);
  const st = svc.roomState(db, c.room_id);
  assert.strictEqual(st.status, 'settled');
  // 入场扣款：双方各 30000（10000×3）
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id = 1').get().balance_mx, 70000);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id = 2').get().balance_mx, 70000);
  // 守恒：新增 prize_record 总价值 = 双方 drops 总和 = Σtotal_cents
  const prizeSum = db.prepare(`SELECT COALESCE(SUM(pr.value_basis),0) s FROM prize_record pr WHERE pr.order_no LIKE 'BT-%'`).get().s;
  const dropsSum = st.entries.reduce((s, e) => s + e.total_cents, 0);
  assert.strictEqual(prizeSum, dropsSum);
  // 平台零抽成：prize_record 总价值 = 双方入场费（drops 期望=盒 EV≈入场价，此处按实际 drops 断言）
  assert.strictEqual(st.winner_member_id > 0, true);
});

test('重复加入 409 / 房满 422 / 第三人 422', () => {
  const db = memDb();
  const c = svc.createRoom(db, 1, 8001, 1);
  assert.throws(() => svc.joinRoom(db, 1, c.room_id), /ERR_ALREADY_JOINED/);
  svc.joinRoom(db, 2, c.room_id); // 满员自动结算
  assert.throws(() => svc.joinRoom(db, 3, c.room_id), /ERR_ROOM_NOT_JOINABLE/);
});

test('余额不足 422（入场扣款）', () => {
  const db = memDb();
  assert.throws(() => svc.createRoom(db, 3, 8001, 3), /ERR_INSUFFICIENT_BALANCE/);
});

test('进行中限一场 422', () => {
  const db = memDb();
  const c = svc.createRoom(db, 1, 8001, 1);
  assert.throws(() => svc.createRoom(db, 1, 8001, 1), /ERR_BATTLE_ACTIVE/);
  void c;
});
