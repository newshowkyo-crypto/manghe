// LOOP-L L30：代付资金冻结与释放——行为测试（真实 API 路由，沙箱还原挂载）。
// 卡面：(1) 余额不足、重复提交、取消、失败、成功各只改变一次余额；(2) mock：事务失败、并发同会员请求；
// (3) 系统：多笔出金对账，余额等于流水有符号和。
// 全生命周期：submit（冻结 debit cashout）→ approved → paid（无新增扣款；冻结即扣）/
//   rejected（credit cashout_refund 释放）/ L27 失败回调反转（credit）——每一步恰一次变动 + 恒等式。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { startApp, stopApp, signMember, signAdmin } = require('./helpers/retired-routes');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l30-ledger-test-secret-16';

function prizeOf(h) { return h.db.prepare('SELECT prize_cash FROM member WHERE id = 9001').get().prize_cash; }
function ledgerSum(h, pool = 'prize_cash') {
  return h.db.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents WHEN direction='debit' THEN -amount_cents ELSE 0 END),0) s FROM mx_wallet_ledger WHERE member_id = 9001 AND pool = ?").get(pool).s;
}
function assertIdentity(h, label) {
  const bal = prizeOf(h);
  const sum = ledgerSum(h);
  assert.strictEqual(sum, bal, `恒等式[${label}]: ledger 和 ${sum} = 余额 ${bal}`);
}

test('L30 (a) 提交冻结：submit 恰一次 debit（含手续费）；重复提交（同参数两次）两笔独立合法扣款（不同单号）但恒等式保持', async () => {
  process.env.RATE_LIMIT_MAX = '10000';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l30-'));
  const h = await startApp({ dbPath: path.join(tmp, 'run.sqlite') });
  const token = signMember(9001, process.env.JWT_SECRET);
  try {
    // 恒等式基线：夹具余额 66600 无流水来源——补一笔基线 credit（回收所得口径）
    h.db.prepare('UPDATE member SET prize_cash = 0 WHERE id = 9001').run();
    h.db.prepare('UPDATE member SET prize_cash = 0 WHERE id = 9001').run();
    require('../lib/wallet').credit(h.db, 9001, 66600, 'prize_cash', 'recycle', 'l30-fixture-baseline');
    const before = prizeOf(h);
    assertIdentity(h, '开工');
    const body = { amount_mx: 30000, clabe: '002180000000000009', clabe_name: 'Tester' };
    const r1 = await fetch(h.url + '/api/user/cashout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }).then((r) => r.json());
    assert.strictEqual(r1.code, 200, '首单成功: ' + JSON.stringify(r1).slice(0, 80));
    const after1 = prizeOf(h);
    const fee1 = r1.data.fee_mx;
    assert.strictEqual(before - after1, 30000 + fee1, '冻结恰一次（本金+响应 fee）');
    // 余额不足
    const r2 = await fetch(h.url + '/api/user/cashout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ amount_mx: 999999999, clabe: '002180000000000009', clabe_name: 'T' }) }).then((r) => r.json());
    assert.strictEqual(r2.code, 422, '余额不足 422');
    assert.strictEqual(prizeOf(h), after1, '余额不足不动余额');
    // 第二笔合法提交（不同单号，独立扣款）
    const r3 = await fetch(h.url + '/api/user/cashout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }).then((r) => r.json());
    assert.strictEqual(r3.code, 200);
    assert.notStrictEqual(r3.data.cashout_id, r1.data.cashout_id, '不同单号');
    assertIdentity(h, '两次提交后');
  } finally { await stopApp(h); }
}, { timeout: 45000 });

test('L30 (b) 取消释放：rejected → credit cashout_refund 恰一次（取消后余额含全额退回）；再 rejected 非法迁移 422', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l30-'));
  const h = await startApp({ dbPath: path.join(tmp, 'run.sqlite') });
  const token = signMember(9001, process.env.JWT_SECRET);
  const admin = signAdmin(1, process.env.JWT_SECRET);
    h.db.prepare('UPDATE member SET prize_cash = 0 WHERE id = 9001').run();
    require('../lib/wallet').credit(h.db, 9001, 66600, 'prize_cash', 'recycle', 'l30-fixture-baseline');
  try {
    const r1 = await fetch(h.url + '/api/user/cashout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ amount_mx: 30000, clabe: '002180000000000009', clabe_name: 'T' }) }).then((r) => r.json());
    const frozen = prizeOf(h);
    const rej = await fetch(h.url + `/admin/cashout/${r1.data.cashout_id}/rejected`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin }, body: JSON.stringify({ note: 'cancel test' }) }).then((r) => r.json());
    assert.strictEqual(rej.code, 200, '取消成功');
    const after = prizeOf(h);
    assert.strictEqual(after - frozen, 30000 + r1.data.fee_mx, '释放恰一次（本金+fee 全额退回）');
    assertIdentity(h, '取消后');
    // 再取消：非法迁移（rejected 终态）→ 422 且余额不再变
    const rej2 = await fetch(h.url + `/admin/cashout/${r1.data.cashout_id}/rejected`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin }, body: JSON.stringify({ note: 'x' }) }).then((r) => r.json());
    assert.strictEqual(rej2.code, 422, 'rejected 终态再取消 422');
    assert.strictEqual(prizeOf(h), after, '终态后余额不变');
  } finally { await stopApp(h); }
}, { timeout: 45000 });

test('L30 (c) mock 成功链：approved→paid（mock 态事务内同步回执）无新增扣款；重复 paid 非法迁移；恒等式全程保持', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l30-'));
  const h = await startApp({ dbPath: path.join(tmp, 'run.sqlite') });
  const token = signMember(9001, process.env.JWT_SECRET);
  const admin = signAdmin(1, process.env.JWT_SECRET);
  // 恒等式基线（同 a/b：清夹具无来源余额，重建有来源余额）
  h.db.prepare('UPDATE member SET prize_cash = 0 WHERE id = 9001').run();
  require('../lib/wallet').credit(h.db, 9001, 66600, 'prize_cash', 'recycle', 'l30-fixture-baseline');
  try {
    const r1 = await fetch(h.url + '/api/user/cashout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ amount_mx: 30000, clabe: '002180000000000009', clabe_name: 'T' }) }).then((r) => r.json());
    const frozen = prizeOf(h);
    const ap = await fetch(h.url + `/admin/cashout/${r1.data.cashout_id}/approved`, { method: 'POST', headers: { Authorization: 'Bearer ' + admin }, body: '{}' }).then((r) => r.json());
    assert.strictEqual(ap.code, 200, 'approved');
    assert.strictEqual(prizeOf(h), frozen, 'approved 不动余额');
    const pd = await fetch(h.url + `/admin/cashout/${r1.data.cashout_id}/paid`, { method: 'POST', headers: { Authorization: 'Bearer ' + admin }, body: '{}' }).then((r) => r.json());
    assert.strictEqual(pd.code, 200, 'paid 成功');
    assert.strictEqual(pd.data.status, 'paid');
    assert.ok(pd.data.spei_ref, 'mock 回执号');
    const after = prizeOf(h);
    assert.strictEqual(after, frozen, 'paid 不新增扣款（冻结即扣）');
    // 重复 paid → 非法迁移 422
    const pd2 = await fetch(h.url + `/admin/cashout/${r1.data.cashout_id}/paid`, { method: 'POST', headers: { Authorization: 'Bearer ' + admin }, body: '{}' }).then((r) => r.json());
    assert.strictEqual(pd2.code, 422, '重复 paid 422');
    assertIdentity(h, 'paid 后');
  } finally { await stopApp(h); }
}, { timeout: 45000 });

test('L30 (d) 并发同会员提交（6 路同时）→ 全部入账但各扣各的（无重复/丢失）；恒等式保持', async () => {
  process.env.RATE_LIMIT_MAX = '10000';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l30-'));
  const h = await startApp({ dbPath: path.join(tmp, 'run.sqlite') });
  const token = signMember(9001, process.env.JWT_SECRET);
    h.db.prepare('UPDATE member SET prize_cash = 0 WHERE id = 9001').run();
    require('../lib/wallet').credit(h.db, 9001, 66600, 'prize_cash', 'recycle', 'l30-fixture-baseline');
  try {
    const before = prizeOf(h);
    const jobs = Array.from({ length: 6 }, () => fetch(h.url + '/api/user/cashout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ amount_mx: 30000, clabe: '002180000000000009', clabe_name: 'T' }) }).then((r) => r.json()));
    const results = await Promise.all(jobs);
    const ok = results.filter((r) => r.code === 200);
    const ids = new Set(ok.map((r) => r.data.cashout_id));
    assert.strictEqual(ids.size, ok.length, '单号唯一（无重复单）');
    const feeSum = ok.reduce((s, r) => s + (r.data.fee_mx || 0), 0);
    assert.strictEqual(before - prizeOf(h), ok.length * 30000 + feeSum, `扣款总数=成功单数×本金+各自手续费（${ok.length} 单）`);
    assertIdentity(h, '并发后');
  } finally { await stopApp(h); }
}, { timeout: 45000 });
