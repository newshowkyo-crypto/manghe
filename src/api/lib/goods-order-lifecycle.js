// Goods-order lifecycle: cancel / ship / receipt / aftersale / refund.
// All money movement is integer minor units and transactional with stock and logs.
const { getDB } = require('./db');
const idem = require('./idempotency');

function reject(code, message) { throw Object.assign(new Error(message), { businessCode: code }); }

// 0 pending, 1 paid, 2 shipped, 3 received, 4 aftersale open, 5 refunded, 6 cancelled
function ensureLifecycleTables(db) {
  idem.ensureTable(db);
  db.exec(`CREATE TABLE IF NOT EXISTS goods_order_aftersale (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES goods_order(id),
    order_no TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    reason TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    refund_minor INTEGER,
    images TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods_order_refund (
    refund_no TEXT PRIMARY KEY,
    order_id INTEGER REFERENCES goods_order(id),
    order_no TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    aftersale_id INTEGER REFERENCES goods_order_aftersale(id),
    refund_minor INTEGER NOT NULL,
    refund_currency TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL,
    third_party_no TEXT,
    third_party_response TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods_order_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES goods_order(id),
    order_no TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    from_status INTEGER,
    to_status INTEGER,
    detail TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_goods_aftersale_order ON goods_order_aftersale(order_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_goods_refund_order ON goods_order_refund(order_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_goods_event_order ON goods_order_event(order_id)`);
}

function findOwnedOrder(db, orderNo, memberId) {
  return db.prepare('SELECT * FROM goods_order WHERE order_no=? AND member_id=?').get(orderNo, memberId);
}
function orderPayment(db, orderId) {
  return db.prepare('SELECT * FROM goods_order_payment WHERE order_id=?').get(orderId);
}
function logEvent(db, order, type, fromStatus, toStatus, detail) {
  db.prepare(`INSERT INTO goods_order_event(order_id,order_no,member_id,event_type,from_status,to_status,detail)
    VALUES(?,?,?,?,?,?,?)`).run(order.id, order.order_no, order.member_id, type, fromStatus ?? null, toStatus ?? null, detail ? JSON.stringify(detail) : null);
}
function memberRow(db, id) {
  return db.prepare('SELECT id,balance,freeze_balance,currency_code FROM member WHERE id=? AND status=1').get(id);
}

// Cancel: only paid-but-unshipped orders. Refund the paid settlement total to
// balance in the order's settlement currency and restore stock in one transaction.
function cancel(db, orderNo, memberId, reason) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, '订单不存在');
    const payment = orderPayment(db, order.id);
    if (!payment) reject(409, '历史订单缺少金额契约，不能自动退款');
    if (order.status !== 1) reject(400, '仅已付款未发货订单可取消');
    const refundMinor = payment.settlement_total_minor;
    const updated = db.prepare(`UPDATE goods_order SET status=6 WHERE id=? AND status=1`).run(order.id);
    if (!updated.changes) reject(409, '订单状态已变化，请刷新后重试');
    const refundNo = 'REF' + Date.now() + require('./random').randomToken(8).toUpperCase();
    db.prepare(`INSERT INTO goods_order_refund(refund_no,order_id,order_no,member_id,refund_minor,refund_currency,reason,status)
      VALUES(?,?,?,?,?,?,?, 'succeeded')`).run(refundNo, order.id, order.order_no, memberId, refundMinor, payment.settlement_currency, reason || '用户取消');
    const member = memberRow(db, memberId);
    if (!member) reject(404, '用户不存在或已禁用');
    db.prepare('UPDATE member SET balance=balance+? WHERE id=?').run(refundMinor, memberId);
    db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no)
      VALUES(?,'refund',?,?,?,'商品订单取消退款',?)`).run(memberId, refundMinor, member.balance, member.balance + refundMinor, refundNo);
    if (order.goods_id) {
      db.prepare('UPDATE goods SET stock=CASE WHEN stock=-1 THEN -1 ELSE stock+? END WHERE id=?').run(order.qty, order.goods_id);
    }
    logEvent(db, order, 'cancel', 1, 6, { refund_no: refundNo, refund_minor: refundMinor });
    return { order_no: order.order_no, status: 6, refund_no: refundNo, refund_minor: refundMinor, currency: payment.settlement_currency };
  }).immediate();
}

// Ship: only paid orders; optional tracking number.
function ship(db, orderNo, memberId, trackingNo) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, '订单不存在');
    if (order.status !== 1) reject(400, '仅已付款订单可发货');
    const tracking = trackingNo ? String(trackingNo).trim().slice(0, 100) : null;
    const updated = db.prepare(`UPDATE goods_order SET status=2, tracking_no=? WHERE id=? AND status=1`).run(tracking, order.id);
    if (!updated.changes) reject(409, '订单状态已变化，请刷新后重试');
    logEvent(db, order, 'ship', 1, 2, { tracking_no: tracking });
    return { order_no: order.order_no, status: 2, tracking_no: tracking };
  }).immediate();
}

// Confirm receipt: shipped -> received.
function confirmReceipt(db, orderNo, memberId) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, '订单不存在');
    if (order.status !== 2) reject(400, '仅已发货订单可确认收货');
    const updated = db.prepare(`UPDATE goods_order SET status=3 WHERE id=? AND status=2`).run(order.id);
    if (!updated.changes) reject(409, '订单状态已变化，请刷新后重试');
    logEvent(db, order, 'receipt', 2, 3, {});
    return { order_no: order.order_no, status: 3 };
  }).immediate();
}

// Aftersale: open a complaint tied to the order. Paid/received orders only.
function applyAftersale(db, orderNo, memberId, type, reason, images) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, '订单不存在');
    if (![1, 2, 3].includes(order.status)) reject(400, '当前订单状态不能申请售后');
    const reasonText = String(reason || '').trim();
    if (!reasonText) reject(400, '请填写售后原因');
    if (reasonText.length > 500) reject(400, '售后原因过长');
    const typeText = String(type || 'refund').trim();
    if (!['refund', 'return', 'exchange'].includes(typeText)) reject(400, '售后类型不合法');
    const payment = orderPayment(db, order.id);
    if (!payment) reject(409, '历史订单缺少金额契约，不能自动退款');
    const existing = db.prepare('SELECT id FROM goods_order_aftersale WHERE order_id=? AND status=0').get(order.id);
    if (existing) reject(409, '该订单已有进行中的售后');
    const imageText = images !== undefined && images !== null ? String(images).slice(0, 2000) : null;
    const id = Number(db.prepare(`INSERT INTO goods_order_aftersale(order_id,order_no,member_id,type,reason,status,images)
      VALUES(?,?,?,?,?,0,?)`).run(order.id, order.order_no, memberId, typeText, reasonText, imageText).lastInsertRowid);
    logEvent(db, order, 'aftersale_open', order.status, order.status, { aftersale_id: id, type: typeText });
    return { aftersale_id: id, order_no: order.order_no, type: typeText, status: 0 };
  }).immediate();
}

// Admin review: approve -> refund to balance; reject -> close aftersale.
function reviewAftersale(db, aftersaleId, approve, note) {
  return db.transaction(() => {
    const aftersale = db.prepare('SELECT * FROM goods_order_aftersale WHERE id=?').get(aftersaleId);
    if (!aftersale) reject(404, '售后不存在');
    if (aftersale.status !== 0) reject(409, '售后已处理');
    const order = db.prepare('SELECT * FROM goods_order WHERE id=?').get(aftersale.order_id);
    if (!order) reject(404, '订单不存在');
    const payment = orderPayment(db, order.id);
    if (!payment) reject(409, '历史订单缺少金额契约，不能自动退款');
    const noteText = note ? String(note).trim().slice(0, 500) : null;
    if (approve) {
      if (![1, 2, 3].includes(order.status)) reject(400, '订单当前状态不能退款');
      const refundMinor = payment.settlement_total_minor;
      const refundNo = 'REF' + Date.now() + require('./random').randomToken(8).toUpperCase();
      db.prepare(`INSERT INTO goods_order_refund(refund_no,order_id,order_no,member_id,aftersale_id,refund_minor,refund_currency,reason,status)
        VALUES(?,?,?,?,?,?,?,?, 'succeeded')`).run(refundNo, order.id, order.order_no, order.member_id, aftersale.id, refundMinor, payment.settlement_currency, aftersale.reason);
      const member = memberRow(db, order.member_id);
      if (!member) reject(404, '用户不存在或已禁用');
      db.prepare('UPDATE member SET balance=balance+? WHERE id=?').run(refundMinor, order.member_id);
      db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no)
        VALUES(?,'refund',?,?,?,'商品订单售后退款',?)`).run(order.member_id, refundMinor, member.balance, member.balance + refundMinor, refundNo);
      if (order.goods_id) {
        db.prepare('UPDATE goods SET stock=CASE WHEN stock=-1 THEN -1 ELSE stock+? END WHERE id=?').run(order.qty, order.goods_id);
      }
      db.prepare(`UPDATE goods_order SET status=5 WHERE id=? AND status IN (1,2,3)`).run(order.id);
      db.prepare(`UPDATE goods_order_aftersale SET status=1, refund_minor=?, updated_at=datetime('now') WHERE id=? AND status=0`).run(refundMinor, aftersale.id);
      logEvent(db, order, 'aftersale_approve', order.status, 5, { aftersale_id: aftersale.id, refund_no: refundNo, refund_minor: refundMinor, note: noteText });
      return { aftersale_id: aftersale.id, status: 1, refund_no: refundNo, refund_minor: refundMinor };
    }
    db.prepare(`UPDATE goods_order_aftersale SET status=2, updated_at=datetime('now') WHERE id=? AND status=0`).run(aftersale.id);
    logEvent(db, order, 'aftersale_reject', order.status, order.status, { aftersale_id: aftersale.id, note: noteText });
    return { aftersale_id: aftersale.id, status: 2 };
  }).immediate();
}

// Signed refund-callback fixture adapter. Real gateways are external (X03);
// this path validates signature, amount match, dedupes, and applies a refund to balance.
function handleRefundCallback(db, payload, signature, secret) {
  const paymentNo = String(payload.payment_no || '').trim();
  const refundNo = String(payload.refund_no || '').trim();
  const amountMinor = Number(payload.amount_minor);
  const currency = String(payload.currency || 'CNY').trim().toUpperCase();
  const status = String(payload.status || 'succeeded').trim();
  const eventId = String(payload.event_id || refundNo).trim();

  if (!paymentNo || !refundNo || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !eventId) reject(400, '回调参数不合法');
  if (!['succeeded', 'failed'].includes(status)) reject(400, '回调状态不合法');

  // H1: 签名验证（与支付回调一致）。传入 secret 优先，否则回退环境变量。
  if (!signature) reject(401, '签名缺失');
  const callbackHandler = require('./callback-handler');
  const effectiveSecret = secret || callbackHandler.DEFAULT_CALLBACK_SECRET;
  if (!effectiveSecret) reject(500, '回调密钥未配置（CALLBACK_SECRET 环境变量）');
  if (!callbackHandler.verifySignature(payload, signature, effectiveSecret)) {
    reject(401, '签名验证失败');
  }

  const hash = idem.bodyHash('refund_callback', { event_id: eventId, payment_no: paymentNo, refund_no: refundNo, amount_minor: amountMinor, status });
  return db.transaction(() => {
    const payment = db.prepare('SELECT * FROM payment_log WHERE payment_no=?').get(paymentNo);
    if (!payment) reject(404, '支付单不存在');

    // H2: 金额匹配校验
    if (amountMinor !== payment.amount_cents) {
      reject(400, `退款金额不匹配: 期望 ${payment.amount_cents}, 实际 ${amountMinor}`);
    }

    // M7: 币种校验
    const paymentCurrency = String(payment.currency || 'CNY').trim().toUpperCase();
    if (currency && currency !== paymentCurrency) {
      reject(400, `退款币种不匹配: 期望 ${paymentCurrency}, 实际 ${currency}`);
    }

    const old = idem.findExisting(db, payment.member_id, 'refund_callback', eventId);
    if (old) {
      if (old.body_hash !== hash) reject(409, '回调事件已存在但内容不同');
      return JSON.parse(old.result_json);
    }
    const existing = db.prepare('SELECT refund_no FROM goods_order_refund WHERE refund_no=?').get(refundNo);
    if (existing) reject(409, '退款单已存在');
    // M3: 币种修正——从 payment_log 取真实币种，不再用 payment_method
    const refundCurrency = paymentCurrency;
    const memberId = payment.member_id;
    const member = memberRow(db, memberId);
    if (!member) reject(404, '用户不存在或已禁用');
    if (status === 'succeeded') {
      db.prepare(`INSERT INTO goods_order_refund(refund_no,order_id,order_no,member_id,refund_minor,refund_currency,reason,status,third_party_no,third_party_response)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).run(refundNo, payment.order_id || null, payment.order_no || paymentNo, memberId, amountMinor, refundCurrency, '支付渠道退款回调', 'succeeded', paymentNo, JSON.stringify({ event_id: eventId, payload }));
      db.prepare('UPDATE member SET balance=balance+? WHERE id=?').run(amountMinor, memberId);
      db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no) VALUES(?,'refund',?,?,?,'支付渠道退款',?)`)
        .run(memberId, amountMinor, member.balance, member.balance + amountMinor, refundNo);
    }
    const result = { refund_no: refundNo, status, refund_minor: amountMinor, currency: refundCurrency };
    idem.saveResult(db, payment.member_id, 'refund_callback', eventId, hash, result);
    return result;
  }).immediate();
}

function listAftersale(db, memberId, page, limit) {
  const safePage = Number(page || 1), safeLimit = Number(limit || 20);
  if (!Number.isSafeInteger(safePage) || safePage < 1 || !Number.isSafeInteger(safeLimit) || safeLimit < 1 || safeLimit > 100) reject(400, '分页不合法');
  return db.prepare('SELECT * FROM goods_order_aftersale WHERE member_id=? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, safeLimit, (safePage - 1) * safeLimit);
}
function listRefunds(db, memberId, page, limit) {
  const safePage = Number(page || 1), safeLimit = Number(limit || 20);
  if (!Number.isSafeInteger(safePage) || safePage < 1 || !Number.isSafeInteger(safeLimit) || safeLimit < 1 || safeLimit > 100) reject(400, '分页不合法');
  return db.prepare('SELECT * FROM goods_order_refund WHERE member_id=? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, safeLimit, (safePage - 1) * safeLimit);
}

module.exports = {
  ensureLifecycleTables, cancel, ship, confirmReceipt,
  applyAftersale, reviewAftersale, handleRefundCallback,
  listAftersale, listRefunds
};
