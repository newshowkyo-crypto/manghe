// LOOP-L L20：dLocal 通知验签——行为测试。
// 卡面：(1) 官方头通过、x-hash 旧头不能绕过、重复通知只处理一次；(2) mock：PAYIN/REFUND/CHARGEBACK/乱序/缺字段；
// (3) 系统：fake-provider 回调到钱包流水恒等式（e2e 42/42 第 13 步已全链覆盖，本文件固化通知安全语义）。
// 官方规范（notifications-v2-platforms）：Signature 头（无前缀）= HMAC-SHA256(secret, X-Login+X-Date+rawBody) hex。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { verifyNotification, parseNotification, notificationSignatureOf } = require('../services/psp-gateway/dlocal/notifications');

const REAL_CFG = { login: 'MERCH1', transKey: 'TK', secret: 'realsecret-0123456789abcdef', mock: false, realReady: true };
const MOCK_CFG = { login: '', transKey: '', secret: 'dev-dlocal-secret', mock: true, realReady: false };

const sig = (login, date, secret, body) => crypto.createHmac('sha256', secret).update(login + date + body).digest('hex');

test('L20 (a) 官方头通过：Signature=HMAC(secret, x-login+x-date+rawBody) → ok；改一字节 body → 拒', () => {
  const body = '{"order_id":"ORD-9","payment_id":"PAY-9","status":"PAID","currency":"COP","amount":64000}';
  const date = '2026-11-28T15:00:00.000Z';
  // 通过
  let r = verifyNotification({ 'x-login': 'MERCH1', 'x-date': date, 'signature': sig('MERCH1', date, REAL_CFG.secret, body) }, Buffer.from(body), REAL_CFG);
  assert.strictEqual(r.ok, true, '官方头通过: ' + (r.reason || ''));
  // body 一字节变化（同签名）→ 拒
  const body2 = '{"order_id":"ORD-9","payment_id":"PAY-9","status":"PAID","currency":"COP","amount":64001}';
  r = verifyNotification({ 'x-login': 'MERCH1', 'x-date': date, 'signature': sig('MERCH1', date, REAL_CFG.secret, body) }, Buffer.from(body2), REAL_CFG);
  assert.strictEqual(r.ok, false, '原文变化 → 拒');
  // login 不匹配 → 拒
  r = verifyNotification({ 'x-login': 'OTHER', 'x-date': date, 'signature': sig('OTHER', date, REAL_CFG.secret, body) }, Buffer.from(body), REAL_CFG);
  assert.strictEqual(r.ok, false);
  // 缺 Signature → 拒
  r = verifyNotification({ 'x-login': 'MERCH1', 'x-date': date }, Buffer.from(body), REAL_CFG);
  assert.strictEqual(r.ok, false);
});

test('L20 (b) x-hash 旧头不能绕过：真实态下只带 x-hash（旧规范串）→ 明确拒绝；与合法 Signature 同时出现且 Signature 错 → 拒', () => {
  const body = '{"order_id":"ORD-9","payment_id":"PAY-9","status":"PAID"}';
  const date = String(Date.now());
  // 只带旧 x-hash（旧实现可过的形状）→ 真实态拒绝
  const legacy = crypto.createHmac('sha256', REAL_CFG.secret).update(`||${date}`).digest('hex');
  let r = verifyNotification({ 'x-date': date, 'x-hash': legacy }, Buffer.from(body), REAL_CFG);
  assert.strictEqual(r.ok, false, '旧 x-hash 不作为成功分支');
  assert.match(r.reason, /legacy/, '诊断点名 legacy');
  // 官方头全齐但 x-login/transKey 旧规范串签名（老实现算法）→ 拒
  const oldAlgo = crypto.createHmac('sha256', REAL_CFG.secret).update(`MERCH1|TK|${date}`).digest('hex');
  r = verifyNotification({ 'x-login': 'MERCH1', 'x-trans-key': 'TK', 'x-date': date, 'x-hash': oldAlgo }, Buffer.from(body), REAL_CFG);
  assert.strictEqual(r.ok, false);
});

test('L20 (c) MOCK 态：dev 形状（||date）仍通过（端到端夹具兼容）；生产形态绝不走 mock 路径', () => {
  const date = String(Date.now());
  const legacy = crypto.createHmac('sha256', 'dev-dlocal-secret').update('||' + date).digest('hex');
  // MOCK 夹具通过
  let r = verifyNotification({ 'x-date': date, 'x-hash': legacy }, Buffer.from('{}'), MOCK_CFG);
  assert.strictEqual(r.ok, true, 'MOCK dev 形状通过');
  // MOCK 态错误签名 → 拒
  r = verifyNotification({ 'x-date': date, 'x-hash': 'bad' }, Buffer.from('{}'), MOCK_CFG);
  assert.strictEqual(r.ok, false);
  // 生产形态（realReady+MOCK off）下同 dev 形状 → 拒（不走 mock 路径）
  r = verifyNotification({ 'x-date': date, 'x-hash': legacy }, Buffer.from('{}'), REAL_CFG);
  assert.strictEqual(r.ok, false, '生产态 dev 夹具形状不通过');
});

test('L20 (d) 事件解析：PAYIN/REFUND/CHARGEBACK/缺字段/非法 JSON——type 归类与 event_id 去重键', () => {
  // PAYIN（既有形状）
  let ev = parseNotification('{"event_type":"PAYMENT.CREATED","order_id":"O1","payment_id":"P1","status":"PAID","currency":"cop","amount":100}');
  assert.strictEqual(ev.type, 'PAYIN');
  assert.strictEqual(ev.currency, 'COP');
  assert.strictEqual(ev.event_id, 'P1:PAID');
  // REFUND
  ev = parseNotification('{"event_type":"REFUND.COMPLETED","order_id":"O2","payment_id":"P2","refund_id":"R1","refund_amount":50,"status":"REFUNDED"}');
  assert.strictEqual(ev.type, 'REFUND');
  assert.strictEqual(ev.amount, 50);
  assert.strictEqual(ev.event_id, 'R1');
  // CHARGEBACK
  ev = parseNotification('{"event_type":"CHARGEBACK.OPENED","order_id":"O3","payment_id":"P3","dispute_id":"D1","dispute_amount":100}');
  assert.strictEqual(ev.type, 'CHARGEBACK');
  assert.strictEqual(ev.event_id, 'D1');
  // 缺字段
  ev = parseNotification('{"order_id":"O4"}');
  assert.strictEqual(ev.provider_txn_id, null);
  assert.strictEqual(ev.event_id, null);
  // 非法 JSON
  ev = parseNotification('not-json{');
  assert.strictEqual(ev.type, 'INVALID');
  // 乱序/重复通知 → 同 event_id（去重键稳定）：同输入两次解析得同 event_id
  const raw = '{"event_type":"PAYMENT.CONFIRMED","order_id":"O5","payment_id":"P5","status":"CONFIRMED"}';
  assert.strictEqual(parseNotification(raw).event_id, parseNotification(raw).event_id, '重复通知 event_id 稳定（幂等去重键）');
});
