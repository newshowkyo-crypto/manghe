// 回购测试（任务卡 J16）：防并发/品类费率/数字自洽
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const recycleLib = require('../lib/recycle');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, mx_meta TEXT)`);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.prepare('INSERT INTO member (id, status) VALUES (1, 1)').run();
  // 奖品池：digital 9200 / dropship 8500 / stock 8000 / cash_direct 9000（N06/G-28：现金直出按 9000）
  const bg = db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, mx_meta) VALUES (8009, ?, ?)');
  const pr = db.prepare('INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES (?, 1, 8009, ?, ?, 0, ?)');
  const mk = (name, meta, vb) => {
    const info = bg.run(name, meta);
    pr.run('O' + info.lastInsertRowid, info.lastInsertRowid, name, vb);
    return info.lastInsertRowid;
  };
  const d = mk('Steam $100', JSON.stringify({ odds_bps: 3000, value_cents: 10000, fulfill_type: 'digital', cashout_rate_bps: 9200 }), 10000);
  const dr = mk('Viaje Cancún', JSON.stringify({ odds_bps: 100, value_cents: 3200000, fulfill_type: 'dropship', cashout_rate_bps: 8500 }), 3200000);
  const st = mk('iPhone 17 Pro', JSON.stringify({ odds_bps: 50, value_cents: 2999900, fulfill_type: 'stock', cashout_rate_bps: 8000 }), 2999900);
  const cd = mk('Saldo SPEI MX$200', JSON.stringify({ odds_bps: 483, value_cents: 20000, fulfill_type: 'digital', cashout_rate_bps: 9000, special: 'cash_direct' }), 20000);
  return { db, ids: { d, dr, st, cd } };
}

test('品类费率正确 + 数字自洽（Σlines=prize_cash_added）', () => {
  const { db, ids } = memDb();
  const r = recycleLib.recycle(db, 1, [{ user_goods_id: ids.d }, { user_goods_id: ids.st }]);
  assert.strictEqual(r.lines[0].rate, 0.92);
  assert.strictEqual(r.lines[0].cashout, Math.floor(10000 * 0.92)); // 9200
  assert.strictEqual(r.lines[1].rate, 0.8);
  assert.strictEqual(r.lines[1].cashout, Math.floor(2999900 * 0.8)); // 2399920
  assert.strictEqual(r.prize_cash_added, r.lines.reduce((s, l) => s + l.cashout, 0));
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash, 9200 + 2399920);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 0); // 绝不混池
});

test('cash_direct 券按 0.90 回购', () => {
  const { db, ids } = memDb();
  const r = recycleLib.recycle(db, 1, [{ user_goods_id: ids.cd }]);
  assert.strictEqual(r.lines[0].rate, 0.9);
  assert.strictEqual(r.prize_cash_added, 18000);
});

test('并发回收同一物品只成功一次（Promise.all 竞态）', async () => {
  const { db, ids } = memDb();
  const results = await Promise.allSettled([
    Promise.resolve().then(() => recycleLib.recycle(db, 1, [{ user_goods_id: ids.d }])),
    Promise.resolve().then(() => recycleLib.recycle(db, 1, [{ user_goods_id: ids.d }])),
  ]);
  const ok = results.filter((r) => r.status === 'fulfilled');
  const conflict = results.filter((r) => r.status === 'rejected' && /ERR_CONCURRENT_RECYCLE/.test(String(r.reason)));
  assert.strictEqual(ok.length, 1);
  assert.strictEqual(conflict.length, 1);
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash, 9200);
  assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id=?').get(ids.d).status, 1);
});

test('prize_record 缺失/无 mx_meta 报错且不入账', () => {
  const { db } = memDb();
  assert.throws(() => recycleLib.recycle(db, 1, [{ user_goods_id: 999 }]), /404|PRIZE_NOT_FOUND/);
  const noMeta = db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES ('O9',1,8009,888,'X',0,5000)").run();
  db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name) VALUES (888, 8009, 'X')").run();
  assert.throws(() => recycleLib.recycle(db, 1, [{ user_goods_id: noMeta.lastInsertRowid }]), /MX_META_MISSING/);
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash, 0);
});

test('qrésume：报价独立于回收（quote 纯函数）', () => {
  const { db, ids } = memDb();
  const p = recycleLib.loadRecycleParams(db, ids.dr, 1);
  assert.strictEqual(recycleLib.quote(p), Math.floor(3200000 * 0.85));
});
