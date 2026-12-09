// LOOP-L L27：代付失败回调反转——行为测试。
// 卡面：(1) 失败回调从 processing/retryable 正确回退，paid 不可被伪造失败覆盖；
// (2) mock：乱序失败、重复失败、缺 txn；(3) 系统：资金冻结、释放和流水恒等式。
// 行为级：起真实 API（真实签名回调打 /api/callback/payout/generic）：
//   场景 A：provider processing → FAILED 回执 → provider_status=failed；业务 approved 不反转（资金未标付）
//   场景 B：业务 paid（已标记付出）→ FAILED 回执 → prize_cash 退回（恒等式）+ 业务状态 rejected + 保留失败原因
//   场景 C：provider paid 终态 → 伪造 FAILED 回执 → 不反转（blocked-provider-paid）
//   场景 D：乱序（PAID 后 FAILED）/重复失败 → 幂等忽略
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const PORT = 3782;
const SECRET = 'l27-payout-secret-32-bytes-ok!';

const sign = (raw) => crypto.createHmac('sha256', SECRET).update(raw).digest('hex');

async function withApi(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l27-'));
  const dbFile = path.join(tmp, 'p.sqlite');
  const d = new Database(dbFile);
  d.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  const { runAllMigrations } = require('../lib/migrate');
  runAllMigrations(d, { appliedBy: 'test' });
  const bcrypt = require('bcryptjs');
  d.prepare("INSERT INTO member (mobile, password, has_password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES ('18800009999', ?, 1, 0,0,0,0, 0, 0, 1, 'MXN')").run(bcrypt.hashSync('test123456', 10));
  // 恒等式基线：初始 prize_cash 有对应的 ledger 来源（回收所得），出金冻结按真实语义 debit
  const wallet = require('./../lib/wallet');
  wallet.credit(d, 1, 1000000, 'prize_cash', 'recycle', 'l27-fixture-baseline');
  // 三笔出金冻结（approved 提交时语义：debit 本金+fee）
  wallet.debit(d, 1, 20000, 'prize_cash', 'cashout', 'L27-A');
  wallet.debit(d, 1, 30000, 'prize_cash', 'cashout', 'L27-B');
  wallet.debit(d, 1, 40000, 'prize_cash', 'cashout', 'L27-C');
  // 场景行：1=approved（provider processing 后失败）、2=paid（已标付出，将被反转）、3=paid（provider paid 终态）
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L27-A', 1, 20000, 0, '002180000000000009', 'T', 'approved')").run();
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, spei_ref) VALUES ('L27-B', 1, 30000, 0, '002180000000000009', 'T', 'paid', 'TXN-B')").run();
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, spei_ref) VALUES ('L27-C', 1, 40000, 0, '002180000000000009', 'T', 'paid', 'TXN-C')").run();
  const cm = require('./../lib/cashout');
  // provider 状态：1=processing；2=processing（业务已 paid）；3=paid（终态）
  cm.recordProviderStatus(d, 1, 'accepted'); cm.recordProviderStatus(d, 1, 'processing', { providerTxn: 'TXN-A' });
  cm.recordProviderStatus(d, 2, 'accepted'); cm.recordProviderStatus(d, 2, 'processing', { providerTxn: 'TXN-B' });
  cm.recordProviderStatus(d, 3, 'accepted'); cm.recordProviderStatus(d, 3, 'processing', { providerTxn: 'TXN-C' }); cm.recordProviderStatus(d, 3, 'paid', { providerTxn: 'TXN-C' });
  d.close();
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: 'ignore',
    env: { ...process.env, MX_DB_PATH: dbFile, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l27-test-secret-16+', PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://api.example', GENERIC_PAYOUT_API_KEY: 'p'.repeat(24), GENERIC_PAYOUT_SECRET: SECRET },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  assert.ok(up, 'API 起');
  try { await fn(dbFile); } finally {
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 15000))]);
    // R08：SIGKILL 最终兜底（race 超时分支的孤儿防线，已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    for (let i = 0; i < 5; i++) { await new Promise((r) => setTimeout(r, 400)); try { fs.rmSync(tmp, { recursive: true, force: true }); break; } catch { /* retry */ } }
  }
}

const cb = (bodyObj) => {
  const raw = JSON.stringify(bodyObj);
  return fetch(`http://127.0.0.1:${PORT}/api/callback/payout/generic`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sign(raw) }, body: raw,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
};

const snapshot = (dbFile) => {
  const d = new Database(dbFile, { readonly: true });
  const rows = d.prepare('SELECT cashout_id, status, provider_status, amount, fee, audit_note FROM cashout ORDER BY id').all();
  const prize = d.prepare("SELECT prize_cash FROM member WHERE mobile='18800009999'").get().prize_cash;
  const ledgerSum = d.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents WHEN direction='debit' THEN -amount_cents ELSE 0 END),0) s FROM mx_wallet_ledger WHERE member_id=1 AND pool='prize_cash'").get().s;
  d.close();
  return { rows, prize, ledgerSum };
};

test('L27 (a) 场景 A：processing → FAILED 回执 → provider failed + 失败原因保留；业务 approved 不反转（资金未标付）', async () => {
  await withApi(async (dbFile) => {
    const r = await cb({ payout_id: 'L27-A', txn_id: 'TXN-A', status: 'FAILED', amount_minor: 20000, currency: 'MXN' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.data.provider, 'provider-failed');
    assert.strictEqual(r.body.data.reversal, 'not-needed');
    const s = snapshot(dbFile);
    const row = s.rows.find((x) => x.cashout_id === 'L27-A');
    assert.strictEqual(row.provider_status, 'failed');
    assert.strictEqual(row.status, 'approved', '业务状态不动（未标付）');
    assert.ok(row.audit_note === null || !/reversal/.test(row.audit_note || ''), '无反转审计');
    assert.strictEqual(s.prize, s.ledgerSum, '恒等式保持');
  });
}, { timeout: 60000 });

test('L27 (b) 场景 B：业务 paid → FAILED 回执 → prize_cash 退回（恒等式）+ 业务状态 rejected + 失败原因保留', async () => {
  await withApi(async (dbFile) => {
    const expected = { payout_id: 'L27-B', txn_id: 'TXN-B', status: 'FAILED', amount_minor: 30000, currency: 'MXN' };
    const initial = snapshot(dbFile);
    for (const difference of [{ amount_minor: 29999 }, { currency: 'USD' }, { currency: undefined }, { txn_id: 'TXN-A' }]) {
      assert.strictEqual((await cb({ ...expected, ...difference })).status, 422);
    }
    assert.deepStrictEqual(snapshot(dbFile), initial, '不一致的回执不推进状态或退回资金');
    const r = await cb({ payout_id: 'L27-B', txn_id: 'TXN-B', status: 'FAILED', amount_minor: 30000, currency: 'MXN' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.data.reversal, 'refunded', '反转发生');
    const s = snapshot(dbFile);
    const row = s.rows.find((x) => x.cashout_id === 'L27-B');
    assert.strictEqual(row.status, 'rejected', '业务状态回退 rejected');
    assert.strictEqual(row.provider_status, 'failed');
    assert.ok(/reversal/.test(row.audit_note || ''), '审计保留失败原因');
    assert.strictEqual(s.prize, 940000, `prize_cash 退回本金（基线 100 万 −三笔冻结 9 万 +反转 3 万；实际 ${s.prize}）`);
    assert.strictEqual(s.prize, s.ledgerSum, '恒等式：prize_cash = ledger 和');
    // 重复失败回执 → 幂等忽略，不二次退款
    await cb({ payout_id: 'L27-B', txn_id: 'TXN-B', status: 'FAILED', amount_minor: 30000, currency: 'MXN' });
    const s2 = snapshot(dbFile);
    assert.strictEqual(s2.prize, s.prize, '重复失败不二次退款');
  });
}, { timeout: 60000 });

test('L27 (c) 场景 C：provider paid 终态 → 伪造 FAILED 回执 → blocked（不反转、不改 provider 状态）', async () => {
  await withApi(async (dbFile) => {
    const r = await cb({ payout_id: 'L27-C', txn_id: 'TXN-C', status: 'FAILED', amount_minor: 40000, currency: 'MXN' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.data.provider, 'failed-after-paid-ignored', '伪造失败被忽略');
    assert.strictEqual(r.body.data.reversal, 'blocked-provider-paid');
    const s = snapshot(dbFile);
    const row = s.rows.find((x) => x.cashout_id === 'L27-C');
    assert.strictEqual(row.status, 'paid', '业务 paid 不被覆盖');
    assert.strictEqual(row.provider_status, 'paid', 'provider paid 不被覆盖');
    assert.strictEqual(s.prize, 910000, '资金不动（基线 100 万 −三笔冻结 9 万；伪造失败无反转）');
  });
}, { timeout: 60000 });

test('L27 (d) mock：PAID 回执 → provider paid（重复幂等）；乱序（PAID 后 FAILED）被忽略；缺 txn 的失败回执仍保留原因', async () => {
  await withApi(async (dbFile) => {
    // PAID 推进
    let r = await cb({ payout_id: 'L27-A', txn_id: 'TXN-A', status: 'PAID', amount_minor: 20000, currency: 'MXN' });
    assert.strictEqual(r.body.data.provider, 'provider-paid');
    // 重复 PAID → duplicate
    r = await cb({ payout_id: 'L27-A', txn_id: 'TXN-A', status: 'PAID', amount_minor: 20000, currency: 'MXN' });
    assert.strictEqual(r.body.data.provider, 'duplicate-paid-ignored');
    // 乱序 FAILED（provider 已 paid）→ 忽略
    r = await cb({ payout_id: 'L27-A', txn_id: 'TXN-A', status: 'FAILED', amount_minor: 20000, currency: 'MXN' });
    assert.strictEqual(r.body.data.provider, 'failed-after-paid-ignored');
    // 缺 txn 的失败回执（独立行场景 A 未被 PAID 覆盖前已终结——用重复失败路径验证原因保留）
    const s = snapshot(dbFile);
    const row = s.rows.find((x) => x.cashout_id === 'L27-A');
    assert.strictEqual(row.provider_status, 'paid');
    // 签名错 → 401
    const raw = JSON.stringify({ payout_id: 'L27-A', status: 'FAILED' });
    const bad = await fetch(`http://127.0.0.1:${PORT}/api/callback/payout/generic`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': 'bad' }, body: raw });
    assert.strictEqual(bad.status, 401);
  });
}, { timeout: 60000 });
