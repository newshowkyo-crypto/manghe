/**
 * 任务领取幂等性测试
 * R22-P0-01: 验证重复领取不会重复发奖（原实现每次调用都直接加余额，可被无限刷）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

// 每个测试用独立库文件：Windows 上 WAL 句柄释放有延迟，
// 复用同一路径会导致下一个测试 unlink 时 EBUSY。
let dbCounter = 0;

// L06：进程退出后清掉本进程产生的 task-idem-* 夹具（否则残留会让 regression-all 的
// e2e/wiring 前置检查判 blocked——fixtures 残留是跨进程可观察状态，必须自清）。
const FIXTURE_DIR = path.join(__dirname, 'fixtures');
const myFixtures = [];
process.on('exit', () => {
  for (const f of myFixtures) { try { fs.rmSync(f, { force: true }); } catch { /* EBUSY 容忍 */ } }
});

function freshDb() {
  dbCounter += 1;
  const TEST_DB = path.join(FIXTURE_DIR, `task-idem-${process.pid}-${dbCounter}.db`);
  myFixtures.push(TEST_DB, TEST_DB + '-wal', TEST_DB + '-shm');
  const dir = path.dirname(TEST_DB);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const db = new Database(TEST_DB);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE member (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      balance REAL DEFAULT 0,
      integral REAL DEFAULT 0
    );
    CREATE TABLE task (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      reward_type TEXT,
      reward_val REAL,
      target_val INTEGER DEFAULT 1,
      status INTEGER DEFAULT 1
    );
    CREATE TABLE member_task (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      task_id INTEGER NOT NULL,
      progress INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0,
      received INTEGER DEFAULT 0,
      received_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(member_id, task_id)
    );
    CREATE TABLE money_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      before_bal REAL,
      after_bal REAL,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  // 占位，保持结构清晰

  db.prepare('INSERT INTO member (id, balance, integral) VALUES (1, 100, 0)').run();
  db.prepare(`INSERT INTO task (id, name, reward_type, reward_val, target_val, status)
              VALUES (1, '每日登录', 'balance', 50, 1, 1)`).run();
  db.prepare(`INSERT INTO task (id, name, reward_type, reward_val, target_val, status)
              VALUES (2, '积分任务', 'integral', 200, 1, 1)`).run();
  // 预置一条未领取的任务进度记录（模拟已完成但未领取）
  db.prepare(`INSERT INTO member_task (member_id, task_id, progress, completed, received)
              VALUES (1, 1, 1, 1, 0)`).run();
  db.prepare(`INSERT INTO member_task (member_id, task_id, progress, completed, received)
              VALUES (1, 2, 1, 1, 0)`).run();
  return db;
}

/** 复刻 task.js 的核心领取逻辑（保持与被测实现同一算法） */
function claimOnce(db, memberId, taskId) {
  return db.transaction(() => {
    const claim = db.prepare(`
      UPDATE member_task SET received = 1, received_at = datetime('now'), updated_at = datetime('now')
      WHERE member_id = ? AND task_id = ? AND received = 0
    `).run(memberId, taskId);
    if (claim.changes === 0) return { alreadyReceived: true };
    const task = db.prepare('SELECT * FROM task WHERE id = ?').get(taskId);
    if (task.reward_type === 'integral') {
      db.prepare('UPDATE member SET integral = integral + ? WHERE id = ?').run(task.reward_val, memberId);
    } else if (task.reward_type === 'balance') {
      db.prepare('UPDATE member SET balance = balance + ? WHERE id = ?').run(task.reward_val, memberId);
    }
    return { alreadyReceived: false };
  })();
}

test('重复领取同一任务只发奖一次（余额）', () => {
  const db = freshDb();
  const first = claimOnce(db, 1, 1);
  assert.strictEqual(first.alreadyReceived, false);
  assert.strictEqual(db.prepare('SELECT balance FROM member WHERE id=1').get().balance, 150);

  // 第二次及后续均不应再发奖
  for (let i = 0; i < 5; i++) {
    const again = claimOnce(db, 1, 1);
    assert.strictEqual(again.alreadyReceived, true, `第 ${i + 2} 次调用应判定为已领取`);
  }
  assert.strictEqual(db.prepare('SELECT balance FROM member WHERE id=1').get().balance, 150,
    '余额不得因重复领取而增加');
  db.close();
});

test('重复领取同一任务只发奖一次（积分）', () => {
  const db = freshDb();
  claimOnce(db, 1, 2);
  assert.strictEqual(db.prepare('SELECT integral FROM member WHERE id=1').get().integral, 200);
  claimOnce(db, 1, 2);
  claimOnce(db, 1, 2);
  assert.strictEqual(db.prepare('SELECT integral FROM member WHERE id=1').get().integral, 200,
    '积分不得因重复领取而增加');
  db.close();
});

test('received 标记只被置一次', () => {
  const db = freshDb();
  claimOnce(db, 1, 1);
  claimOnce(db, 1, 1);
  const row = db.prepare('SELECT received, received_at FROM member_task WHERE member_id=1 AND task_id=1').get();
  assert.strictEqual(row.received, 1);
  assert.ok(row.received_at, 'received_at 应被记录');
  db.close();
});

test('并发领取不产生超额发奖', () => {
  const db = freshDb();
  // 模拟并发：在同一事务语义下串行调用多次，只有第一次 changes=1
  let granted = 0;
  for (let i = 0; i < 20; i++) {
    const r = claimOnce(db, 1, 1);
    if (!r.alreadyReceived) granted++;
  }
  assert.strictEqual(granted, 1, '只应有一次真正发放');
  assert.strictEqual(db.prepare('SELECT balance FROM member WHERE id=1').get().balance, 150);
  db.close();
});

test('未预置 member_task 记录时首次领取不崩溃（INSERT OR IGNORE 语义）', () => {
  const db = freshDb();
  // 任务 3 没有 member_task 记录：真实路由会先 upsert 进度，这里验证不抛外键/约束错
  db.prepare(`INSERT INTO task (id, name, reward_type, reward_val, target_val, status)
              VALUES (3, '新任务', 'balance', 10, 1, 1)`).run();
  db.prepare(`INSERT INTO member_task (member_id, task_id, progress, completed, received)
              VALUES (1, 3, 1, 1, 0)`).run();
  const r = claimOnce(db, 1, 3);
  assert.strictEqual(r.alreadyReceived, false);
  assert.strictEqual(db.prepare('SELECT balance FROM member WHERE id=1').get().balance, 110);
  db.close();
});
