/**
 * LOOP-L L55：估值来源 CSV 导入（G-90a）。
 *   ①合法 https/nominal 通过；非法来源、未匹配、面值不一致拒绝（N54 既有固化处引用）；
 *   ②导入后槽位面值与 goods 估值一致（fair/recycle/shop 三处同源——打款基数与公示金额都来自槽位 value_cents，N47 语义）；
 *   ③Unicode 名称匹配；重名不唯一拒绝；重复 id 后行覆盖；部分失败报告完整。
 *   收口决策：导入前无在售盒子是合规状态（冷启动导入场景——零槽位更新）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

process.env.JWT_SECRET = 'l55-msrp-secret-16+;';
const { importSources } = require('../scripts/import-msrp-sources');

function memDb({ withSlot = true } = {}) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT, msrp_mx INTEGER, msrp_source TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(`CREATE TABLE admin_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, admin_username TEXT, action TEXT, resource TEXT, resource_id TEXT, details TEXT, ip TEXT, user_agent TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (1, 'Tarjeta Amazon 500', 10000)").run();
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (2, 'Bicicleta \"C wall君\" Trek MX', 20000)").run();
  if (withSlot) {
    db.prepare("INSERT INTO blind_box_goods (id, box_id, status, mx_meta) VALUES (11, 8001, 1, ?)")
      .run(JSON.stringify({ goods_id: 1, value_cents: 10000, odds_bps: 500, cashout_rate_bps: 9000, fulfill_type: 'digital' }));
  }
  return db;
}

test('L55 (a) 合法导入（https+nominal+Unicode 名称）→ goods 与槽位面值一致（fair/recycle/shop 同源）+ 审计', () => {
  const db = memDb();
  const s = importSources(db, '1,150.50,https://example.com/amazon\nBicicleta "C wall君" Trek MX,190,nominal\n');
  assert.strictEqual(s.matched, 2, JSON.stringify(s));
  assert.strictEqual(s.invalid, 0);
  assert.strictEqual(s.unmatched, 0);
  assert.strictEqual(s.slots_updated, 1, '在售槽位同步');
  const g1 = db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id = 1').get();
  const g2 = db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id = 2').get();
  const slot = JSON.parse(db.prepare('SELECT mx_meta AS m FROM blind_box_goods WHERE id = 11').get().m);
  assert.deepStrictEqual([g1.msrp_mx, g1.msrp_source], [15050, 'https://example.com/amazon']);
  assert.deepStrictEqual([g2.msrp_mx, g2.msrp_source], [19000, 'nominal']);
  // 三处同源：槽位 value_cents = goods 估值（打款基数与公示金额的唯一来源）
  assert.strictEqual(slot.value_cents, g1.msrp_mx);
  assert.ok(db.prepare("SELECT id FROM admin_audit_log WHERE action = 'msrp_import'").get(), '审计新增');
});

test('L55 (b) 重名不唯一拒绝（Unicode 名称重复）；唯一后成功', () => {
  const db = memDb();
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (3, 'Bicicleta \"C wall君\" Trek MX', 0)").run();
  const before = db.prepare('SELECT msrp_mx FROM goods WHERE id = 2').get().msrp_mx;
  const s = importSources(db, 'Bicicleta "C wall君" Trek MX,250,nominal\n');
  assert.strictEqual(s.unmatched, 1, '重名拒绝');
  assert.strictEqual(db.prepare('SELECT msrp_mx FROM goods WHERE id = 2').get().msrp_mx, before, '未写入');
  db.prepare('DELETE FROM goods WHERE id = 3').run();
  const s2 = importSources(db, 'Bicicleta "C wall君" Trek MX,250,nominal\n');
  assert.strictEqual(s2.matched, 1, '唯一后成功');
  assert.strictEqual(db.prepare('SELECT msrp_mx FROM goods WHERE id = 2').get().msrp_mx, 25000);
});

test('L55 (c) 重复 id 后行覆盖 + 部分失败报告完整（invalid/unmatched 计数正确）', () => {
  const db = memDb();
  const s = importSources(db, '1,300,https://example.com/x\n1,400,nominal\n99,100,nominal\n1,bad,https://ok\n');
  assert.strictEqual(db.prepare('SELECT msrp_mx FROM goods WHERE id = 1').get().msrp_mx, 40000, '后行覆盖');
  assert.strictEqual(s.matched, 2, JSON.stringify(s));
  assert.strictEqual(s.unmatched, 1, '未知 id 99');
  assert.strictEqual(s.invalid, 1, 'bad 估值非法');
});

test('L55 (d) 收口：无在售盒子（冷启动）导入合规——零槽位更新', () => {
  const db = memDb({ withSlot: false });
  const s = importSources(db, '1,100,nominal\n');
  assert.strictEqual(s.matched, 1, JSON.stringify(s));
  assert.strictEqual(s.slots_updated, 0, '无槽位——冷启动合规');
});
