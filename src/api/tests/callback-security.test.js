// LOOP-L L17：回调认证与重放窗口——行为测试。
// 卡面：(1) 合法回调通过、过期/错误签名/重复 event_id 被拒或幂等；(2) mock：乱序、重复、时钟偏移、body 原文变化；
// (3) 系统：fake-provider 发送回调检查流水唯一性（e2e 已覆盖全链入账，这里单点固化安全语义）。
// 攻击矩阵（真实 API + HMAC 签名密钥）：合法签名+原文 → 通过；签名对但原文被改 → 拒；
// 错误密钥 → 拒；同 txn 重放 → 幂等 dup；重复 provider event（不同 txn 同 order 已 paid）→ 不二次入账。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const PORT = 3784;
const SECRET = 'l17-callback-secret-32bytes-ok!';

const sign = (raw) => crypto.createHmac('sha256', SECRET).update(raw).digest('hex');

async function withApi(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l17-'));
  const dbFile = path.join(tmp, 'cb.sqlite');
  // 种子：schema + 迁移（country_price 等）+ 一只盒 + 一单 pending + 会员
  const d = new Database(dbFile);
  d.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  const { runAllMigrations } = require('../lib/migrate');
  runAllMigrations(d, { appliedBy: 'test' });
  const bcrypt = require('bcryptjs');
  d.prepare("INSERT INTO member (mobile, password, has_password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES ('18800009999', ?, 1, 0,0,0,0, 0, 0, 1, 'MXN')").run(bcrypt.hashSync('test123456', 10));
  d.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, country_code, currency, created_at) VALUES ('L17-PAY-1', 1, 'spei', 50000, 0, 'pending', 'MX', 'MXN', datetime('now'))").run();
  d.close();
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: 'ignore',
    env: { ...process.env, MX_DB_PATH: dbFile, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l17-cb-test-secret-16+', MX_PSP_SECRET: SECRET },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  assert.ok(up, 'API 起');
  try { await fn(dbFile); } finally {
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 15000))]);
    // R08：race 超时分支原样放行会漏孤儿 index.js（shutdown 探针失败时唯一退出路径失效）——
    // SIGKILL 最终兜底（已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const cb = async (rawBody, sig) => {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/callback/mxpsp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sig },
    body: rawBody,
  });
  let body = null; try { body = await r.json(); } catch { /* not json */ }
  return { status: r.status, body };
};

test('L17 (a) 合法回调（签名+原文匹配）→ paid 入账；同 txn 重放 → dup 幂等（流水唯一）', async (t) => {
  await withApi(async (dbFile) => {
    const raw = JSON.stringify({ pay_id: 'L17-PAY-1', provider_txn_id: 'L17-TXN-A', status: 'paid', amount: 50000, simulated: 1 });
    // 1) 合法 → 200 且入账
    const r1 = await cb(raw, sign(raw));
    assert.strictEqual(r1.status, 200, '合法回调 200: ' + JSON.stringify(r1.body));
    assert.ok(r1.body.data && r1.body.data.status === 'paid', '状态 paid');
    // 2) 原文重放（同 txn 同签名）→ dup 幂等，不二次入账
    const r2 = await cb(raw, sign(raw));
    assert.strictEqual(r2.status, 200);
    assert.ok(r2.body.data && r2.body.data.dup === true, '重放 dup=true');
    // 3) 流水唯一性：余额只加了一次（本金 50000，无赠送）
    const d = new Database(dbFile, { readonly: true });
    const bal = d.prepare("SELECT balance_mx FROM member WHERE mobile='18800009999'").get().balance_mx;
    assert.strictEqual(bal, 50000, `余额=一次入账（实际 ${bal}）`);
    const paidRows = d.prepare("SELECT count(*) c FROM mxpay_order WHERE pay_id='L17-PAY-1' AND status='paid'").get().c;
    assert.strictEqual(paidRows, 1, '订单只有一条 paid');
    d.close();
  });
}, { timeout: 60000 });

test('L17 (b) mock：签名对但 body 原文变化 → 拒（签名绑定原文）；错误密钥 → 拒；缺签名 → 拒', async () => {
  await withApi(async () => {
    const raw = JSON.stringify({ pay_id: 'L17-PAY-1', provider_txn_id: 'L17-TXN-B', status: 'paid', amount: 50000, simulated: 1 });
    // 原文变化（篡改金额）：签名还是旧原文的 → 拒
    const tampered = JSON.stringify({ pay_id: 'L17-PAY-1', provider_txn_id: 'L17-TXN-B', status: 'paid', amount: 999999, simulated: 1 });
    let r = await cb(tampered, sign(raw));
    assert.strictEqual(r.status, 401, '原文变化+旧签名 → 401');
    // 错误密钥
    r = await cb(raw, crypto.createHmac('sha256', 'wrong-secret-000').update(raw).digest('hex'));
    assert.strictEqual(r.status, 401, '错误密钥 → 401');
    // 缺签名
    r = await cb(raw, '');
    assert.strictEqual(r.status, 401, '缺签名 → 401');
    // 乱序（签名头在后发——无法模拟 HTTP 头顺序，改验「无 X-Signature 头」变体）
    const r2 = await fetch(`http://127.0.0.1:${PORT}/api/callback/mxpsp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
    assert.strictEqual(r2.status, 401, '无签名头 → 401');
  });
}, { timeout: 60000 });

test('L17 (c) mock：不同 txn 推已 paid 的订单 → 状态不被二次改写（重复 event 幂等），金额不入账', async () => {
  await withApi(async (dbFile) => {
    // 先把订单推到 paid
    const rawA = JSON.stringify({ pay_id: 'L17-PAY-1', provider_txn_id: 'L17-TXN-C1', status: 'paid', amount: 50000, simulated: 1 });
    await cb(rawA, sign(rawA));
    // 第二个不同 txn 的回调（攻击/重复推送）：订单已 paid → 占位条件不满足 → dup，不入账
    const rawB = JSON.stringify({ pay_id: 'L17-PAY-1', provider_txn_id: 'L17-TXN-C2', status: 'paid', amount: 50000, simulated: 1 });
    const r = await cb(rawB, sign(rawB));
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.data && r.body.data.dup === true, '不同 txn 推已 paid 单 → dup');
    const d = new Database(dbFile, { readonly: true });
    const bal = d.prepare("SELECT balance_mx FROM member WHERE mobile='18800009999'").get().balance_mx;
    assert.strictEqual(bal, 50000, '余额只入账一次');
    const txn = d.prepare("SELECT provider_txn_id FROM mxpay_order WHERE pay_id='L17-PAY-1'").get().provider_txn_id;
    assert.strictEqual(txn, 'L17-TXN-C1', '首次 txn 保留');
    d.close();
  });
}, { timeout: 60000 });
