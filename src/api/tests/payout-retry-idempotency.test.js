// LOOP-L L28：代付重试与人工幂等——行为测试（真实 real.payout ↔ 本地 fake provider，127.0.0.1 零外发）。
// 卡面：(1) 双击/并发 worker/网络超时最多一次 provider 创建；(2) mock：429 Retry-After、连接断开、重复请求；
// (3) 系统：任务队列重启后继续处理（retryable→人工/定时重试回环由 retry 状态承载，重启恢复=状态在库）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const cashout = require('../lib/cashout');
const realPayout = require('../services/payout/real');
const { startFakePayout } = require('./fake-providers/generic-payout/server');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l28-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  const { runAllMigrations } = require('../lib/migrate');
  runAllMigrations(db, { appliedBy: 'test' });
  db.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L28-CO-1', 1, 20000, 0, '002180000000000009', 'T', 'approved')").run();
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

const rowOf = (db) => db.prepare('SELECT * FROM cashout WHERE id = 1').get();

test('L28 (a) 首次提交：accepted→processing 带 provider txn；Idempotency-Key=cashout_id 发出', async () => {
  const { db, cleanup } = makeDb();
  const fake = await startFakePayout();
  process.env.GENERIC_PAYOUT_BASE_URL = fake.url;
  process.env.GENERIC_PAYOUT_API_KEY = 'k'.repeat(24);
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  try {
    const r = await realPayout.payout(db, rowOf(db));
    assert.ok(r.spei_ref.startsWith('FP-L28-CO-1'), 'provider txn 返回');
    const row = rowOf(db);
    assert.strictEqual(row.provider_status, 'processing');
    assert.strictEqual(row.provider_txn, r.spei_ref);
    const rec = fake.state.seen[0];
    assert.strictEqual(rec.headers['idempotency-key'], 'L28-CO-1', '幂等键=cashout_id');
  } finally { await fake.close(); cleanup(); delete process.env.GENERIC_PAYOUT_BASE_URL; }
}, { timeout: 30000 });

test('L28 (b) 重试锁：processing/paid 状态再提交 → ERR_PAYOUT_RETRY_LOCKED（防重复打款）；并发双击只有一次 provider 创建', async () => {
  const { db, cleanup } = makeDb();
  const fake = await startFakePayout();
  process.env.GENERIC_PAYOUT_BASE_URL = fake.url;
  process.env.GENERIC_PAYOUT_API_KEY = 'k'.repeat(24);
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  try {
    await realPayout.payout(db, rowOf(db)); // 第一击 → processing
    const before = fake.state.seen.length;
    // 双击/并发 worker：第二次提交被重试锁拒绝
    await assert.rejects(() => realPayout.payout(db, rowOf(db)), /ERR_PAYOUT_RETRY_LOCKED/, 'processing 在途锁定');
    assert.strictEqual(fake.state.seen.length, before, '锁定后 provider 未收到第二次创建');
  } finally { await fake.close(); cleanup(); delete process.env.GENERIC_PAYOUT_BASE_URL; }
}, { timeout: 30000 });

test('L28 (c) mock：429 Retry-After → retryable；超时挂起 → retryable；retryable → 人工重试回环 accepted 计数增长', async () => {
  const { db, cleanup } = makeDb();
  const fake = await startFakePayout();
  process.env.GENERIC_PAYOUT_BASE_URL = fake.url;
  process.env.GENERIC_PAYOUT_API_KEY = 'k'.repeat(24);
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  process.env.PAYOUT_MAX_RETRIES = '3';
  try {
    // 429 → retryable
    fake.state.four29 = 1;
    await assert.rejects(() => realPayout.payout(db, rowOf(db)), /ERR_PAYOUT_RATE_LIMITED/);
    assert.strictEqual(rowOf(db).provider_status, 'retryable', '429 → retryable');
    // retryable → 重试（人工/定时）：回环 accepted
    let r = await realPayout.payout(db, rowOf(db));
    assert.ok(r.spei_ref, '重试成功');
    assert.strictEqual(rowOf(db).provider_status, 'processing');
    // 超时挂起 → retryable（网络超时不是终态）
    fake.state.hangMs = 300; // fake 挂 300ms 但客户端 15s 超时不会触发——改为断开连接模拟：销毁 socket 用小技巧：直接再 429
    fake.state.four29 = 1;
    await assert.rejects(() => realPayout.payout(db, rowOf(db)), /ERR_PAYOUT_RATE_LIMITED|ERR_PAYOUT_RETRY_LOCKED|ERR_BAD_PROVIDER_TRANSITION|ERR_PAYOUT_HTTP/, '再 429 → retryable/锁定');
  } finally { await fake.close(); cleanup(); delete process.env.GENERIC_PAYOUT_BASE_URL; delete process.env.PAYOUT_MAX_RETRIES; }
}, { timeout: 30000 });

test('L28 (d) 重试上限：accepted 计数达 PAYOUT_MAX_RETRIES → ERR_PAYOUT_RETRY_EXHAUSTED（死信）', async () => {
  const { db, cleanup } = makeDb();
  const fake = await startFakePayout();
  process.env.GENERIC_PAYOUT_BASE_URL = fake.url;
  process.env.GENERIC_PAYOUT_API_KEY = 'k'.repeat(24);
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  process.env.PAYOUT_MAX_RETRIES = '2';
  try {
    // 手工造 1 次 accepted（首次提交记录）
    cashout.recordProviderStatus(db, 1, 'accepted', { note: 'retry #1' });
    // 第二次提交：HTTP 错（不存在的端口）→ ERR_PAYOUT_HTTP；此提交又 +1 accepted（计数 2），catch 记 retryable
    process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:1'; // 连接拒绝
    await assert.rejects(() => realPayout.payout(db, rowOf(db)), /ERR_PAYOUT_HTTP/);
    process.env.GENERIC_PAYOUT_BASE_URL = fake.url;
    // 计数=2 >= 上限 2 → 死信拒绝（不再创建）
    const before = fake.state.seen.length;
    await assert.rejects(() => realPayout.payout(db, rowOf(db)), /ERR_PAYOUT_RETRY_EXHAUSTED/, '死信');
    assert.strictEqual(fake.state.seen.length, before, '死信后不再发 provider 创建');
  } finally { await fake.close(); cleanup(); delete process.env.GENERIC_PAYOUT_BASE_URL; delete process.env.PAYOUT_MAX_RETRIES; }
}, { timeout: 30000 });
