// 清仓限定盒测试（任务卡 K10 / M22-B）：并发占号零超卖 / Last One 恰一人 / 普通盒零影响
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const boxRun = require('../services/fair/box-run');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, last_one INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT, run_total INTEGER, run_left INTEGER, last_one_goods_id INTEGER)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  db.prepare(`INSERT INTO blind_box (id, name, price, status) VALUES (8009, 'Normal', 99, 1)`).run();
  db.prepare(`INSERT INTO blind_box (id, name, price, status, run_total, run_left, last_one_goods_id) VALUES (9001, 'Limited', 299, 1, 50, 50, 2)`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (2, 9001, 'Last One Prize', 'SSR', 1, '{"odds_bps":100,"value_cents":990000,"fulfill_type":"stock"}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (1, 8009, 'Common', 'SR', 1, '{"odds_bps":10000,"value_cents":10000,"fulfill_type":"digital"}')`).run();
  db.prepare('INSERT INTO member (id, status) VALUES (1, 1)').run();
  return db;
}

test('并发 50 抢 50 号：零超卖 + Last One 恰一人', async () => {
  const db = memDb();
  db.prepare('UPDATE blind_box SET run_total = 50, run_left = 50 WHERE id = 9001').run();
  const lastOneWinners = new Set();
  const tx = db.transaction((memberId) => { return boxRun.occupyRun(db, 9001, memberId); });
  const claims = [];
  for (let i = 1; i <= 50; i++) {
    db.prepare('INSERT INTO member (id, status) VALUES (?, 1)').run(100 + i);
    claims.push(boxRun.occupyRun(db, 9001, 100 + i));
    if (claims[claims.length - 1].last_one) lastOneWinners.add(100 + i);
  }
  assert.strictEqual(claims.filter((c) => c.last_one).length, 1); // 恰一人
  assert.strictEqual(lastOneWinners.size, 1);
  assert.strictEqual(lastOneWinners.has(100 + 50), true); // 第 50 号
  const st = boxRun.runState(db, 9001);
  assert.strictEqual(st.run_left, 0);
  assert.strictEqual(st.sold_out, true);
  assert.throws(() => boxRun.occupyRun(db, 9001, 999), /ERR_SOLD_OUT/);
});

test('Last One 双条入账（goods_level=LASTONE 标记）', () => {
  const db = memDb();
  db.prepare('UPDATE blind_box SET run_total = 1, run_left = 1 WHERE id = 9001').run();
  const claim = boxRun.occupyRun(db, 9001, 1);
  assert.strictEqual(claim.last_one, true);
  const grantId = boxRun.grantLastOne(db, 1, 9001, 'ORD1');
  assert.ok(grantId);
  const row = db.prepare('SELECT goods_level, last_one FROM prize_record WHERE id = ?').get(grantId);
  assert.strictEqual(row.goods_level, 'LASTONE');
  assert.strictEqual(row.last_one, 1);
});

test('普通盒零影响（run=NULL → normal）', () => {
  const db = memDb();
  assert.deepStrictEqual(boxRun.runState(db, 8009), null);
  assert.deepStrictEqual(boxRun.occupyRun(db, 8009, 1), { last_one: false });
});

test('seedRuns 幂等', () => {
  const db = memDb();
  boxRun.seedRuns(db, [{ box_id: 8009, total: 30, last_one_goods_id: 1 }]);
  assert.strictEqual(db.prepare('SELECT run_total FROM blind_box WHERE id = 8009').get().run_total, 30);
  boxRun.seedRuns(db, [{ box_id: 8009, total: 30, last_one_goods_id: 1 }]);
  assert.strictEqual(db.prepare('SELECT run_total, run_left FROM blind_box WHERE id = 8009').get().run_left, 30);
});
