/**
 * LOOP-M M06：dLocal 字段与官方沙箱主链收口（G-114）。
 *   - 生产只读取统一字段（M01 统一后的 DLOCAL_SECRET；无 SECRET_KEY/XLOGIN 变体）
 *   - 查单对账兜底接线：dlocal/reconcile（getPayment）——回调丢失的 paid 单经主动查单补账；
 *     幂等（占位条件 pending/expired）保证查单与回调殊途同归只入账一次
 *   - 重复支付/通知幂等（回调链已固化为 callback-security.test；本卡补查单路径的幂等断言）
 *   - 官方向量/401/409/429/5xx 由 dlocal-contract.test fixture 覆盖（既有 12 用例不删）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm06-dlocal-reconcile-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm06-dummy.db');

const { reconcilePendingPayments } = require('../services/psp-gateway/dlocal/reconcile');

function makeDb() {
  const D = require('better-sqlite3');
  const db = new D(':memory:');
  db.exec(`
    CREATE TABLE mxpay_order (
      pay_id TEXT PRIMARY KEY, member_id INTEGER, amount INTEGER, currency TEXT,
      country TEXT, channel TEXT, status TEXT, provider_txn_id TEXT, response TEXT,
      paid_at TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE mx_wallet_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER, pool TEXT, direction TEXT, amount_cents INTEGER, source TEXT, biz_ref TEXT DEFAULT '', request_key TEXT UNIQUE, balance_after_cents INTEGER, meta_json TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE member (id INTEGER PRIMARY KEY, balance_mx INTEGER DEFAULT 0, prize_cash INTEGER DEFAULT 0, updated_at TEXT);
  `);
  db.prepare("INSERT INTO member (id, balance_mx, prize_cash) VALUES (1, 0, 0)").run();
  return db;
}

function seedPending(db, payId) {
  db.prepare("INSERT INTO mxpay_order (pay_id, member_id, amount, currency, country, channel, status) VALUES (?, 1, 10000, 'MXN', 'MX', 'card', 'pending')").run(payId);
}

test('M06 (a) 生产只读统一字段：dlocal/index.js 无旧字段变体（M01 统一后复核）', () => {
  const src = fs.readFileSync(path.join(API, 'services/psp-gateway/dlocal/index.js'), 'utf8');
  assert.match(src, /process\.env\.DLOCAL_SECRET\b/, '读 DLOCAL_SECRET');
  assert.doesNotMatch(src, /DLOCAL_SECRET_KEY|DLOCAL_XLOGIN/, '无旧字段变体');
  // client.js 凭证由 cfg 传入（不读 env 是正确设计）——只断言它不出现旧字段名
  const clientSrc = fs.readFileSync(path.join(API, 'services/psp-gateway/dlocal/client.js'), 'utf8');
  assert.doesNotMatch(clientSrc, /DLOCAL_SECRET_KEY|DLOCAL_XLOGIN/, 'client 无旧字段变体');
});

test('M06 (b) 查单对账兜底：回调丢失的 paid 单经 reconcile 补账恰一次（幂等）', async () => {
  const db = makeDb();
  seedPending(db, 'M06A');
  // fake 查单客户端：dLocal 返回 PAID
  const fakeGet = async () => ({ id: 'DLPROV-1', status: 'PAID', order_id: 'M06A', amount: 100.00, currency: 'MXN' });
  const r1 = await reconcilePendingPayments(db, { getPayment: fakeGet, olderThanMinutes: 0 });
  assert.strictEqual(r1.reconciled, 1, '补账恰一次');
  const order = db.prepare("SELECT * FROM mxpay_order WHERE pay_id = 'M06A'").get();
  assert.strictEqual(order.status, 'paid', '订单置 paid');
  assert.strictEqual(order.provider_txn_id, 'DLPROV-1', 'provider txn 落库');
  // member.balance_mx 入账 10000 分
  const m = db.prepare('SELECT balance_mx FROM member WHERE id = 1').get();
  assert.strictEqual(m.balance_mx, 10000, '余额入账');
  // 重复跑（同单已 paid）→ 不再入账
  const r2 = await reconcilePendingPayments(db, { getPayment: fakeGet, olderThanMinutes: 0 });
  assert.strictEqual(r2.reconciled, 0, '已 paid 不重复补账');
  const m2 = db.prepare('SELECT balance_mx FROM member WHERE id = 1').get();
  assert.strictEqual(m2.balance_mx, 10000, '余额不变（幂等红线 A4）');
});

test('M06 (c) 查单状态非 PAID：pending 保持（不动账）；查单网络失败：跳过不炸', async () => {
  const db = makeDb();
  seedPending(db, 'M06B');
  seedPending(db, 'M06C');
  const r = await reconcilePendingPayments(db, {
    getPayment: async () => { throw new Error('ERR_DLOCAL_GET: 500'); },
    olderThanMinutes: 0,
  });
  assert.strictEqual(r.reconciled, 0, '查单失败不入账');
  assert.strictEqual(r.errors, 2, '两单失败计数如实');
  // 状态非 PAID（如 PENDING）→ 不动账
  const db2 = makeDb();
  seedPending(db2, 'M06D');
  const r2 = await reconcilePendingPayments(db2, { getPayment: async () => ({ id: 'X', status: 'PENDING', order_id: 'M06D', amount: 100.00, currency: 'MXN' }), olderThanMinutes: 0 });
  assert.strictEqual(r2.reconciled, 0, 'PENDING 不补账');
  const st = db2.prepare("SELECT status FROM mxpay_order WHERE pay_id = 'M06D'").get();
  assert.strictEqual(st.status, 'pending', '原状态保持');
});

test('M06 (d) 查单金额不符：不入账（与回调链 amount_mismatch 同判）', async () => {
  const db = makeDb();
  seedPending(db, 'M06E');
  const r = await reconcilePendingPayments(db, {
    getPayment: async () => ({ id: 'X', status: 'PAID', order_id: 'M06E', amount: 999.00, currency: 'MXN' }),
    olderThanMinutes: 0,
  });
  assert.strictEqual(r.reconciled, 0, '金额不符不入账');
  const st = db.prepare("SELECT status FROM mxpay_order WHERE pay_id = 'M06E'").get();
  assert.strictEqual(st.status, 'failed', '订单置 failed（对账不符显式失败）');
  const m = db.prepare('SELECT balance_mx FROM member WHERE id = 1').get();
  assert.strictEqual(m.balance_mx, 0, '零入账');
});
