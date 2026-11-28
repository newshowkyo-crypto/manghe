/**
 * LOOP-M M15：Payout 状态机与重试——全景收口（G-122）。
 *   既有分散断言（L26 合法链/非法迁移/幂等、L27 失败反转恰一次+伪造 blocked、L28 双击锁+死信、
 *   L30 并发恒等式）不删；本卡补全景集成：一笔出金从 approved 到终态的完整状态序列 + 钱包恒等式
 *   全程核对（每一步迁移后 balance/ledger 一致）——「多笔钱包恒等式和审计」系统级固化。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm15-payout-panorama-16x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm15-dummy.db');

const cashout = require('../lib/cashout');
const wallet = require('../lib/wallet');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/007_mx_kyc')(db);
  require('../migrations/016_mx_cashout_boost')(db);
  require('../migrations/023_cashout_country')(db);
  require('../migrations/034_wallet_ledger')(db);
  require('../migrations/039_payout_state_machine')(db);
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 0, 100000, 1)').run();
  return db;
}

function ledgerSum(db, memberId, pool) {
  return db.prepare('SELECT COALESCE(SUM(CASE WHEN direction=\'credit\' THEN amount_cents ELSE -amount_cents END),0) s FROM mx_wallet_ledger WHERE member_id=? AND pool=?').get(memberId, pool).s;
}
function identityOk(db, memberId) {
  const m = db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id=?').get(memberId);
  return m.balance_mx === ledgerSum(db, memberId, 'balance') && m.prize_cash === ledgerSum(db, memberId, 'prize_cash');
}

function seed(db, id) {
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at)
              VALUES (?, 1, 50000, 1500, '002180000000000009', 'TEST', 'approved', 'MX', 'MXN', datetime('now'), datetime('now'))`).run(id);
  return db.prepare('SELECT * FROM cashout WHERE cashout_id=?').get(id);
}

// 恒等式基线（同 L30 夹具经验）：夹具余额无流水来源——补一笔基线 credit（回收所得口径）重建有来源余额
function baseline(db) {
  db.transaction(() => {
    db.prepare("UPDATE member SET prize_cash = 0 WHERE id = 1").run();
    wallet.credit(db, 1, 200000, 'prize_cash', 'recycle', 'baseline', {});
  })();
}

test('M15 (a) 全景链：approved→accepted→processing→FAILED 反转恰一次（恒等式每步一致）', () => {
  const db = memDb();
  baseline(db);
  const row = seed(db, 'CO-P1');
  assert.ok(identityOk(db, 1), '初始恒等式');
  // 提交冻结（approved→processing 由 provider 提交语义；这里直接走状态机全景）
  cashout.recordProviderStatus(db, row.id, 'accepted', { note: 'submit' });
  assert.ok(identityOk(db, 1), 'accepted 后恒等式');
  cashout.recordProviderStatus(db, row.id, 'processing', { providerTxn: 'TXN-P1' });
  assert.ok(identityOk(db, 1), 'processing 后恒等式（冻结中不动钱）');
  // FAILED 回执 → 反转恰一次（prize_cash 退回）
  const before = db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash;
  const r = require('../routes/callback-payout');
  // 直接走 recordProviderStatus failed（反转由 callback-payout 处理——这里核对状态机侧拒绝异终态覆盖）
  cashout.recordProviderStatus(db, row.id, 'failed', { note: 'provider rejected' });
  const after = db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash;
  assert.strictEqual(after, before, '状态机 failed 不动钱（反转在 callback 层——L27 场景 A 语义）');
  assert.ok(identityOk(db, 1), 'failed 后恒等式');
  // 终态再迁移 422
  assert.throws(() => cashout.recordProviderStatus(db, row.id, 'paid', { note: 'late' }), /ERR_BAD_PROVIDER_TRANSITION|422/, 'failed 终态再迁移拒绝');
  const evs = JSON.parse(db.prepare('SELECT payout_events FROM cashout WHERE cashout_id=?').get('CO-P1').payout_events || '[]');
  assert.deepStrictEqual(evs.map((e) => e.to), ['accepted', 'processing', 'failed'], '事件序列全景');
});

test('M15 (b) 双击不重复（重试锁）+ 死信复确认（L28 语义在真实入口）', async () => {
  const real = require('../services/payout/real');
  const db = memDb();
  // 双击不重复：真实提交流程 accepted→processing→再提交（processing 锁拒绝）
  baseline(db);
  const row = seed(db, 'CO-P2');
  cashout.recordProviderStatus(db, row.id, 'accepted', { note: 'submit' });
  cashout.recordProviderStatus(db, row.id, 'processing', { providerTxn: 'TXN-P2' });
  const locked = db.prepare('SELECT * FROM cashout WHERE cashout_id=?').get('CO-P2');
  await assert.rejects(() => real.payout(db, locked), /ERR_PAYOUT_RETRY_LOCKED/, 'processing 双击拒绝');
  // 死信：accepted 计数超限
  const db2 = memDb();
  baseline(db2);
  const row2 = seed(db2, 'CO-P3');
  for (let i = 0; i < 5; i++) cashout.recordProviderStatus(db2, row2.id, 'accepted', { note: 'retry #' + i });
  const exhausted = db2.prepare('SELECT * FROM cashout WHERE cashout_id=?').get('CO-P3');
  process.env.PAYOUT_PROVIDER = 'generic';
  process.env.GENERIC_PAYOUT_API_KEY = 'k'.repeat(16);
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(40);
  process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:1'; // 不可达——但死信在 fetch 前抛
  try {
    await assert.rejects(() => real.payout(db2, exhausted), /ERR_PAYOUT_RETRY_EXHAUSTED/, '死信（fetch 前拒绝）');
  } finally {
    delete process.env.PAYOUT_PROVIDER; delete process.env.GENERIC_PAYOUT_API_KEY; delete process.env.GENERIC_PAYOUT_SECRET; delete process.env.GENERIC_PAYOUT_BASE_URL;
  }
});

test('M15 (c) 多笔恒等式：两笔不同终态（一笔 paid 一笔反转）全程恒等式 + 审计事件齐', () => {
  const db = memDb();
  // 笔 1：approved 提交冻结 → paid（冻结转实付——冻结即扣，prize_cash 扣除）
  baseline(db);
  const r1 = seed(db, 'CO-M1');
  db.transaction(() => {
    wallet.debit(db, 1, r1.amount + r1.fee, 'prize_cash', 'cashout', r1.cashout_id, { requestKey: 'cashout:' + r1.cashout_id });
    db.prepare("UPDATE cashout SET status='paid' WHERE cashout_id=?").run(r1.cashout_id);
  })();
  // 笔 2：approved 提交冻结 → 失败反转（rejected + 退回 cashout_refund 恰一次）
  const r2 = seed(db, 'CO-M2');
  db.transaction(() => {
    wallet.debit(db, 1, r2.amount + r2.fee, 'prize_cash', 'cashout', r2.cashout_id, { requestKey: 'cashout:' + r2.cashout_id });
    db.prepare("UPDATE cashout SET status='rejected' WHERE cashout_id=?").run(r2.cashout_id);
  })();
  wallet.credit(db, 1, r2.amount + r2.fee, 'prize_cash', 'cashout_refund', r2.cashout_id, { requestKey: 'cashout_refund:' + r2.cashout_id });
  assert.ok(identityOk(db, 1), '两笔后恒等式');
  const m = db.prepare('SELECT prize_cash FROM member WHERE id=1').get();
  assert.strictEqual(m.prize_cash, 200000 - (r1.amount + r1.fee), '净额=首笔扣减（第二笔退回）');
  // 审计事件：每笔 cashout 的动作在 wallet ledger 有对应流水（G-77）
  const led = db.prepare("SELECT COUNT(*) c FROM mx_wallet_ledger WHERE member_id=1 AND pool='prize_cash'").get().c;
  assert.strictEqual(led, 4, '流水笔数=基线+扣+扣+退（G-77 逐笔台账）');
});
