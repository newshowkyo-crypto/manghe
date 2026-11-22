// L07：数字码导入工具 + 生产只发真实码测试
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const digital = require('../lib/digital-code');
const { importCodes } = require('../scripts/import-digital-codes');

const ENV_KEYS = ['NODE_ENV', 'ALLOW_MOCK_IN_PROD'];
let saved = {};
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; });
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, name TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  require('../migrations/003_mx_funds_prizes')(db); // digital_code 表
  db.prepare("INSERT INTO blind_box_goods (id, name, status, mx_meta) VALUES (501, 'Steam 50', 1, '{\"fulfill_type\":\"digital\"}')").run();
  return db;
}

test('importCodes：header/无 header 均可导入；realStock 只数真实码', () => {
  const db = memDb();
  const csv = 'goods_id,vendor,code\n501,acme,AC-001\n501,acme,AC-002';
  const s1 = importCodes(db, csv);
  assert.deepStrictEqual({ inserted: s1.inserted, dup: s1.dup, bad: s1.bad_rows }, { inserted: 2, dup: 0, bad: 0 });
  const s2 = importCodes(db, '501,acme,AC-003'); // 无 header（首行不含 goods_id）
  assert.strictEqual(s2.inserted, 1);
  const stock = digital.realStock(db);
  assert.strictEqual(stock[501], 3);
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (501, 'seed_pool', 'MX-SEED-0001', 'available')").run();
  assert.strictEqual(digital.realStock(db)[501], 3); // seed_pool 不计
});

test('importCodes：幂等（重复跑 dup），goods 不存在计 bad_rows，dry-run 不落库', () => {
  const db = memDb();
  const csv = 'goods_id,vendor,code\n501,acme,AC-100\n501,acme,AC-101\n999,acme,AC-BAD';
  assert.strictEqual(importCodes(db, csv).inserted, 2);
  const again = importCodes(db, csv);
  assert.strictEqual(again.inserted, 0);
  assert.strictEqual(again.dup, 2);
  assert.strictEqual(again.bad_rows, 1);
  const dry = memDb();
  dry.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (501, 'acme', 'D-001', 'available')").run();
  const s = importCodes(dry, 'goods_id,vendor,code\n501,acme,D-001\n501,acme,D-002', { dryRun: true });
  assert.strictEqual(s.inserted, 1); // D-002 会插
  assert.strictEqual(s.dup, 1);      // D-001 已存在
  assert.strictEqual(dry.prepare("SELECT count(*) c FROM digital_code WHERE vendor='acme'").get().c, 1); // 未落库
});

test('importCodes：vendor=seed_pool 直接拒绝（假码禁止入库）', () => {
  const db = memDb();
  assert.throws(() => importCodes(db, 'goods_id,vendor,code\n501,seed_pool,MX-FAKE-0001'), /ERR_SEED_VENDOR_FORBIDDEN/);
  assert.strictEqual(db.prepare('SELECT count(*) c FROM digital_code').get().c, 0);
});

test('issue 生产只发真实码；真实码耗尽 ERR_CODE_POOL_EMPTY；非生产 seed_pool 零回归', () => {
  const db = memDb();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (501, 'seed_pool', 'MX-SEED-0002', 'available')").run();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (501, 'acme', 'AC-REAL-1', 'available')").run();
  // 生产：跳过 seed_pool 发真实码
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  const c1 = digital.issue(db, 501, 1, 9001);
  assert.strictEqual(c1.vendor, 'acme');
  assert.strictEqual(c1.status, 'issued');
  assert.throws(() => digital.issue(db, 501, 1, 9002), /ERR_CODE_POOL_EMPTY/); // 真实码已尽，seed 池有码也不发
  // 生产+逃生门：seed_pool 可发（预发联调形态）
  process.env.ALLOW_MOCK_IN_PROD = '1';
  const c2 = digital.issue(db, 501, 1, 9003);
  assert.strictEqual(c2.vendor, 'seed_pool');
  // 非生产：零回归（seed_pool 可发）
  delete process.env.NODE_ENV;
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (501, 'seed_pool', 'MX-SEED-0003', 'available')").run();
  const c3 = digital.issue(db, 501, 1, 9004);
  assert.strictEqual(c3.vendor, 'seed_pool');
});
