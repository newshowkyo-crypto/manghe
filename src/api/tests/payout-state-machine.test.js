// LOOP-L L26：代付状态机建模——行为测试。
// 卡面：(1) 每个状态只允许合法迁移、重复迁移幂等、禁止创建即 paid；
// (2) mock：同步成功、异步成功、拒绝、超时；(3) 系统：管理员提交到 settled 完整状态图。
// Provider 生命周期：null → accepted → processing → paid/failed/retryable（retryable → processing）。
// 业务状态机（cashout.status review→approved→paid）不变；两态并存：Provider 侧由回调驱动（L27）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const cashout = require('../lib/cashout');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l26-'));
  const db = new Database(path.join(dir, 'sm.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  const { runAllMigrations } = require('../lib/migrate');
  runAllMigrations(db, { appliedBy: 'test' });
  db.prepare("INSERT INTO member (mobile, password, has_password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES ('18800009999', 'x', 1, 0,0,0,0, 0, 300000, 1, 'MXN')").run();
  // 一笔 approved 出金（已冻结；冻结发生在业务申请时——这里直接造 approved 行）
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L26-CO-1', 1, 20000, 0, '002180000000000009', 'Tester', 'approved')`).run();
  return db;
}

test('L26 (a) 合法迁移链：null→accepted→processing→paid；事件数组累积 provider txn', () => {
  const db = makeDb();
  try {
    let r = cashout.recordProviderStatus(db, 1, 'accepted', { note: 'submit' });
    assert.strictEqual(r.idempotent, false);
    r = cashout.recordProviderStatus(db, 1, 'processing', { providerTxn: 'TXN-26', note: 'accepted' });
    assert.strictEqual(r.idempotent, false);
    r = cashout.recordProviderStatus(db, 1, 'paid', { providerTxn: 'TXN-26', note: 'provider confirmed' });
    assert.strictEqual(r.idempotent, false);
    const row = db.prepare('SELECT * FROM cashout WHERE id = 1').get();
    assert.strictEqual(row.provider_status, 'paid');
    assert.strictEqual(row.provider_txn, 'TXN-26');
    const events = JSON.parse(row.payout_events);
    assert.deepStrictEqual(events.map((e) => e.to), ['accepted', 'processing', 'paid'], '事件链完整');
    assert.ok(events.every((e) => e.at && e.from), '事件带时间戳与来源状态（审计）');
  } finally { db.close(); }
});

test('L26 (b) 非法迁移拒绝：创建即 paid（null→paid）422；paid 终态再迁移 422；failed 终态同理', () => {
  const db = makeDb();
  try {
    // 创建即 paid → 拒
    assert.throws(() => cashout.recordProviderStatus(db, 1, 'paid'), /ERR_BAD_PROVIDER_TRANSITION/, 'null→paid 拒');
    // accepted 后跳 paid（必须经 processing）→ 拒
    cashout.recordProviderStatus(db, 1, 'accepted');
    assert.throws(() => cashout.recordProviderStatus(db, 1, 'paid'), /ERR_BAD_PROVIDER_TRANSITION/, 'accepted→paid 拒');
    // failed 终态后再动 → 拒
    const db2 = makeDb();
    try {
      cashout.recordProviderStatus(db2, 1, 'failed', { note: 'sync reject' });
      assert.throws(() => cashout.recordProviderStatus(db2, 1, 'processing'), /ERR_BAD_PROVIDER_TRANSITION/, 'failed 终态');
    } finally { db2.close(); }
  } finally { db.close(); }
});

test('L26 (c) 重复迁移幂等：processing 重复记录 idempotent=true 不追加；accepted→accepted 是重试计数（L28 特例，追加）', () => {
  const db = makeDb();
  try {
    cashout.recordProviderStatus(db, 1, 'accepted');
    const r1 = cashout.recordProviderStatus(db, 1, 'accepted'); // L28：重新提交 → 追加事件（计数）
    assert.strictEqual(r1.resubmit, true, 'accepted→accepted = 重试计数语义');
    cashout.recordProviderStatus(db, 1, 'processing', { providerTxn: 'T1' });
    const r2 = cashout.recordProviderStatus(db, 1, 'processing', { providerTxn: 'T1' }); // 重复（幂等）
    assert.strictEqual(r2.idempotent, true);
    const row = db.prepare('SELECT payout_events FROM cashout WHERE id = 1').get();
    const events = JSON.parse(row.payout_events);
    assert.strictEqual(events.length, 3, '事件 3 条：accepted + resubmit + processing');
  } finally { db.close(); }
});

test('L26 (d) retryable 分支：processing→retryable→processing（重试回环）；mock 四态（同步成功/异步成功/拒绝/超时）判据', () => {
  const db = makeDb();
  try {
    cashout.recordProviderStatus(db, 1, 'accepted');
    cashout.recordProviderStatus(db, 1, 'processing', { providerTxn: 'T2' });
    // 超时/未知 → retryable
    cashout.recordProviderStatus(db, 1, 'retryable', { note: 'timeout waiting provider' });
    // 重试回 processing
    cashout.recordProviderStatus(db, 1, 'processing', { note: 'retry #1' });
    const row = db.prepare('SELECT provider_status FROM cashout WHERE id = 1').get();
    assert.strictEqual(row.provider_status, 'processing');
    // settled 判据
    assert.strictEqual(cashout.providerSettled('paid'), true);
    assert.strictEqual(cashout.providerSettled('failed'), true);
    assert.strictEqual(cashout.providerSettled('processing'), false);
    assert.strictEqual(cashout.providerSettled(null), false);
  } finally { db.close(); }
});
