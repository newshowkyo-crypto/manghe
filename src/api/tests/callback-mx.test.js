// 回调幂等入账测试（任务卡 J14）
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const psp = require('../services/mx-psp');
const sign = require('../services/mx-psp/sign');
const { handleCallback } = require('../routes/callback-mx');

function memDb() {
  const db = new Database(':memory:');
  // 003 会 ALTER member/goods/prize_record，最小表先行
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  require('../migrations/003_mx_funds_prizes')(db); // mxpay_order/cashout/digital_code + 双池列
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.prepare("INSERT INTO member (id, mobile, balance, status) VALUES (1, '18800009999', 0, 1)").run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at)
              VALUES ('PTEST1', 1, 'spei', 50000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'))`).run();
  return db;
}

function makeReq(payload, overrideSig) {
  const raw = JSON.stringify(payload);
  return {
    rawBody: Buffer.from(raw),
    headers: { 'x-signature': overrideSig !== undefined ? overrideSig : sign.signPayload(psp.getSecret(), raw) },
  };
}

function makeRes() {
  const state = { statusCode: 200, body: null };
  return {
    state,
    status(s) { state.statusCode = s; return this; },
    json(b) { state.body = b; return this; },
  };
}

test('验签失败 401 且不入账', async () => {
  const db = memDb();
  const res = makeRes();
  await handleCallback(db, makeReq({ pay_id: 'PTEST1', provider_txn_id: 'TX1', status: 'paid', amount: 50000 }, 'badsig'), res);
  assert.strictEqual(res.state.statusCode, 401);
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PTEST1'").get().status, 'pending');
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id=1').get().balance, 0);
});

test('首笔回调入账：order=paid + balance 增加 + 活动赠送 + 佣金 frozen', async () => {
  const db = memDb();
  // 首充活动配置（J11 seed 默认值语义：min 10000, 100%, cap 10000）
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used)
              VALUES ('first_deposit_bonus','首充','coldstart',1,'{"min_deposit_cents":10000,"bonus_rate_bps":10000,"max_bonus_cents":10000,"frequency":"once_member"}',0,0)`).run();
  // 会员 D 的上级链（佣金验证）
  db.prepare("INSERT INTO agency_relation (member_id,parent_id,level,path) VALUES (1,9,1,'9/1')").run();
  db.prepare('INSERT INTO member (id, balance, status) VALUES (9, 0, 1)').run();

  const res = makeRes();
  await handleCallback(db, makeReq({ pay_id: 'PTEST1', provider_txn_id: 'TXN1', status: 'paid', amount: 50000 }), res);
  assert.strictEqual(res.state.body.code, 200);
  assert.strictEqual(res.state.body.data.credited, 50000);
  assert.strictEqual(res.state.body.data.bonus, 10000); // 100% 封顶 MX$100
  assert.strictEqual(res.state.body.data.net, 40000);   // 净充值口径
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id=1').get().balance, 60000); // 本金+赠送同池（红线 A1）
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PTEST1'").get().status, 'paid');
  const ledger = db.prepare("SELECT * FROM commission_ledger_mx WHERE from_member_id=1").all();
  assert.strictEqual(ledger.length, 1);
  assert.strictEqual(ledger[0].base_amount, 40000); // 佣金基数=净充值
  const telog = db.prepare("SELECT event FROM track_event_log WHERE channel='capi'").all();
  assert.strictEqual(telog[0].event, 'FirstDeposit');
});

test('同 txn 重复推送只入账一次（dup:true）', async () => {
  const db = memDb();
  const payload = { pay_id: 'PTEST1', provider_txn_id: 'TXN1', status: 'paid', amount: 50000 };
  const r1 = makeRes(); await handleCallback(db, makeReq(payload), r1);
  const r2 = makeRes(); await handleCallback(db, makeReq(payload), r2);
  assert.strictEqual(r2.state.body.data.dup, true);
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id=1').get().balance, 50000); // 只加一次（无活动配置）
});

test('金额不符拒入账并标 failed', async () => {
  const db = memDb();
  const res = makeRes();
  await handleCallback(db, makeReq({ pay_id: 'PTEST1', provider_txn_id: 'TXN9', status: 'paid', amount: 49999 }), res);
  assert.strictEqual(res.state.body.data.reason, 'amount_mismatch');
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PTEST1'").get().status, 'failed');
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id=1').get().balance, 0);
});

test('过期单转 expired；迟到 paid 回调仍入账', async () => {
  const db = memDb();
  const { startExpiryJob } = require('../routes/callback-mx');
  db.prepare("UPDATE mxpay_order SET expires_at = datetime('now','-1 minute') WHERE pay_id='PTEST1'").run();
  const timer = startExpiryJob(db);
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PTEST1'").get().status, 'expired');
  clearInterval(timer);
  // 迟到回调（真实 OXXO 场景）
  const res = makeRes();
  await handleCallback(db, makeReq({ pay_id: 'PTEST1', provider_txn_id: 'TXNLATE', status: 'paid', amount: 50000 }), res);
  assert.strictEqual(res.state.body.data.credited, 50000);
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id=1').get().balance, 50000);
});

test('FirstDeposit vs Purchase 判定', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, status)
              VALUES ('PTEST0', 1, 'card', 30000, 'paid')`).run(); // 已有历史 paid
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, status)
              VALUES ('PTEST2', 1, 'spei', 50000, 'pending')`).run();
  const res = makeRes();
  await handleCallback(db, makeReq({ pay_id: 'PTEST2', provider_txn_id: 'TXN2', status: 'paid', amount: 50000 }), res);
  const telog = db.prepare("SELECT event FROM track_event_log WHERE channel='capi' AND member_id=1 ORDER BY id DESC LIMIT 1").get();
  assert.strictEqual(telog.event, 'Purchase'); // 非首充
});

test('D01 自愈：credit 失败整单回滚（order 回 pending），修单重推入账成功', async () => {
  const db = memDb();
  // member_id 不存在 → wallet.credit 必抛 ERR_MEMBER_NOT_FOUND
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at)
              VALUES ('PHEAL', 99999, 'spei', 50000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'))`).run();
  const payload = { pay_id: 'PHEAL', provider_txn_id: 'TXHEAL', status: 'paid', amount: 50000 };
  const r1 = makeRes();
  let threw = null;
  try { await handleCallback(db, makeReq(payload), r1); } catch (e) { threw = e; }
  assert.ok(threw, '事务失败应向上抛（router 层转 500）');
  assert.strictEqual(r1.state.body, null, '异常路径不写响应体');
  // 关键断言：占位已回滚，订单仍是 pending（PSP 重推可自愈，而不是被 dup 短路）
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PHEAL'").get().status, 'pending');
  // 修单后重推同一回调 → 入账成功
  db.prepare("UPDATE mxpay_order SET member_id = 1 WHERE pay_id = 'PHEAL'").run();
  const r2 = makeRes();
  await handleCallback(db, makeReq(payload), r2);
  assert.strictEqual(r2.state.body.code, 200);
  assert.strictEqual(r2.state.body.data.credited, 50000);
  assert.strictEqual(db.prepare('SELECT balance_mx AS balance FROM member WHERE id=1').get().balance, 50000);
  assert.strictEqual(db.prepare("SELECT status FROM mxpay_order WHERE pay_id='PHEAL'").get().status, 'paid');
  assert.strictEqual(db.prepare("SELECT provider_txn_id FROM mxpay_order WHERE pay_id='PHEAL'").get().provider_txn_id, 'TXHEAL');
});
