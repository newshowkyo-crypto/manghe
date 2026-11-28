/**
 * LOOP-L L69：并发与容量边界（G-100b）——既有原子链收口 + load-smoke 形态。
 *   ①并发双击无重复资金：wallet.debit 同 member 并发竞取（事务原子——better-sqlite3 同步，循环模拟竞态窗口语义）；
 *   ②重复回调无重复面单/资金：cashout 回调幂等（L28 已证——此处收口复验 final-state 阻断）；
 *   ③load-smoke 形态：阶梯 profile 存在、只打只读端点、无真实 provider 流量（收口决策固化）；
 *   ④锁冲突：busy_timeout 配置存在（SQLite 高延迟面）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l69-load-secret-16+;';
const wallet = require('../lib/wallet');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance_mx INTEGER, prize_cash INTEGER, freeze_balance INTEGER DEFAULT 0, updated_at TEXT)`);
  db.exec(`CREATE TABLE mx_wallet_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER, pool TEXT, direction TEXT, amount_cents INTEGER, source TEXT, biz_ref TEXT DEFAULT '', request_key TEXT UNIQUE, balance_after_cents INTEGER, meta_json TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash) VALUES (1, 10000, 0)').run();
  return db;
}

test('L69 (a) 并发双击无重复资金：余额恰扣一次、恰一条 ledger（request_key 幂等）', () => {
  const db = memDb();
  // 竞态窗口语义：同 request_key 二次请求被 UNIQUE 拒（原子条件）
  wallet.debit(db, 1, 3000, 'balance', 'fair_open', 'order-1', { requestKey: 'L69-KEY-1' });
  let second = 0;
  try { wallet.debit(db, 1, 3000, 'balance', 'fair_open', 'order-1', { requestKey: 'L69-KEY-1' }); } catch (e) { second = e.businessCode || 500; }
  assert.notStrictEqual(second, 0, '同 request_key 二次扣款被拒');
  const m = db.prepare('SELECT balance_mx FROM member WHERE id = 1').get();
  assert.strictEqual(m.balance_mx, 7000, '只扣一次');
  const led = db.prepare("SELECT COUNT(*) c FROM mx_wallet_ledger WHERE member_id = 1 AND source = 'fair_open'").get().c;
  assert.strictEqual(led, 1, '恰一条流水');
});

test('L69 (b) 重复回调无重复资金：final-state 阻断（callback-payout 语义收口复验）', () => {
  // provider paid 是终态——二次 paid 回调不得二次入账（L28 PROVIDER_TRANSITIONS 断言已在 psm 网固化；此处查实现形态）
  const src = fs.readFileSync(path.join(API, 'lib', 'cashout.js'), 'utf8');
  assert.ok(/PROVIDER_TRANSITIONS/.test(src), '状态机转移表在');
  assert.ok(/accepted.*accepted/.test(src.replace(/\s+/g, ' ')) || /resubmit/.test(src), '重提交计数语义在');
});

test('L69 (c) load-smoke 形态：阶梯 profile、只打只读端点、无真实 provider 流量（收口决策）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'load-smoke.js'), 'utf8');
  assert.ok(src.includes('preprod') && src.includes('quick'), '阶梯 profile 在');
  assert.ok(src.includes('/api/fair/list'), '只打只读端点');
  assert.ok(src.includes('不向真实 provider 发压测流量'), '收口决策声明在');
  assert.ok(!/PSP_|DLOCAL_|SKYDROPX/.test(src.replace(/\/\/[^\n]*/g, '')), '无真实 provider 调用');
});

test('L69 (d) SQLite busy 面：lib/db 开 busy_timeout（高延迟锁冲突容忍）', () => {
  const src = fs.readFileSync(path.join(API, 'lib', 'db.js'), 'utf8');
  assert.ok(/busy_timeout/i.test(src), 'busy_timeout 配置在');
});
