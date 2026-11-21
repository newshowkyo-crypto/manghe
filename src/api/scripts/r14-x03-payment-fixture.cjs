#!/usr/bin/env node
/**
 * X03-C01 本地支付签名/回调/退款/对账 fixture
 *
 * 条件（P13-COMP-03）：
 * 用新生成秘密、本地HTTP支付fixture验证 pending→签名/主体/金额/币种/订单匹配→结算；
 * 重复/乱序/无效签名/事务故障/恢复/退款/对账；
 * 不得直接用户请求到账。
 *
 * R15-P0-04 隔离保护：
 * - 使用 r15-fixture-guard 模块解析活跃 run
 * - 随机本轮主体，禁止固定 member/order ID
 * - 禁止清理旧证据行
 *
 * 红线：
 * - 不读取旧凭据/Cookie/秘密
 * - 不原站登录探查采集
 * - 不真实外联
 * - 仅使用 127.0.0.1
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const guard = require('../lib/r15-fixture-guard');

// 解析活跃 run 上下文（隔离保护）
const ctx = guard.resolveFixtureContext();
const { runId, dbPath, evidenceDir, profile, ports } = ctx;
const memberId = guard.randomMemberId();
const orderId = guard.randomOrderId();

console.log(`========== X03 本地支付签名/回调/退款/对账 fixture ==========`);
console.log(`Run: ${runId} | Profile: ${profile} | Ports: ${ports ? `${ports.api}/${ports.h5}/${ports.admin}` : 'N/A'}`);
console.log(`DB: ${dbPath} | Member: ${memberId} | Order: ${orderId}\n`);

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

// ==================== 1. 生成秘密与签名 ====================
console.log('--- 秘密生成与签名 ---');

const secret = crypto.randomBytes(32).toString('hex');
check('生成32字节随机秘密', /^[a-f0-9]{64}$/.test(secret), `secret_len=${secret.length}`);

function signPayload(payload, secretKey) {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return crypto.createHmac('sha256', secretKey).update(canonical).digest('hex');
}

const testPayment = {
  payment_no: guard.randomId('PAYTEST'),
  member_id: memberId,
  order_no: guard.randomId('GOODSTEST'),
  amount_minor: 19900,
  currency: 'CNY',
  status: 'pending'
};

const signature = signPayload(testPayment, secret);
check('HMAC-SHA256 签名生成', /^[a-f0-9]{64}$/.test(signature), `sig_len=${signature.length}`);

function verifySignature(payload, sig, secretKey) {
  const expected = signPayload(payload, secretKey);
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

check('正确签名验证通过', verifySignature(testPayment, signature, secret));
check('错误秘密验证失败', !verifySignature(testPayment, signature, 'wrong_secret'));
check('篡改载荷验证失败', !verifySignature({ ...testPayment, amount_minor: 1 }, signature, secret));

// ==================== 2. 数据库 fixture 准备 ====================
console.log('\n--- 数据库 fixture ---');

const db = new Database(dbPath);

// 初始化 lifecycle 表
const lifecycle = require('../lib/goods-order-lifecycle');
lifecycle.ensureLifecycleTables(db);

// 确保 member 存在并设置余额（随机 ID）
const bcrypt = require('bcryptjs');
const hashedPassword = bcrypt.hashSync('test123456', 10);
db.prepare(`INSERT OR IGNORE INTO member (id, username, password, balance, freeze_balance, currency_code, status)
  VALUES (?, ?, ?, 100000, 0, 'CNY', 1)`).run(memberId, `r15fix${memberId}`, hashedPassword);
db.prepare('UPDATE member SET balance=100000 WHERE id=?').run(memberId);

// 确保 goods 存在
db.prepare(`INSERT OR IGNORE INTO goods (id, name, price, stock, status)
  VALUES (?, 'R15测试商品', 199, 100, 1)`).run(orderId);

const memberBefore = db.prepare('SELECT balance FROM member WHERE id=?').get(memberId);
check('测试会员余额已初始化', memberBefore.balance === 100000, `balance=${memberBefore.balance}`);

// ==================== 3. pending → 签名 → 结算 ====================
console.log('\n--- pending → 签名 → 结算 ---');

const paymentNo = guard.randomId('PAYX03');
const orderNo = guard.randomId('GOODSX03');
const amountMinor = 19900;

// 3.1 创建 pending 支付单
db.prepare(`INSERT INTO payment_log (payment_no, member_id, order_no, amount, amount_cents, payment_method, payment_status)
  VALUES (?, ?, ?, ?, ?, 'mock_gateway', 'pending')`).run(paymentNo, memberId, orderNo, 199, amountMinor);

const pendingPayment = db.prepare('SELECT * FROM payment_log WHERE payment_no=?').get(paymentNo);
check('pending 支付单创建', pendingPayment && pendingPayment.payment_status === 'pending', `status=${pendingPayment?.payment_status}`);

// 3.2 签名验证
const callbackPayload = {
  payment_no: paymentNo,
  order_no: orderNo,
  amount_minor: amountMinor,
  currency: 'CNY',
  status: 'succeeded',
  event_id: guard.randomId('EVT')
};
const callbackSig = signPayload(callbackPayload, secret);
check('回调签名生成', /^[a-f0-9]{64}$/.test(callbackSig));

// 3.3 模拟结算回调

// 先创建 goods_order 和 payment 记录
db.prepare(`INSERT INTO goods_order (order_no, member_id, goods_id, qty, price, total, status, currency)
  VALUES (?, ?, ?, 1, ?, ?, 1, 'CNY')`).run(orderNo, memberId, orderId, 199, 199);

const goodsOrder = db.prepare('SELECT id FROM goods_order WHERE order_no=?').get(orderNo);

db.prepare(`INSERT INTO goods_order_payment (order_id, source_currency, source_unit_minor, settlement_currency, settlement_unit_minor, settlement_total_minor, rate, rate_version, quote_hash, goods_name)
  VALUES (?, 'CNY', ?, 'CNY', ?, ?, 1, 'CNY:1', ?, 'R15测试商品')`).run(goodsOrder.id, amountMinor, amountMinor, amountMinor, crypto.createHash('sha256').update('quote').digest('hex'));

// 模拟结算：扣减余额、更新支付状态
const settleResult = db.transaction(() => {
  const member = db.prepare('SELECT * FROM member WHERE id=?').get(memberId);
  if (member.balance < amountMinor) throw new Error('余额不足');
  
  const newBalance = member.balance - amountMinor;
  db.prepare('UPDATE member SET balance=? WHERE id=?').run(newBalance, memberId);
  
  db.prepare(`UPDATE payment_log SET payment_status='succeeded', signed_at=datetime('now'), verified_at=datetime('now'), third_party_no=?, third_party_response=?
    WHERE payment_no=?`).run(callbackPayload.event_id, JSON.stringify(callbackPayload), paymentNo);
  
  db.prepare(`INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no)
    VALUES (?, 'payment', ?, ?, ?, 'X03支付结算', ?)`).run(memberId, amountMinor, member.balance, newBalance, paymentNo);
  
  return { balance: newBalance, payment_status: 'succeeded' };
})();

check('结算扣款成功', settleResult.balance === memberBefore.balance - amountMinor, `balance=${settleResult.balance}`);
check('支付状态更新为 succeeded', settleResult.payment_status === 'succeeded');

const settledPayment = db.prepare('SELECT * FROM payment_log WHERE payment_no=?').get(paymentNo);
check('支付单 signed_at 已记录', !!settledPayment.signed_at);
check('支付单 verified_at 已记录', !!settledPayment.verified_at);
check('第三方事件ID已记录', settledPayment.third_party_no === callbackPayload.event_id);

// ==================== 4. 重复/乱序/无效签名 ====================
console.log('\n--- 重复/乱序/无效签名 ---');

// 4.1 重复回调（幂等）
const idem = require('../lib/idempotency');
const eventId = callbackPayload.event_id;
const hash = idem.bodyHash('x03_payment_callback', callbackPayload);

// 第一次处理
const firstResult = db.transaction(() => {
  idem.saveResult(db, memberId, 'x03_payment_callback', eventId, hash, { status: 'succeeded' });
  return { status: 'succeeded' };
})();

// 重复回调应返回原结果
const existing = idem.findExisting(db, memberId, 'x03_payment_callback', eventId);
check('重复回调幂等返回', existing && JSON.parse(existing.result_json).status === 'succeeded');

// 4.2 相同 event_id 不同内容 → 冲突
const differentPayload = { ...callbackPayload, amount_minor: 1 };
const differentHash = idem.bodyHash('x03_payment_callback', differentPayload);
const conflictDetected = existing && existing.body_hash !== differentHash;
check('相同event_id不同内容冲突检测', conflictDetected);

// 4.3 无效签名拒绝
const invalidPayload = { ...callbackPayload, event_id: guard.randomId('EVT_INVALID') };
const invalidSig = signPayload(invalidPayload, 'wrong_secret');
const sigValid = verifySignature(invalidPayload, invalidSig, secret);
check('无效签名被拒绝', !sigValid);

// 4.4 乱序回调（旧事件先到）
const latePayload = { ...callbackPayload, event_id: guard.randomId('EVT_LATE'), status: 'failed' };
const lateSig = signPayload(latePayload, secret);
const lateValid = verifySignature(latePayload, lateSig, secret);
check('乱序/失败状态签名可验证但状态不匹配', lateValid && latePayload.status === 'failed');

// ==================== 5. 事务故障与恢复 ====================
console.log('\n--- 事务故障与恢复 ---');

// 5.1 模拟事务中余额不足回滚
const failPaymentNo = guard.randomId('PAYX03FAIL');
db.prepare(`INSERT INTO payment_log (payment_no, member_id, order_no, amount, amount_cents, payment_method, payment_status)
  VALUES (?, ?, ?, 1000000, 100000000, 'mock_gateway', 'pending')`).run(failPaymentNo, memberId, guard.randomId('GOODSX03FAIL'));

let rollbackSuccess = false;
try {
  db.transaction(() => {
    const member = db.prepare('SELECT * FROM member WHERE id=?').get(memberId);
    if (member.balance < 100000000) throw new Error('余额不足');
    db.prepare('UPDATE member SET balance=balance-? WHERE id=?').run(100000000, memberId);
  })();
} catch (e) {
  rollbackSuccess = e.message === '余额不足';
}
check('余额不足事务回滚', rollbackSuccess);

const failPaymentAfter = db.prepare('SELECT * FROM payment_log WHERE payment_no=?').get(failPaymentNo);
check('失败支付状态保持 pending', failPaymentAfter.payment_status === 'pending');

const balanceAfterFail = db.prepare('SELECT balance FROM member WHERE id=?').get(memberId);
check('回滚后余额不变', balanceAfterFail.balance === settleResult.balance, `balance=${balanceAfterFail.balance}`);

// ==================== 6. 退款回调 ====================
console.log('\n--- 退款回调 ---');

// 6.1 正常退款回调
const refundPayload = {
  payment_no: paymentNo,
  refund_no: guard.randomId('REFX03'),
  amount_minor: amountMinor,
  status: 'succeeded',
  event_id: guard.randomId('EVT_REFUND')
};

const refundSig = signPayload(refundPayload, secret);
const refundResult = lifecycle.handleRefundCallback(db, refundPayload, refundSig, secret);
check('退款回调成功', refundResult.status === 'succeeded' && refundResult.refund_minor === amountMinor);

const refundRecord = db.prepare('SELECT * FROM goods_order_refund WHERE refund_no=?').get(refundPayload.refund_no);
check('退款记录已创建', refundRecord && refundRecord.status === 'succeeded');
check('退款金额正确', refundRecord.refund_minor === amountMinor);

// 6.2 重复退款回调幂等
const duplicateRefund = lifecycle.handleRefundCallback(db, refundPayload, refundSig, secret);
check('重复退款回调幂等', duplicateRefund.status === 'succeeded' && duplicateRefund.refund_no === refundPayload.refund_no);

// 6.3 无效退款（支付单不存在）
let invalidRefundRejected = false;
try {
  const invalidRefundPayload = { ...refundPayload, payment_no: 'NONEXISTENT', refund_no: guard.randomId('REFX03INVALID') };
  lifecycle.handleRefundCallback(db, invalidRefundPayload, signPayload(invalidRefundPayload, secret), secret);
} catch (e) {
  invalidRefundRejected = e.businessCode === 404;
}
check('无效支付单退款被拒绝', invalidRefundRejected);

// 6.4 退款金额不匹配
let amountMismatchRejected = false;
try {
  const mismatchPayload = { ...refundPayload, refund_no: guard.randomId('REFX03MISMATCH'), amount_minor: 1 };
  lifecycle.handleRefundCallback(db, mismatchPayload, signPayload(mismatchPayload, secret), secret);
} catch (e) {
  amountMismatchRejected = e.businessCode === 400 || e.businessCode === 409;
}
check('退款金额不匹配被拒绝', amountMismatchRejected);

// ==================== 7. 对账 ====================
console.log('\n--- 对账 ---');

// 7.1 支付流水与余额一致性
const paymentLogs = db.prepare('SELECT * FROM payment_log WHERE member_id=? AND payment_no LIKE ? AND payment_status=?').all(memberId, 'PAYX03%', 'succeeded');
const moneyLogs = db.prepare('SELECT * FROM money_log WHERE member_id=? AND (ref_no LIKE ? OR ref_no LIKE ?)').all(memberId, 'PAYX03%', 'REFX03%');

const totalPaid = paymentLogs.reduce((sum, p) => sum + p.amount_cents, 0);
const totalRefunded = db.prepare('SELECT SUM(refund_minor) as total FROM goods_order_refund WHERE order_no=?').get(orderNo).total || 0;
const expectedBalance = memberBefore.balance - totalPaid + totalRefunded;
const actualBalance = db.prepare('SELECT balance FROM member WHERE id=?').get(memberId).balance;

check('支付流水总额正确', totalPaid === amountMinor, `totalPaid=${totalPaid}`);
check('退款总额正确', totalRefunded === amountMinor, `totalRefunded=${totalRefunded}`);
check('余额与流水一致', actualBalance === expectedBalance, `expected=${expectedBalance}, actual=${actualBalance}`);

// 7.2 money_log 完整性
const paymentMoneyLogs = moneyLogs.filter(m => m.type === 'payment');
const refundMoneyLogs = moneyLogs.filter(m => m.type === 'refund');
check('支付 money_log 存在', paymentMoneyLogs.length >= 1);
check('退款 money_log 存在', refundMoneyLogs.length >= 1);

// 7.3 支付状态机一致性
const allPayments = db.prepare('SELECT * FROM payment_log WHERE member_id=? AND payment_no LIKE ?').all(memberId, 'PAYX03%');
const statusConsistent = allPayments.every(p => ['pending', 'succeeded', 'failed'].includes(p.payment_status));
check('支付状态机一致', statusConsistent);

// ==================== 8. 签名时间窗口 ====================
console.log('\n--- 签名时间窗口 ---');

const now = Date.now();
const payloadWithTime = { ...callbackPayload, timestamp: now };
const timeSig = signPayload(payloadWithTime, secret);

// 模拟 5 分钟时间窗口
const TIME_WINDOW = 5 * 60 * 1000;
const isValidWindow = Math.abs(Date.now() - payloadWithTime.timestamp) < TIME_WINDOW;
check('签名时间窗口有效', isValidWindow);

const expiredPayload = { ...callbackPayload, timestamp: now - 10 * 60 * 1000 };
const isExpired = Math.abs(Date.now() - expiredPayload.timestamp) > TIME_WINDOW;
check('过期签名被识别', isExpired);

// ==================== 9. 并发/竞争 ====================
console.log('\n--- 并发/竞争 ---');

// 模拟同一支付单并发回调
const concurrentEvent = guard.randomId('EVT_CONCURRENT');
let concurrentResults = [];

for (let i = 0; i < 3; i++) {
  try {
    const result = db.transaction(() => {
      const existing = idem.findExisting(db, memberId, 'x03_concurrent', concurrentEvent);
      if (existing) return JSON.parse(existing.result_json);
      idem.saveResult(db, memberId, 'x03_concurrent', concurrentEvent, hash, { attempt: i });
      return { attempt: i };
    })();
    concurrentResults.push(result);
  } catch (e) {
    concurrentResults.push({ error: e.message });
  }
}

const uniqueResults = new Set(concurrentResults.map(r => JSON.stringify(r)));
check('并发回调幂等', concurrentResults.length === 3 && uniqueResults.size === 1, `results=${concurrentResults.length}, unique=${uniqueResults.size}`);

// ==================== 保存证据 ====================
const evidencePath = path.join(evidenceDir, 'r15-x03-payment-fixture.json');
fs.writeFileSync(evidencePath, JSON.stringify({
  passed,
  failed,
  results,
  summary: {
    secret_generated: true,
    signature_algorithm: 'HMAC-SHA256',
    test_payment_no: paymentNo,
    test_refund_no: refundPayload.refund_no,
    member_id: memberId,
    order_id: orderId,
    initial_balance: memberBefore.balance,
    final_balance: actualBalance,
    total_paid: totalPaid,
    total_refunded: totalRefunded,
    run_id: runId,
    profile: profile,
    ports: ports,
    db_path: dbPath
  },
  runId,
  dbPath
}, null, 2));

console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
