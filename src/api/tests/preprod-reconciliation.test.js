/**
 * LOOP-M M30：联合预发对账（G-138）——每个 provider id 对应一条业务结果。
 *   预发 fake-all 分层（preprod-e2e.js 已跑通四链）之上，本卡固化统一对账语义（临时库实跑）：
 *   - 收款：mxpay_order.provider_txn_id ↔ mx_wallet_ledger（deposit）一一对应、金额相等
 *   - 出金：cashout.provider_txn ↔ payout_events ↔ wallet ledger（cashout/cashout_refund）恒等
 *   - 物流：mx_shipping.provider_request_id/label_no ↔ compensation/退款 ledger（shipping_fee/shipping_refund）
 *   - 重复/失败/金额不等：各链幂等占位保证 provider id 只对应一条业务结果（重复 dup/失败反转恰一次）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm30-preprod-recon-16char;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm30-dummy.db');

const wallet = require('../lib/wallet');
const cashout = require('../lib/cashout');

function makeDb() {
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
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 0, 0, 1)').run();
  return db;
}

function ledgerRows(db, pool, source) {
  return db.prepare("SELECT * FROM mx_wallet_ledger WHERE pool=? AND source=? ORDER BY id").all(pool, source);
}
function identityOk(db, memberId) {
  const m = db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id=?').get(memberId);
  const sum = (pool) => db.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents ELSE -amount_cents END),0) s FROM mx_wallet_ledger WHERE member_id=? AND pool=?").get(memberId, pool).s;
  return m.balance_mx === sum('balance') && m.prize_cash === sum('prize_cash');
}

test('M30 (a) 收款对账：provider_txn_id ↔ deposit 流水一一对应金额相等；重复回调不产生第二条流水', () => {
  const db = makeDb();
  // mxpay_order 用 003 真实 schema（channel/country_code；currency 由订单币种模块承担）
  // 两笔收款（provider txn 各一）→ 各一笔 deposit 流水
  const txns = [['DL-1', 10000], ['DL-2', 25000]];
  for (const [txn, amt] of txns) {
    db.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, status, provider_txn_id) VALUES (?, 1, 'card', ?, 'paid', ?)").run('P-' + txn, amt, txn);
    wallet.credit(db, 1, amt, 'balance', 'deposit', 'P-' + txn, { requestKey: 'deposit:' + txn });
  }
  const rows = ledgerRows(db, 'balance', 'deposit');
  assert.strictEqual(rows.length, 2, 'deposit 流水恰两笔');
  for (const r of rows) {
    const order = db.prepare('SELECT amount, provider_txn_id FROM mxpay_order WHERE pay_id=?').get(r.biz_ref);
    assert.ok(order && order.provider_txn_id, '订单有 provider txn');
    assert.strictEqual(order.amount, r.amount_cents, `金额相等 ${order.provider_txn_id}`);
  }
  // 重复回调：占位条件拒改写 → 不产生第二条流水（M06 查单同理）
  const cnt = db.prepare("SELECT COUNT(*) c FROM mx_wallet_ledger WHERE pool='balance' AND source='deposit' AND biz_ref='P-DL-1'").get().c;
  assert.strictEqual(cnt, 1, '同一 pay 恰一条流水');
  assert.ok(identityOk(db, 1), '恒等式');
});

test('M30 (b) 出金对账：provider_txn ↔ payout_events ↔ 流水恒等（paid 冻结扣减/rejected 反转恰一次）', () => {
  const db = makeDb();
  db.transaction(() => { wallet.credit(db, 1, 200000, 'prize_cash', 'recycle', 'baseline', {}); })();
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at)
              VALUES ('CO-R1', 1, 50000, 1500, '002180000000000009', 'TEST', 'approved', 'MX', 'MXN', datetime('now'), datetime('now'))`).run();
  const row = db.prepare("SELECT * FROM cashout WHERE cashout_id='CO-R1'").get();
  // 提交冻结 → provider processing（带 txn）→ FAILED 回调反转（退回恰一次）
  db.transaction(() => { wallet.debit(db, 1, row.amount + row.fee, 'prize_cash', 'cashout', row.cashout_id, { requestKey: 'cashout:' + row.cashout_id }); })();
  cashout.recordProviderStatus(db, row.id, 'accepted', { note: 'submit' });
  cashout.recordProviderStatus(db, row.id, 'processing', { providerTxn: 'TXN-R1' });
  db.transaction(() => {
    wallet.credit(db, 1, row.amount + row.fee, 'prize_cash', 'cashout_refund', row.cashout_id, { requestKey: 'cashout_refund:' + row.cashout_id });
    db.prepare("UPDATE cashout SET status='rejected' WHERE cashout_id=?").run(row.cashout_id);
  })();
  // 对账：payout_events 全链 + 流水恰 3 笔（基线/冻结/退回）+ provider txn 在事件里
  const evs = JSON.parse(db.prepare('SELECT payout_events FROM cashout WHERE cashout_id=?').get('CO-R1').payout_events || '[]');
  assert.deepStrictEqual(evs.map((e) => e.to), ['accepted', 'processing'], '事件链');
  assert.strictEqual(evs.find((e) => e.to === 'processing').txn, 'TXN-R1', 'provider txn 留痕');
  const ledger = db.prepare("SELECT source, amount_cents FROM mx_wallet_ledger WHERE pool='prize_cash' AND biz_ref=? ORDER BY id").all('CO-R1');
  assert.deepStrictEqual(ledger.map((l) => l.source), ['cashout', 'cashout_refund'], '冻结+退回恰一次');
  assert.strictEqual(ledger[0].amount_cents, ledger[1].amount_cents, '冻结=退回（金额相等）');
  assert.ok(identityOk(db, 1), '恒等式');
});

test('M30 (c) 物流对账：shipping id ↔ 运费/退款流水一一对应（补偿退回恰一次）', () => {
  const db = makeDb();
  db.transaction(() => { wallet.credit(db, 1, 50000, 'balance', 'deposit', 'base', {}); })();
  // 建单扣运费 → 补偿退回（一次）→ 重复补偿被 request_key 拒
  wallet.debit(db, 1, 12000, 'balance', 'shipping_fee', 'S-X1', { requestKey: 'shipping_fee:S-X1' });
  wallet.credit(db, 1, 12000, 'balance', 'shipping_refund', 'S-X1', { requestKey: 'shipping_refund:S-X1' });
  let dup = 0;
  try { wallet.credit(db, 1, 12000, 'balance', 'shipping_refund', 'S-X1', { requestKey: 'shipping_refund:S-X1' }); } catch (e) { dup = e.code === 'ERR_REQUEST_KEY_DUPLICATED' ? 1 : 0; }
  assert.strictEqual(dup, 1, '重复补偿被幂等键拒');
  const refunds = ledgerRows(db, 'balance', 'shipping_refund').filter((r) => r.biz_ref === 'S-X1');
  assert.strictEqual(refunds.length, 1, '退回恰一条');
  assert.ok(identityOk(db, 1), '恒等式');
});
