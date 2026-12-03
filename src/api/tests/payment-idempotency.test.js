// LOOP-L L23：收款幂等与钱包对账——行为测试。
// 卡面：(1) 重复请求、并发回调、同 txn 不重复入账；(2) mock：事务中断、重复 provider response、数据库 busy；
// (3) 系统：充值、开盒余额、回购流水恒等式核对（balance_mx = Σ ledger 有符号和，G-77）。
// 并发：N 个同 txn 回调同时打到真实 API → 恰好一个入账，其余 dup；balance 与 ledger 恒等式保持。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const PORT = 3783;
const SECRET = 'l23-idempotency-secret-32b-ok';

const sign = (raw) => crypto.createHmac('sha256', SECRET).update(raw).digest('hex');

async function withApi(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l23-'));
  const dbFile = path.join(tmp, 'idem.sqlite');
  const d = new Database(dbFile);
  d.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  const { runAllMigrations } = require('../lib/migrate');
  runAllMigrations(d, { appliedBy: 'test' });
  const bcrypt = require('bcryptjs');
  d.prepare("INSERT INTO member (mobile, password, has_password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES ('18800009999', ?, 1, 0,0,0,0, 0, 0, 1, 'MXN')").run(bcrypt.hashSync('test123456', 10));
  d.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, country_code, currency, created_at) VALUES ('L23-PAY-1', 1, 'spei', 50000, 0, 'pending', 'MX', 'MXN', datetime('now'))").run();
  // 最小在售盒（c 用例开盒/回购链）：extra_config.mxfair 槽位参数 + 单奖品 mx_meta 自包含（fair 流程读它）
  d.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8001, 'L23 Box', 10000, 1, ?)").run(
    JSON.stringify({ mx: { price_cents: 10000 } }));
  d.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, rate, prize_value, stock, status, mx_meta) VALUES (90001, 8001, 'L23 Prize', 100, 120, -1, 1,
    '{"goods_id":70001,"value_cents":12000,"odds_bps":10000,"fulfill_type":"digital","cashout_rate_bps":9000}')`).run();
  d.close();
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: 'ignore',
    env: { ...process.env, MX_DB_PATH: dbFile, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l23-idem-test-secret-16+', MX_PSP_SECRET: SECRET },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  assert.ok(up, 'API 起');
  try { await fn(dbFile); } finally {
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 15000))]);
    // R08：race 超时分支 SIGKILL 兜底（shutdown 探针失败时的孤儿防线，已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    // Windows：句柄释放有延迟——重试删除（最多 5 次）；失败留待进程退出，不阻塞判定
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 400));
      try { fs.rmSync(tmp, { recursive: true, force: true }); break; } catch (e) { if (i === 4) console.error('[l23] 清理失败（留待 OS 清理）:', e.code); }
    }
  }
}

const callback = (rawBody) => fetch(`http://127.0.0.1:${PORT}/api/callback/mxpsp`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sign(rawBody) }, body: rawBody,
}).then(async (r) => ({ status: r.status, body: await r.json() }));

test('L23 (a) 并发回调：8 个同 txn 请求同时到达 → 恰一次入账，其余 dup；余额与订单唯一', async () => {
  await withApi(async (dbFile) => {
    const raw = JSON.stringify({ pay_id: 'L23-PAY-1', provider_txn_id: 'L23-TXN-X', status: 'paid', amount: 50000, simulated: 1 });
    const results = await Promise.all(Array.from({ length: 8 }, () => callback(raw)));
    const paid = results.filter((r) => r.body.data && r.body.data.status === 'paid');
    const dups = results.filter((r) => r.body.data && r.body.data.dup === true);
    assert.strictEqual(paid.length, 1, `恰一次入账（实际 ${paid.length}）`);
    assert.strictEqual(paid.length + dups.length, 8, `其余全部 dup（${dups.length}）`);
    // 恒等式：balance_mx = Σ ledger 有符号和（充值池）
    const d = new Database(dbFile, { readonly: true });
    const bal = d.prepare("SELECT balance_mx FROM member WHERE mobile='18800009999'").get().balance_mx;
    assert.strictEqual(bal, 50000, `余额=一次入账（实际 ${bal}）`);
    const ledgerSum = d.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents WHEN direction='debit' THEN -amount_cents ELSE 0 END),0) s FROM mx_wallet_ledger WHERE member_id=1 AND pool='balance'").get().s;
    assert.strictEqual(ledgerSum, bal, `恒等式 ledger 和 ${ledgerSum} = 余额 ${bal}`);
    d.close();
  });
}, { timeout: 60000 });

test('L23 (b) mock：重复 provider response（两次回调不同 nonce 同 txn）+ 乱序（先 failed 后 paid）→ 最终状态由占位条件决定，不双写', async () => {
  await withApi(async (dbFile) => {
    // 先 paid
    const rawPaid = JSON.stringify({ pay_id: 'L23-PAY-1', provider_txn_id: 'L23-TXN-Y', status: 'paid', amount: 50000, simulated: 1 });
    await callback(rawPaid);
    // 再来一个「同 txn 但 status=failed」的乱序回调（重复 provider response 变体）→ 订单已 paid，占位条件不满足 → 不改写
    const rawFailed = JSON.stringify({ pay_id: 'L23-PAY-1', provider_txn_id: 'L23-TXN-Y', status: 'failed', amount: 50000, simulated: 1 });
    const r = await callback(rawFailed);
    const d = new Database(dbFile, { readonly: true });
    const st = d.prepare("SELECT status FROM mxpay_order WHERE pay_id='L23-PAY-1'").get().status;
    assert.strictEqual(st, 'paid', `乱序失败回调不反转已入账（当前卡面 L27 扩展状态机；占位保证不双写）`);
    const bal = d.prepare("SELECT balance_mx FROM member WHERE mobile='18800009999'").get().balance_mx;
    assert.strictEqual(bal, 50000);
    d.close();
  });
}, { timeout: 60000 });

test('L23 (c) 恒等式核对（系统级）：充值→开盒→回购全链后 balance 与 prize_cash 两池各自 ledger 和相等', async () => {
  await withApi(async (dbFile) => {
    // 充值入账（先断言成功）
    const raw = JSON.stringify({ pay_id: 'L23-PAY-1', provider_txn_id: 'L23-TXN-Z', status: 'paid', amount: 50000, simulated: 1 });
    const credited = await callback(raw);
    assert.ok(credited.body.data && credited.body.data.status === 'paid', '充值入账: ' + JSON.stringify(credited.body).slice(0, 100));
    // 登录 → 开一只盒 → 回购全部
    const login = await fetch(`http://127.0.0.1:${PORT}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: JSON.stringify({ mobile: '18800009999', password: 'test123456' }) }).then((r) => r.json());
    const token = login.data.token;
    assert.ok(token, '登录');
    const open = await fetch(`http://127.0.0.1:${PORT}/api/fair/open`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ box_id: 8001, client_seed: 'l23', count: 1 }) }).then((r) => r.json());
    assert.strictEqual(open.code, 200, '开盒成功: ' + JSON.stringify(open).slice(0, 80));
    const items = await fetch(`http://127.0.0.1:${PORT}/api/user/prize_items`, { headers: { Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token } }).then((r) => r.json());
    const prizeIds = (items.data.items || []).map((i) => i.prize_id);
    if (prizeIds.length) {
      await fetch(`http://127.0.0.1:${PORT}/api/recycle`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ items: prizeIds.map((id) => ({ user_goods_id: id })) }) });
    }
    // 恒等式：balance 与 prize_cash 各自 = ledger 有符号和
    const d = new Database(dbFile, { readonly: true });
    const m = d.prepare("SELECT balance_mx, prize_cash FROM member WHERE mobile='18800009999'").get();
    for (const pool of ['balance', 'prize_cash']) {
      const sum = d.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents WHEN direction='debit' THEN -amount_cents ELSE 0 END),0) s FROM mx_wallet_ledger WHERE member_id=1 AND pool=?").get(pool).s;
      const actual = pool === 'balance' ? m.balance_mx : m.prize_cash;
      assert.strictEqual(sum, actual, `恒等式 ${pool}: ledger 和 ${sum} = 余额 ${actual}`);
    }
    d.close();
  });
}, { timeout: 60000 });
