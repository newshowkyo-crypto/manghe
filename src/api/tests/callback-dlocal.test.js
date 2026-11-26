// E07：dLocal 回调端点（D01 原子骨架移植验证）
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const gateway = require('../services/psp-gateway');
const { handleCallback } = require('../routes/callback-dlocal');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  require('../migrations/019_mxpay_currency')(db);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.prepare("INSERT INTO member (id, mobile, balance, status) VALUES (1, '18800008801', 0, 1)").run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, country_code, currency, created_at, expires_at)
              VALUES ('PCO1', 1, 'pse', 15000000, 0, 'pending', 'CO', 'COP', datetime('now'), datetime('now','+30 minutes'))`).run();
  return db;
}

function signed(payload) {
  const raw = JSON.stringify(payload);
  const date = String(Date.now());
  const hash = crypto.createHmac('sha256', 'dev-dlocal-secret').update(`||${date}`).digest('hex'); // login=''/transKey='' → 规范串 = ||date
  return { rawBody: Buffer.from(raw), headers: { 'x-date': date, 'x-hash': hash, 'x-login': '', 'x-trans-key': '' } };
}

function makeRes() {
  const state = { statusCode: 200, body: null };
  return { state, status(s) { state.statusCode = s; return this; }, json(b) { state.body = b; return this; } };
}

test('E07：验签失败 401 不入账', async () => {
  const db = memDb();
  const req = { rawBody: Buffer.from(JSON.stringify({ order_id: 'PCO1', payment_id: 'TXD1', status: 'PAID', currency: 'COP', amount: 15000000 })), headers: { 'x-date': String(Date.now()), 'x-hash': 'badsig' } };
  const res = makeRes();
  await handleCallback(db, req, res);
  assert.strictEqual(res.state.statusCode, 401);
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PCO1'").get().status, 'pending');
});

test('E07：COP 订单入账 + 币种匹配 + FirstDeposit 钩子', async () => {
  const db = memDb();
  const res = makeRes();
  await handleCallback(db, memReq(db), res);
  function memReq() { return signed({ order_id: 'PCO1', payment_id: 'TXD1', status: 'PAID', currency: 'COP', amount: 15000000 }); }
  assert.strictEqual(res.state.body.code, 200);
  assert.strictEqual(res.state.body.data.credited, 15000000);
  assert.strictEqual(res.state.body.data.currency, 'COP');
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 15000000, 'COP 整数 minor 入账');
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PCO1'").get().status, 'paid');
});

test('E07：同 payment_id 重复推送 dup（幂等红线 A4）', async () => {
  const db = memDb();
  const payload = { order_id: 'PCO1', payment_id: 'TXD2', status: 'PAID', currency: 'COP', amount: 15000000 };
  const r1 = makeRes(); await handleCallback(db, signed(payload), r1);
  const r2 = makeRes(); await handleCallback(db, signed(payload), r2);
  assert.strictEqual(r2.state.body.data.dup, true);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 15000000, '只入一次');
});

test('E07：金额不符 failed / 币种不符 failed（E07 新增 currency_mismatch）', async () => {
  let db = memDb();
  let res = makeRes();
  await handleCallback(db, signed({ order_id: 'PCO1', payment_id: 'TXD3', status: 'PAID', currency: 'COP', amount: 14999999 }), res);
  assert.strictEqual(res.state.body.data.reason, 'amount_mismatch');
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PCO1'").get().status, 'failed');
  db = memDb();
  res = makeRes();
  await handleCallback(db, signed({ order_id: 'PCO1', payment_id: 'TXD4', status: 'PAID', currency: 'CLP', amount: 15000000 }), res);
  assert.strictEqual(res.state.body.data.reason, 'currency_mismatch');
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PCO1'").get().status, 'failed');
});

test('E07：D01 自愈移植——credit 失败回滚 pending，修单重推入账', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, country_code, currency, created_at, expires_at)
              VALUES ('PHEAL2', 99999, 'pse', 15000000, 0, 'pending', 'CO', 'COP', datetime('now'), datetime('now','+30 minutes'))`).run();
  const payload = { order_id: 'PHEAL2', payment_id: 'TXHEAL2', status: 'PAID', currency: 'COP', amount: 15000000 };
  const r1 = makeRes();
  let threw = null;
  try { await handleCallback(db, signed(payload), r1); } catch (e) { threw = e; }
  assert.ok(threw, '事务失败向上抛（router 层转 500）');
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PHEAL2'").get().status, 'pending', '占位已回滚');
  db.prepare("UPDATE mxpay_order SET member_id = 1 WHERE pay_id = 'PHEAL2'").run();
  const r2 = makeRes();
  await handleCallback(db, signed(payload), r2);
  assert.strictEqual(r2.state.body.code, 200);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 15000000);
});

test('E07：首充赠送 net 口径（bonus 入账与佣金基数）', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used)
              VALUES ('first_deposit_bonus','首充','coldstart',1,'{"min_deposit_cents":10000000,"bonus_rate_bps":10000,"max_bonus_cents":10000000,"frequency":"once_member"}',0,0)`).run();
  db.prepare("INSERT INTO agency_relation (member_id,parent_id,level,path) VALUES (1,9,1,'9/1')").run();
  db.prepare('INSERT INTO member (id, balance, status) VALUES (9, 0, 1)').run();
  const res = makeRes();
  await handleCallback(db, signed({ order_id: 'PCO1', payment_id: 'TXD5', status: 'PAID', currency: 'COP', amount: 15000000 }), res);
  assert.strictEqual(res.state.body.data.bonus, 10000000, 'COP 100% 封顶');
  assert.strictEqual(res.state.body.data.net, 5000000);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 25000000, '本金+赠送同池');
  const ledger = db.prepare("SELECT base_amount FROM commission_ledger_mx WHERE from_member_id=1").all();
  assert.strictEqual(ledger[0].base_amount, 5000000, '佣金基数=净额');
});
