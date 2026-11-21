/**
 * idempotency.js 单元测试
 */
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { bodyHash, ensureTable, findExisting, saveResult } = require('../lib/idempotency');
const Database = require('better-sqlite3');
const path = require('path');

const TEST_DB = path.join(__dirname, 'test.db');

function getTestDb() {
  const db = new Database(TEST_DB);
  db.pragma('journal_mode = WAL');
  ensureTable(db);
  return db;
}

test('bodyHash: 相同输入产生相同哈希', () => {
  const h1 = bodyHash('create_order', { box_id: 92, buy_count: 1 });
  const h2 = bodyHash('create_order', { box_id: 92, buy_count: 1 });
  assert.strictEqual(h1, h2);
});

test('bodyHash: 不同输入产生不同哈希', () => {
  const h1 = bodyHash('create_order', { box_id: 92, buy_count: 1 });
  const h2 = bodyHash('create_order', { box_id: 92, buy_count: 2 });
  assert.notStrictEqual(h1, h2);
});

test('bodyHash: 字段顺序不影响哈希', () => {
  const h1 = bodyHash('create_order', { box_id: 92, buy_count: 1 });
  const h2 = bodyHash('create_order', { buy_count: 1, box_id: 92 });
  assert.strictEqual(h1, h2);
});

test('findExisting: 返回 null 当记录不存在', () => {
  const db = getTestDb();
  const result = findExisting(db, 1, 'create_order', 'nonexistent');
  assert.strictEqual(result, null);
  db.close();
});

test('saveResult: 保存并查询记录', () => {
  const db = getTestDb();
  const memberId = 1;
  const action = 'create_order';
  const requestId = `test-${Date.now()}`;
  const hash = bodyHash(action, { box_id: 92 });
  const result = { order_no: 'ORD123' };
  
  saveResult(db, memberId, action, requestId, hash, result);
  
  const found = findExisting(db, memberId, action, requestId);
  assert.ok(found);
  assert.strictEqual(found.member_id, memberId);
  assert.strictEqual(found.action, action);
  assert.strictEqual(found.request_id, requestId);
  assert.strictEqual(found.body_hash, hash);
  assert.deepStrictEqual(JSON.parse(found.result_json), result);
  
  db.close();
});

test('saveResult: 不同用户相同 request_id 互不影响', () => {
  const db = getTestDb();
  const action = 'create_order';
  const requestId = `test-${Date.now()}`;
  const hash = bodyHash(action, { box_id: 92 });
  
  saveResult(db, 1, action, requestId, hash, { order_no: 'ORD001' });
  saveResult(db, 2, action, requestId, hash, { order_no: 'ORD002' });
  
  const found1 = findExisting(db, 1, action, requestId);
  const found2 = findExisting(db, 2, action, requestId);
  
  assert.strictEqual(found1.member_id, 1);
  assert.strictEqual(found2.member_id, 2);
  assert.deepStrictEqual(JSON.parse(found1.result_json), { order_no: 'ORD001' });
  assert.deepStrictEqual(JSON.parse(found2.result_json), { order_no: 'ORD002' });
  
  db.close();
});
