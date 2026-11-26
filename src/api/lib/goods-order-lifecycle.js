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
// LOOP-K N02（G-22）：退款写冻结字段——整个原商城体系关停（G-11），被调用即抛业务码 410，不执行任何写入。
function cancel(db, orderNo, memberId, reason) {
  void orderNo; void memberId; void reason;
  reject(410, 'ERR_FEATURE_RETIRED: Esta función ya no está disponible');
}

// Ship: only paid orders; optional tracking number.
function ship(db, orderNo, memberId, trackingNo) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, 'El pedido no existe.');
    if (order.status !== 1) reject(400, 'Solo pedidos pagados pueden enviarse.');
    const tracking = trackingNo ? String(trackingNo).trim().slice(0, 100) : null;
    const updated = db.prepare(`UPDATE goods_order SET status=2, tracking_no=? WHERE id=? AND status=1`).run(tracking, order.id);
    if (!updated.changes) reject(409, 'El estado del pedido cambió. Actualiza e intenta de nuevo.');
    logEvent(db, order, 'ship', 1, 2, { tracking_no: tracking });
    return { order_no: order.order_no, status: 2, tracking_no: tracking };
  }).immediate();
}

// Confirm receipt: shipped -> received.
function confirmReceipt(db, orderNo, memberId) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, 'El pedido no existe.');
    if (order.status !== 2) reject(400, 'Solo pedidos enviados pueden confirmarse como recibidos.');
    const updated = db.prepare(`UPDATE goods_order SET status=3 WHERE id=? AND status=2`).run(order.id);
    if (!updated.changes) reject(409, 'El estado del pedido cambió. Actualiza e intenta de nuevo.');
    logEvent(db, order, 'receipt', 2, 3, {});
    return { order_no: order.order_no, status: 3 };
  }).immediate();
}

// Aftersale: open a complaint tied to the order. Paid/received orders only.
function applyAftersale(db, orderNo, memberId, type, reason, images) {
  return db.transaction(() => {
    const order = findOwnedOrder(db, orderNo, memberId);
    if (!order) reject(404, 'El pedido no existe.');
    if (![1, 2, 3].includes(order.status)) reject(400, 'El estado del pedido no permite posventa.');
    const reasonText = String(reason || '').trim();
    if (!reasonText) reject(400, 'Escribe el motivo de la posventa.');
    if (reasonText.length > 500) reject(400, 'El motivo es demasiado largo.');
    const typeText = String(type || 'refund').trim();
    if (!['refund', 'return', 'exchange'].includes(typeText)) reject(400, 'Tipo de posventa no válido.');
    const payment = orderPayment(db, order.id);
    if (!payment) reject(409, 'Pedido histórico sin contrato de monto; no se puede reembolsar automáticamente.');
    const existing = db.prepare('SELECT id FROM goods_order_aftersale WHERE order_id=? AND status=0').get(order.id);
    if (existing) reject(409, 'Este pedido ya tiene una posventa en curso.');
    const imageText = images !== undefined && images !== null ? String(images).slice(0, 2000) : null;
    const id = Number(db.prepare(`INSERT INTO goods_order_aftersale(order_id,order_no,member_id,type,reason,status,images)
      VALUES(?,?,?,?,?,0,?)`).run(order.id, order.order_no, memberId, typeText, reasonText, imageText).lastInsertRowid);
    logEvent(db, order, 'aftersale_open', order.status, order.status, { aftersale_id: id, type: typeText });
    return { aftersale_id: id, order_no: order.order_no, type: typeText, status: 0 };
  }).immediate();
}

// Admin review: approve -> refund to balance; reject -> close aftersale.
// LOOP-K N02（G-22）：退款写冻结字段——被调用即抛业务码 410，不执行任何写入。
function reviewAftersale(db, aftersaleId, approve, note) {
  void aftersaleId; void approve; void note;
  reject(410, 'ERR_FEATURE_RETIRED: Esta función ya no está disponible');
}

// Signed refund-callback fixture adapter. Real gateways are external (X03);
// this path validates signature, amount match, dedupes, and applies a refund to balance.
function handleRefundCallback(db, payload, signature, secret) {
  // LOOP-K N02（G-22）：退款写冻结字段——被调用即抛业务码 410，不执行任何写入。
  void payload; void signature; void secret;
  reject(410, 'ERR_FEATURE_RETIRED: Esta función ya no está disponible');
}

function listAftersale(db, memberId, page, limit) {
  const safePage = Number(page || 1), safeLimit = Number(limit || 20);
  if (!Number.isSafeInteger(safePage) || safePage < 1 || !Number.isSafeInteger(safeLimit) || safeLimit < 1 || safeLimit > 100) reject(400, 'Paginación no válida.');
  return db.prepare('SELECT * FROM goods_order_aftersale WHERE member_id=? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, safeLimit, (safePage - 1) * safeLimit);
}
function listRefunds(db, memberId, page, limit) {
  const safePage = Number(page || 1), safeLimit = Number(limit || 20);
  if (!Number.isSafeInteger(safePage) || safePage < 1 || !Number.isSafeInteger(safeLimit) || safeLimit < 1 || safeLimit > 100) reject(400, 'Paginación no válida.');
  return db.prepare('SELECT * FROM goods_order_refund WHERE member_id=? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, safeLimit, (safePage - 1) * safeLimit);
}

module.exports = {
  ensureLifecycleTables, cancel, ship, confirmReceipt,
  applyAftersale, reviewAftersale, handleRefundCallback,
  listAftersale, listRefunds
};
