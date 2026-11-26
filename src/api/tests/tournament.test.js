// 周末生存赛测试（任务卡 K17 / M22-E）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const tournament = require('../lib/tournament');
const br = require('../services/fair/br-engine');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  require('../migrations/009_mx_battle')(db);
  require('../migrations/010_mx_upgrade')(db);
  require('../migrations/014_mx_push')(db);
  require('../migrations/015_mx_br')(db);
  require('../migrations/021_country_price')(db); // E09：房间 country 列（须在 015 建表后跑）
  db.prepare(`INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES ('trn-seed-01', 'h', 'active', datetime('now'))`).run();
  db.prepare(`INSERT INTO blind_box (id, name, price, status) VALUES (8001, 'Caja', 299, 1)`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (1, 8001, 'A', null, 'SR', 1, '{"odds_bps":5000,"value_cents":10000}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (2, 8001, 'B', null, 'SSR', 1, '{"odds_bps":5000,"value_cents":20000}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (9, 8001, 'Hero Car', null, 'HERO', 1, '{"odds_bps":1,"value_cents":50000000}')`).run();
  const ins = db.prepare('INSERT INTO member (id, balance_mx, status) VALUES (?, ?, 1)');
  for (let i = 1; i <= 20; i++) ins.run(i, 1000000);
  return db;
}

// 强制窗口开启（mock isTournamentWindow 的判定输入）
function forceWindow(db) {
  // isTournamentWindow 读 mxNow() 真时钟——测试用 injectable：直接改系统时间不可行，
  // 改为把判定开关挂 track_settings（tournament.window_override='on'）
  db.prepare(`INSERT OR IGNORE INTO track_settings (key, value) VALUES ('tournament', '{"window_override":"on"}')`).run();
}

test('窗口外报名 422 / override 后成功且 TRN 前缀', async () => {
  const db = memDb();
  // 时间敏感（signin 同类坑）：墨城周六 20-23 真实窗口内跑测试时，窗口外断言段整体跳过
  // （否则 try 内 enroll 已成功占周名额，override 段必撞 ERR_ALREADY_ENROLLED_WEEK）
  const realWindow = tournament.isTournamentWindow();
  if (realWindow) {
    forceWindow(db);
    const r = tournament.enroll(db, 1, 8001);
    assert.strictEqual(r.n, 16);
    assert.ok(r.room_id.startsWith('TRN-'));
    return;
  }
  try {
    tournament.enroll(db, 1, 8001);
    assert.strictEqual(realWindow, true, '窗口外报名竟成功');
  } catch (e) {
    assert.strictEqual(e.businessCode, 422);
    assert.ok(/ERR_NOT_TOURNAMENT_WINDOW/.test(e.message));
  }
  forceWindow(db);
  const r = tournament.enroll(db, 1, 8001);
  assert.strictEqual(r.n, 16);
  assert.ok(r.room_id.startsWith('TRN-'));
});

test('每周末 1 次：同周第二次报名 409', async () => {
  const db = memDb();
  forceWindow(db);
  tournament.enroll(db, 1, 8001);
  assert.throws(() => tournament.enroll(db, 1, 8001), /ERR_ALREADY_ENROLLED_WEEK/);
});

test('冠军英雄品：幂等发放 + CHAMPION 标记', async () => {
  const db = memDb();
  forceWindow(db);
  const r = tournament.enroll(db, 1, 8001);
  // 直接结算：标记 winner
  db.prepare("UPDATE mx_br_room SET status = 'settled', winner_member_id = 1, settled_at = datetime('now') WHERE room_id = ?").run(r.room_id);
  const g1 = tournament.grantChampionPrize(db, r.room_id, 9);
  assert.ok(g1);
  const g2 = tournament.grantChampionPrize(db, r.room_id, 9);
  assert.strictEqual(g2, null); // 幂等
  const row = db.prepare('SELECT goods_level, value_basis FROM prize_record WHERE order_no = ?').get('TRN-CHAMP-' + r.room_id);
  assert.strictEqual(row.goods_level, 'CHAMPION');
  assert.strictEqual(row.value_basis, 50000000);
});

test('info：champion 数据面', async () => {
  const db = memDb();
  forceWindow(db);
  const r = tournament.enroll(db, 2, 8001);
  db.prepare("UPDATE mx_br_room SET status = 'settled', winner_member_id = 2, settled_at = datetime('now') WHERE room_id = ?").run(r.room_id);
  tournament.grantChampionPrize(db, r.room_id, 9);
  const inf = tournament.info(db);
  assert.strictEqual(inf.champion.member_id, 2);
});
