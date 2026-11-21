// 素材生成测试（任务卡 K12 / M20+M22）
const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const creative = require('../services/creative-templates');

function memDb() {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY, open_id TEXT, member_id INTEGER, box_id INTEGER, server_seed_id INTEGER, client_seed TEXT, nonce INTEGER, ticket INTEGER, goods_id INTEGER, created_at TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0)`);
  db.prepare('INSERT INTO member (id, mobile) VALUES (1, \'5215512345678\')').run();
  db.prepare(`INSERT INTO fair_open_record (open_id, member_id, box_id, goods_id, created_at) VALUES ('F1', 1, 8001, 1, datetime('now'))`).run();
  db.prepare(`INSERT INTO prize_record (order_no, member_id, goods_id, goods_name, value_basis) VALUES ('O1', 1, 1, 'iPhone 17 Pro', 2999900)`).run();
  return db;
}

test('三基础模板生成（SVG/分镜 JSON/轮播 JSON）', () => {
  const db = memDb();
  const t1 = creative.generate(db, 'general', 't1');
  assert.ok(t1.length >= 5);
  assert.ok(t1.every((e) => e.name.endsWith('.svg')));
  assert.ok(t1[0].data.includes('<svg'));
  const t2 = creative.generate(db, 'general', 't2');
  const story = JSON.parse(t2[0].data);
  assert.strictEqual(story.duration_s, 15);
  const t3 = creative.generate(db, 'general', 't3');
  assert.ok(t3[0].name.includes('t3_carousel'));
});

test('真流水打码填充（有数据 → 非 DEMO）', () => {
  const db = memDb();
  const copy = creative.buildCopy(db, 'general');
  assert.strictEqual(copy.demo, false);
  assert.ok(copy.head.includes('ganó MX$'));
  assert.ok(!copy.head.includes('5512345678')); // 手机号打码
});

test('BR 三场景模板（参数化）', () => {
  const db = memDb();
  for (const t of ['br_eliminated', 'br_survivor', 'br_pot']) {
    const out = creative.generate(db, 'br', t, ['300x250']);
    assert.strictEqual(out.length, 1);
    assert.ok(out[0].data.includes('Batalla Real') || out[0].data.includes('Caja Misteriosa'));
  }
  assert.throws(() => creative.generate(db, 'br', 'bad_t'), /template/);
});

test('无真实流水 → DEMO 水印（红线 C12）', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY)`);
  const copy = creative.buildCopy(db, 'general');
  assert.strictEqual(copy.demo, true);
});
