// Skydropx 3PL + generic 代付出金测试（编排版）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
process.env.MX_DB_PATH = path.join(require('node:os').tmpdir(), 'skydropx-payout-real-' + process.pid + '.db');
const threePL = require('../services/3pl');
const skydropx = require('../services/3pl/skydropx');
const payoutReal = require('../services/payout/real');
const cashoutLib = require('../lib/cashout');
const { handleCallback: payoutCallback } = (() => { return { handleCallback: null }; })() || {};

const ENV_KEYS = ['TPL_MODE', 'SKYDROPX_API_KEY', 'SKYDROPX_URL', 'PAYOUT_MODE', 'PAYOUT_PROVIDER',
  'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET', 'NODE_ENV', 'ALLOW_MOCK_IN_PROD', 'MX_PSP_SECRET'];
let saved = {};
let realFetch = null;
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; realFetch = globalThis.fetch; });
afterEach(() => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  globalThis.fetch = realFetch;
});

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/007_mx_kyc')(db);
  require('../migrations/016_mx_cashout_boost')(db);
  require('../migrations/019_mxpay_currency')(db);
  require('../migrations/023_cashout_country')(db);
  require('../migrations/039_payout_state_machine')(db);
  require('../migrations/027_cashout_response')(db); // 代付回执列
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 0, 100000, 1)').run();
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at)
              VALUES ('CO-GP', 1, 50000, 1500, '002180000000000009', 'TEST', 'approved', 'MX', 'MXN', datetime('now'), datetime('now'))`).run();
  return db;
}

// ===== Skydropx =====
test('skydropx：凭证缺 NOT_READY；配齐走 /v1/shipments（地址/包裹字段）；SHAPE 显式失败；advance 不推步', async () => {
  process.env.TPL_MODE = 'skydropx';
  delete process.env.SKYDROPX_API_KEY;
  await assert.rejects(() => threePL.createLabel('estafeta'), /ERR_3PL_NOT_READY/);
  process.env.SKYDROPX_API_KEY = 'sdk_test';
  process.env.SKYDROPX_URL = 'https://pro.skydropx.test';
  let captured = null;
  globalThis.fetch = async (url, opts) => {
    captured = { url: String(url), body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ data: { tracking_number: 'SKY123456' } }) };
  };
  const label = await threePL.createLabel('estafeta', { address: { name: 'Juan', phone: '5512345678', street: 'Calle 1', city: 'CDMX', state: 'CDMX', postcode: '01000' }, parcel: { weight_kg: 1, description: 'premio' } });
  assert.strictEqual(label, 'SKY123456');
  assert.ok(captured.url.includes('/v1/shipments'));
  assert.strictEqual(captured.body.destination_address.name, 'Juan');
  assert.strictEqual(captured.body.destination_address.postal_code, '01000');
  assert.strictEqual(threePL.advance('queued'), 'queued'); // 真实态不推步
  // 形状不符
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ foo: 1 }) });
  await assert.rejects(() => threePL.createLabel('estafeta', {}), /ERR_3PL_SHAPE/);
});

test('skydropx：trackView 查 provider 并回 provider_status', async () => {
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_API_KEY = 'sdk_test';
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: 'en_transito' }) });
  const view = await threePL.trackView({ shipping_id: 'S1', label_no: 'SKY1', carrier: 'estafeta', status: 'queued' });
  assert.strictEqual(view.provider_status, 'en_transito');
  assert.strictEqual(view.status, 'queued');
});

// ===== generic 代付出金（D-J2 两步：路由层预创建 → transition 落 paid） =====
test('payout real：凭证缺 NOT_READY；无预创建 transition 拒绝（PRECREATE）；预创建成功 → paid+spei_ref；预创建失败 → approved 可重试', async () => {
  process.env.PAYOUT_MODE = 'real';
  delete process.env.GENERIC_PAYOUT_BASE_URL;
  const payoutSvc = require('../services/payout');
  const db0 = memDb();
  const row0 = db0.prepare("SELECT * FROM cashout WHERE cashout_id='CO-GP'").get();
  await assert.rejects(() => payoutSvc.real.payout(db0, row0), /ERR_PAYOUT_NOT_READY/);
  // 无预创建直接 transition → 拒绝（防无回执 paid）
  assert.throws(() => cashoutLib.transition(db0, 'CO-GP', 'paid', { admin_id: 9 }), /ERR_PAYOUT_PRECREATE_REQUIRED/);
  assert.strictEqual(db0.prepare("SELECT status FROM cashout WHERE cashout_id='CO-GP'").get().status, 'approved');

  process.env.PAYOUT_PROVIDER = 'generic';
  process.env.GENERIC_PAYOUT_BASE_URL = 'https://api.d0-payout.test';
  process.env.GENERIC_PAYOUT_API_KEY = 'pk';
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  assert.strictEqual(payoutReal.ready(), true);
  let captured = null;
  globalThis.fetch = async (url, opts) => {
    captured = { url: String(url), auth: opts.headers.Authorization, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ payout_txn_id: 'PTX-88' }) };
  };
  // 两步：预创建（事务外 async）→ transition 落 paid
  const db = memDb();
  const row = db.prepare("SELECT * FROM cashout WHERE cashout_id='CO-GP'").get();
  const pre = await payoutSvc.real.payout(db, row);
  assert.strictEqual(pre.spei_ref, 'PTX-88');
  cashoutLib.transition(db, 'CO-GP', 'paid', { admin_id: 9, payoutResult: pre });
  const after = db.prepare("SELECT status, spei_ref FROM cashout WHERE cashout_id='CO-GP'").get();
  assert.strictEqual(after.status, 'paid');
  assert.strictEqual(after.spei_ref, 'PTX-88');
  assert.ok(captured.url.endsWith('/payouts'));
  assert.strictEqual(captured.auth, 'Bearer pk');
  assert.strictEqual(captured.body.amount_minor, 50000);
  assert.strictEqual(captured.body.clabe, '002180000000000009');
  assert.strictEqual(captured.body.currency, 'MXN');
  // 预创建形状不符 → 抛错，状态留 approved（可重试）
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ foo: 1 }) });
  const db2 = memDb();
  const row2 = db2.prepare("SELECT * FROM cashout WHERE cashout_id='CO-GP'").get();
  await assert.rejects(() => payoutSvc.real.payout(db2, row2), /ERR_PAYOUT_SHAPE/);
  assert.strictEqual(db2.prepare("SELECT status FROM cashout WHERE cashout_id='CO-GP'").get().status, 'approved');
});

test('payout 回调端点：HMAC 验签 + 回执落 cashout.response（paid 终态不反转）', async () => {
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  const { handleCallback } = require('../routes/callback-payout');
  const db = memDb();
  db.prepare("UPDATE cashout SET status='paid', spei_ref='PTX-88' WHERE cashout_id='CO-GP'").run();
  const raw = JSON.stringify({ payout_id: 'CO-GP', txn_id: 'PTX-88', status: 'PAID', amount_minor: 50000, currency: 'MXN' });
  const sig = crypto.createHmac('sha256', 's'.repeat(32)).update(raw).digest('hex');
  const mk = (headers) => {
    const state = { statusCode: 200, body: null };
    const res = { status(c) { state.statusCode = c; return this; }, json(b) { state.body = b; return this; } };
    return { state, res, req: { rawBody: Buffer.from(raw), headers } };
  };
  const incomplete = mk({});
  incomplete.req.rawBody = Buffer.from(JSON.stringify({ payout_id: 'CO-GP', txn_id: 'PTX-88', status: 'PAID', amount_minor: 50000 }));
  incomplete.req.headers['x-signature'] = crypto.createHmac('sha256', 's'.repeat(32)).update(incomplete.req.rawBody).digest('hex');
  await handleCallback(db, incomplete.req, incomplete.res);
  assert.strictEqual(incomplete.state.statusCode, 422, '回执缺币种必须拒绝');
  const ok = mk({ 'x-signature': sig });
  await handleCallback(db, ok.req, ok.res);
  assert.strictEqual(ok.body !== undefined || ok.state.body.code, 200, JSON.stringify(ok.state));
  assert.strictEqual(ok.state.body.code, 200);
  const row = db.prepare("SELECT status, response FROM cashout WHERE cashout_id='CO-GP'").get();
  assert.strictEqual(row.status, 'paid'); // 终态不反转
  assert.ok(String(row.response).includes('payout_paid_ok'), String(row.response));
  // 错签 401 且不改 response
  const bad = mk({ 'x-signature': 'bad' });
  await handleCallback(db, bad.req, bad.res);
  assert.strictEqual(bad.state.statusCode, 401);
  // 非 PAID 状态：记 payout_failed 回执仍不反转
  const rawF = JSON.stringify({ payout_id: 'CO-GP', txn_id: 'PTX-88', status: 'FAILED', amount_minor: 50000, currency: 'MXN' });
  const sigF = crypto.createHmac('sha256', 's'.repeat(32)).update(rawF).digest('hex');
  const f = { state: { statusCode: 200, body: null }, req: { rawBody: Buffer.from(rawF), headers: { 'x-signature': sigF } } };
  f.res = { status(c) { f.state.statusCode = c; return this; }, json(b) { f.state.body = b; return this; } };
  await handleCallback(db, f.req, f.res);
  assert.strictEqual(f.state.body.code, 200);
  const rowF = db.prepare("SELECT status, response FROM cashout WHERE cashout_id='CO-GP'").get();
  assert.strictEqual(rowF.status, 'paid'); // 仍不反转（人工对账）
  assert.ok(String(rowF.response).includes('payout_failed'));
});
