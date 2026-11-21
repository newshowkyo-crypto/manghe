// 数字品发码测试（任务卡 J20 / 红线 A7）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const digitalCode = require('../lib/digital-code');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  db.prepare("INSERT INTO member (id, status) VALUES (1, 1)").run();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (1, 'amazon_mx', 'MX-AA11-BB22', 'available')").run();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (1, 'amazon_mx', 'MX-CC33-DD44', 'available')").run();
  return db;
}

test('并发领取（单码池）只发一码（原子 UPDATE）', async () => {
  const db = memDb();
  db.prepare("DELETE FROM digital_code WHERE code = 'MX-CC33-DD44'").run(); // 单码池
  const results = await Promise.allSettled([
    Promise.resolve().then(() => digitalCode.issue(db, 1, 1, 100)),
    Promise.resolve().then(() => digitalCode.issue(db, 1, 1, 101)),
  ]);
  const ok = results.filter((r) => r.status === 'fulfilled');
  const empty = results.filter((r) => r.status === 'rejected' && /ERR_CODE_POOL_EMPTY/.test(String(r.reason)));
  assert.strictEqual(ok.length, 1);
  assert.strictEqual(empty.length, 1);
});

test('逆向状态迁移拒绝', () => {
  const db = memDb();
  const c = digitalCode.issue(db, 1, 1, 100);
  digitalCode.transition(db, c.id, 'claimed', { issued_to: 100 });
  assert.throws(() => digitalCode.transition(db, c.id, 'issued', {}), /ERR_BAD_CODE_TRANSITION/);
  assert.throws(() => digitalCode.transition(db, c.id, 'claimed', {}), /ERR_BAD_CODE_TRANSITION/);
});

test('码池耗尽 → 503', () => {
  const db = memDb();
  digitalCode.issue(db, 1, 1, 100);
  digitalCode.issue(db, 1, 1, 101);
  try {
    digitalCode.issue(db, 1, 1, 102);
    assert.fail('应抛 503');
  } catch (e) {
    assert.strictEqual(e.businessCode, 503);
    assert.ok(/ERR_CODE_POOL_EMPTY/.test(e.message));
  }
});

test('issued→claimed 全链 + issued_to 归属', () => {
  const db = memDb();
  const c = digitalCode.issue(db, 1, 1, 200);
  assert.strictEqual(c.status, 'issued');
  const claimed = digitalCode.transition(db, c.id, 'claimed', { issued_to: 200 });
  assert.strictEqual(claimed.status, 'claimed');
  assert.strictEqual(claimed.issued_to, 200);
});
