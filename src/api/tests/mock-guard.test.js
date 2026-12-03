// L03：mock-guard 生产禁 mock + 回调验签密钥强制测试
// 注意：本文件整体修改 NODE_ENV，node --test 每文件独立进程，不污染其他测试
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');
// R15（G-90 加载期陷阱）：第 11 行 require routes/callback-mx → lib/db 模块加载即解析
// MX_DB_PATH——宿主无哑路径时 exit(90) 整文件红（裸 node --test 单文件复现）。加载前设哑路径兜底。
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'mockguard-dummy.db');
const guard = require('../lib/mock-guard');
const psp = require('../services/mx-psp');
const sign = require('../services/mx-psp/sign');
const { handleCallback } = require('../routes/callback-mx');

const ENV_KEYS = ['NODE_ENV', 'MX_PSP_SECRET', 'ALLOW_MOCK_IN_PROD'];
let saved = {};
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; });
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const DEV32 = 'dev-mx-psp-secret-0000000000000000000'; // ≥32 位（安全形态）

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  require('../migrations/003_mx_funds_prizes')(db);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.prepare("INSERT INTO member (id, mobile, balance, status) VALUES (1, '18800009999', 0, 1)").run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at)
              VALUES ('PGUARD1', 1, 'spei', 50000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'))`).run();
  return db;
}

function makeRes() {
  const state = { statusCode: 200, body: null };
  return {
    state,
    status(s) { state.statusCode = s; return this; },
    json(b) { state.body = b; return this; },
  };
}

test('非生产：getSecret 返回 dev 值；assertRealOrNonProd 放行（零回归）', () => {
  delete process.env.NODE_ENV;
  delete process.env.MX_PSP_SECRET;
  assert.strictEqual(psp.getSecret(), 'dev-mx-psp-secret');
  assert.strictEqual(guard.assertRealOrNonProd('anything'), undefined);
  assert.strictEqual(guard.isProd(), false);
});

test('生产+逃生门关：无 secret / dev 默认值 / <32 位 → getSecret 抛 ERR_PSP_SECRET_UNSAFE', () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  delete process.env.MX_PSP_SECRET;
  assert.throws(() => psp.getSecret(), /ERR_PSP_SECRET_UNSAFE/);
  process.env.MX_PSP_SECRET = 'dev-mx-psp-secret';
  assert.throws(() => psp.getSecret(), /ERR_PSP_SECRET_UNSAFE/);
  process.env.MX_PSP_SECRET = 'x'.repeat(31);
  assert.throws(() => psp.getSecret(), /ERR_PSP_SECRET_UNSAFE/);
  process.env.MX_PSP_SECRET = 'k'.repeat(32);
  assert.strictEqual(psp.getSecret(), 'k'.repeat(32)); // 32 位通过
});

test('生产+逃生门关：assertRealOrNonProd 抛 ERR_MOCK_IN_PROD(503)', () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  assert.throws(() => guard.assertRealOrNonProd('payout'), (e) => {
    assert.strictEqual(e.code, 'ERR_MOCK_IN_PROD');
    assert.strictEqual(e.businessCode, 503);
    return true;
  });
  // 非生产同调用不抛
  process.env.NODE_ENV = 'development';
  assert.strictEqual(guard.assertRealOrNonProd('payout'), undefined);
});

test('生产+逃生门开（ALLOW_MOCK_IN_PROD=1，仅预发）：mock 放行', () => {
  process.env.NODE_ENV = 'production';
  process.env.ALLOW_MOCK_IN_PROD = '1';
  delete process.env.MX_PSP_SECRET;
  assert.strictEqual(psp.getSecret(), 'dev-mx-psp-secret');
  assert.strictEqual(guard.assertRealOrNonProd('3pl'), undefined);
  assert.strictEqual(guard.mockAllowedInProd(), true);
});

test('callback 路由：生产+密钥不安全 → 503 拒绝，dev 签名不入账', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  delete process.env.MX_PSP_SECRET;
  const db = memDb();
  const raw = JSON.stringify({ pay_id: 'PGUARD1', provider_txn_id: 'TXG1', status: 'paid', amount: 50000 });
  const res = makeRes();
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-signature': sign.signPayload('dev-mx-psp-secret', raw) } }, res);
  assert.strictEqual(res.state.statusCode, 503);
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PGUARD1'").get().status, 'pending');
  assert.strictEqual(db.prepare('SELECT balance_mx b FROM member WHERE id=1').get().b, 0); // 分文未入
});

test('callback 路由：生产+32 位密钥 → 验签正常工作（错签 401，不入账）', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_MOCK_IN_PROD;
  process.env.MX_PSP_SECRET = DEV32;
  const db = memDb();
  const raw = JSON.stringify({ pay_id: 'PGUARD1', provider_txn_id: 'TXG2', status: 'paid', amount: 50000 });
  const res = makeRes();
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-signature': sign.signPayload('dev-mx-psp-secret', raw) } }, res);
  assert.strictEqual(res.state.statusCode, 401); // dev 密钥签的，真密钥验不过
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PGUARD1'").get().status, 'pending');
});
