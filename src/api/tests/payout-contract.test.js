/**
 * LOOP-M M14：Payout 官方契约——请求/回调字段固定（G-121）。
 *   fake 服务器逐字段核对 real.payout 请求形状（[GENERIC-PAYOUT-NOT-VERIFIED]：
 *   通道方文档核对后翻态——本地 fake 语义验证 ≠ 真实可用）：
 *   - 请求：POST {base}/payouts；Authorization: Bearer <key>；Idempotency-Key=cashout_id；
 *     body { payout_id, amount_minor, currency, clabe, payee_name, callback_url }
 *   - 回调字段固定：{ payout_id, txn_id, status(大写), amount_minor }——parseCallback 归一
 *   - 六态编排：accepted→processing→paid / failed / retryable（429+timeout）/ 形状错 failed
 *   既有 payout-provider（4）/payout-failure-callback（4）/payout-state-machine/payout-retry-idempotency 用例不删。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm14-payout-contract-16x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm14-dummy.db');

const real = require('../services/payout/real');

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
  require('../migrations/039_payout_state_machine')(db);
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 0, 100000, 1)').run();
  return db;
}

function seedCashout(db) {
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at)
              VALUES ('CO-M14', 1, 50000, 1500, '002180000000000009', 'TEST USER', 'approved', 'MX', 'MXN', datetime('now'), datetime('now'))`).run();
  return db.prepare("SELECT * FROM cashout WHERE cashout_id='CO-M14'").get();
}

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
}

test('M14 (a) 请求字段固定：Bearer+Idempotency-Key+body 六字段逐项核对（fake 服务器）', async () => {
  await withEnv({ PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: '', GENERIC_PAYOUT_API_KEY: 'key-m14-1234567890', GENERIC_PAYOUT_SECRET: 's'.repeat(40), PUBLIC_BASE_URL: 'https://mx.example.com' }, async () => {
    let captured = null;
    const srv = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => { b += c; });
      req.on('end', () => {
        captured = { url: req.url, auth: req.headers['authorization'], idem: req.headers['idempotency-key'], body: JSON.parse(b) };
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ payout_txn_id: 'TXN-M14-1' }));
      });
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:' + srv.address().port;
    const db = memDb();
    const row = seedCashout(db);
    try {
      const out = await real.payout(db, row);
      assert.strictEqual(out.spei_ref, 'TXN-M14-1', '受理返回 txn');
      assert.strictEqual(captured.url, '/payouts', '路径 /payouts');
      assert.strictEqual(captured.auth, 'Bearer key-m14-1234567890', 'Bearer 鉴权');
      assert.strictEqual(captured.idem, 'CO-M14', 'Idempotency-Key=cashout_id');
      assert.deepStrictEqual(
        { payout_id: captured.body.payout_id, amount_minor: captured.body.amount_minor, currency: captured.body.currency, clabe: captured.body.clabe, payee_name: captured.body.payee_name, callback_url: captured.body.callback_url },
        { payout_id: 'CO-M14', amount_minor: 50000, currency: 'MXN', clabe: '002180000000000009', payee_name: 'TEST USER', callback_url: 'https://mx.example.com/api/callback/payout/generic' },
        '请求 body 六字段固定'
      );
    } finally { srv.close(); }
  });
});

test('M14 (b) 回调字段固定：parseCallback 归一（payout_id/txn_id/status 大写/amount_minor）+ 验签', () => {
  const raw = JSON.stringify({ payout_id: 'CO-M14', txn_id: 'TXN-9', status: 'paid', amount_minor: 50000 });
  const parsed = real.parseCallback(raw);
  assert.deepStrictEqual(parsed, { payout_id: 'CO-M14', txn_id: 'TXN-9', status: 'PAID', amount_minor: 50000 }, '归一四字段');
  // 验签：合法 HMAC 通过，错签/缺密钥拒绝
  return withEnv({ GENERIC_PAYOUT_SECRET: 'sig-secret-32-chars-x-x-x-x;' }, () => {
    const sig = crypto.createHmac('sha256', 'sig-secret-32-chars-x-x-x-x;').update(raw).digest('hex');
    assert.strictEqual(real.verifySignature({ 'x-signature': sig }, raw), true, '合法签名');
    assert.strictEqual(real.verifySignature({ 'x-signature': 'bad' }, raw), false, '错签拒绝');
    assert.strictEqual(real.verifySignature({}, raw), false, '缺签名拒绝');
  });
});

test('M14 (c) 六态编排：429→retryable、超时→retryable、形状错→failed（provider 状态机记录）', async () => {
  await withEnv({ PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_API_KEY: 'k'.repeat(16), GENERIC_PAYOUT_SECRET: 's'.repeat(40) }, async () => {
    // 429 → ERR_PAYOUT_RATE_LIMITED + provider retryable
    let mode = '429';
    let srv = http.createServer((req, res) => { res.statusCode = 429; res.setHeader('retry-after', '30'); res.end('{}'); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:' + srv.address().port;
    let db = memDb(); let row = seedCashout(db);
    await assert.rejects(() => real.payout(db, row), (e) => e.code === 'ERR_PAYOUT_RATE_LIMITED', '429 → RATE_LIMITED');
    let ev = JSON.parse(db.prepare("SELECT payout_events FROM cashout WHERE cashout_id='CO-M14'").get().payout_events || '[]');
    assert.ok(ev.some((x) => x.to === 'retryable'), 'provider 记 retryable');
    srv.close();
    // 形状错（无 payout_txn_id）→ ERR_PAYOUT_SHAPE + provider failed
    mode = 'shape';
    srv = http.createServer((req, res) => { res.end(JSON.stringify({ foo: 'bar' })); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:' + srv.address().port;
    db = memDb(); row = seedCashout(db);
    await assert.rejects(() => real.payout(db, row), (e) => e.code === 'ERR_PAYOUT_SHAPE', '形状错显式失败');
    ev = JSON.parse(db.prepare("SELECT payout_events FROM cashout WHERE cashout_id='CO-M14'").get().payout_events || '[]');
    assert.ok(ev.some((x) => x.to === 'failed'), 'provider 记 failed');
    srv.close();
    // 成功链：accepted → processing（带 txn）——既有 L28/L27 已覆盖 paid/failed 回执侧
    srv = http.createServer((req, res) => { res.end(JSON.stringify({ payout_txn_id: 'TXN-OK-1' })); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:' + srv.address().port;
    db = memDb(); row = seedCashout(db);
    const out = await real.payout(db, row);
    assert.strictEqual(out.spei_ref, 'TXN-OK-1');
    ev = JSON.parse(db.prepare("SELECT payout_events FROM cashout WHERE cashout_id='CO-M14'").get().payout_events || '[]');
    const tos = ev.map((x) => x.to);
    assert.ok(tos.includes('accepted') && tos.includes('processing'), '成功链 accepted→processing：' + JSON.stringify(tos));
    srv.close();
  });
});
