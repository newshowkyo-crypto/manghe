// PSP 编排层测试（多供应商可插拔：PSP_<CC> 路由 / generic Provider / 回调端点泛化）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const gateway = require('../services/psp-gateway');
const generic = require('../services/psp-gateway/generic');
const { handleCallback } = require('../routes/callback-dlocal');

const ENV_KEYS = ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE', 'MX_PROVIDER', 'MX_PSP_SECRET',
  'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET', 'GENERIC_PSP_LABEL', 'NODE_ENV', 'ALLOW_MOCK_IN_PROD'];
let saved = {};
let realFetch = null;
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; realFetch = globalThis.fetch; });
afterEach(() => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  globalThis.fetch = realFetch;
});

function memDb() {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/019_mxpay_currency')(db); // E06：mxpay_order.currency 列
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.prepare("INSERT INTO member (id, mobile, balance, status) VALUES (1, '18800009999', 0, 1)").run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, currency, created_at, expires_at)
              VALUES ('PGEN1', 1, 'spei', 50000, 0, 'pending', 'MXN', datetime('now'), datetime('now','+30 minutes'))`).run();
  return db;
}

test('编排缺省零回归：MX→mock / CO·CL·PE→dlocal；BR/AR 未开放', () => {
  for (const k of ENV_KEYS) if (saved[k] === undefined) delete process.env[k];
  assert.strictEqual(gateway.resolvePsp('MX'), 'mock');
  assert.strictEqual(gateway.resolvePsp('CO'), 'dlocal');
  assert.strictEqual(gateway.resolvePsp('CL'), 'dlocal');
  assert.strictEqual(gateway.resolvePsp('PE'), 'dlocal');
  assert.strictEqual(gateway.resolvePsp('BR'), null);
  assert.strictEqual(gateway.mxProviderName(), 'mock');
  assert.strictEqual(gateway.channelsForCountry('MX').length, 4); // mock 态含 usdt
});

test('PSP_<CC> 编排：MX→generic / CO→generic / 无效值回落 / MX_PROVIDER=dlocal 兼容', () => {
  process.env.PSP_MX = 'generic';
  assert.strictEqual(gateway.resolvePsp('MX'), 'generic');
  assert.strictEqual(gateway.mxProviderName(), 'generic');
  process.env.PSP_CO = 'generic';
  assert.strictEqual(gateway.resolvePsp('CO'), 'generic');
  process.env.PSP_CL = 'nonexistent';
  assert.strictEqual(gateway.resolvePsp('CL'), 'dlocal'); // 无效回落缺省
  process.env.PSP_PE = 'mock';
  assert.strictEqual(gateway.resolvePsp('PE'), 'dlocal'); // mock 仅 MX 合法
  delete process.env.PSP_MX;
  process.env.MX_PROVIDER = 'dlocal';
  assert.strictEqual(gateway.resolvePsp('MX'), 'dlocal'); // L04 老 env 兼容
});

test('generic：凭证缺 NOT_READY；凭证齐走 REST（形状核对）；响应缺字段 ERR_PSP_SHAPE；usdt 受理层拒', async () => {
  process.env.PSP_MX = 'generic';
  delete process.env.GENERIC_PSP_BASE_URL;
  await assert.rejects(() => gateway.createDeposit('MX', 'spei', 50000, 'PG1'), /ERR_PSP_NOT_READY/);
  process.env.GENERIC_PSP_BASE_URL = 'https://api.friend-d0.example';
  process.env.GENERIC_PSP_API_KEY = 'fk_123';
  process.env.GENERIC_PSP_SECRET = 's'.repeat(32);
  process.env.GENERIC_PSP_LABEL = 'FriendD0';
  let captured = null;
  globalThis.fetch = async (url, opts) => {
    captured = { url, auth: opts.headers.Authorization, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ payment_id: 'GP-777', redirect_url: 'https://pay.friend-d0.example/gp/777' }) };
  };
  const v = await gateway.createDeposit('MX', 'spei', 50000, 'PG2');
  assert.strictEqual(v.provider, 'generic');
  assert.strictEqual(v.provider_label, 'FriendD0');
  assert.strictEqual(v.payment_id, 'GP-777');
  assert.strictEqual(v.currency, 'MXN');
  assert.ok(captured.url.endsWith('/payments'));
  assert.strictEqual(captured.auth, 'Bearer fk_123');
  assert.strictEqual(captured.body.amount_minor, 50000);
  assert.strictEqual(captured.body.order_id, 'PG2');
  assert.ok(captured.body.callback_url.includes('/api/callback/generic'));
  // 通道表剔 usdt + 受理层拒
  assert.deepStrictEqual(gateway.channelsForCountry('MX').map((c) => c.channel), ['spei', 'oxxo', 'card']);
  await assert.rejects(() => gateway.createDeposit('MX', 'usdt', 50000, 'PG3'), /ERR_CHANNEL_UNAVAILABLE_REAL/);
  // 形状不符显式失败
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ foo: 1 }) });
  await assert.rejects(() => gateway.createDeposit('MX', 'spei', 50000, 'PG4'), /ERR_PSP_SHAPE/);
});

test('generic 回调端点：HMAC 验签 + 同构解析 + 原子入账（蛇形/驼峰兼容）', async () => {
  const db = memDb();
  process.env.GENERIC_PSP_SECRET = 's'.repeat(32); // 验签密钥（afterEach 会还原）
  const raw = JSON.stringify({ order_id: 'PGEN1', payment_id: 'GP-777', status: 'PAID', amount: 50000, currency: 'MXN' });
  const sig = crypto.createHmac('sha256', 's'.repeat(32)).update(raw).digest('hex');
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  // 错签名 401 不入账
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-signature': '0'.repeat(64) } }, res, 'generic');
  assert.strictEqual(res.statusCode, 401);
  // 正确签名 → 入账
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-signature': sig } }, res, 'generic');
  assert.strictEqual(res.body.code, 200);
  assert.strictEqual(res.body.data.status, 'paid');
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PGEN1'").get().status, 'paid');
  assert.strictEqual(db.prepare('SELECT balance_mx b FROM member WHERE id=1').get().b, 50000);
  // 驼峰字段兼容
  const raw2 = JSON.stringify({ orderId: 'PX', paymentId: 'GP-9', status: 'PAID', amount: 1, currency: 'MXN' });
  const p = generic.parseCallback(raw2);
  assert.strictEqual(p.pay_id, 'PX');
  assert.strictEqual(p.provider_txn_id, 'GP-9');
});

test('readiness 第 8 项编排化：PSP_MX=generic 凭证齐 → MX 真实收款 ✔', () => {
  const { buildItems } = require('../scripts/commercial-readiness');
  const db = memDb();
  const find = (items) => items.find((i) => i.name.includes('MX 真实收款')); // N57：项改为对象
  process.env.PSP_MX = 'generic';
  process.env.GENERIC_PSP_BASE_URL = 'https://api.friend-d0.example';
  process.env.GENERIC_PSP_API_KEY = 'fk';
  process.env.GENERIC_PSP_SECRET = 's'.repeat(32);
  assert.strictEqual(find(buildItems(db)).ok, true);
  delete process.env.GENERIC_PSP_SECRET;
  assert.strictEqual(find(buildItems(db)).ok, false); // 差 secret 如实 ✘
  delete process.env.PSP_MX;
  delete process.env.GENERIC_PSP_BASE_URL;
  delete process.env.GENERIC_PSP_API_KEY;
  assert.strictEqual(find(buildItems(db)).ok, false); // 缺省 mock ✘
});
