const crypto = require('crypto');
const { toCents, convertMinor, currencyDecimals } = require('./money');
const idem = require('./idempotency');
const { positiveInteger, requestId } = require('./validate');
const callbackHandler = require('./callback-handler');

const ACTION = 'buy_goods';
function reject(code, message) { throw Object.assign(new Error(message), { businessCode: code }); }
function ensureShopTables(db) {
  idem.ensureTable(db);
  callbackHandler.ensureSchema(db);
  // Coupon redemption is versioned separately from the order amount contract so a
  // coupon change never reinterprets a historical order's currency or rounding.
  db.exec(`CREATE TABLE IF NOT EXISTS goods_order_coupon (
    order_id INTEGER PRIMARY KEY REFERENCES goods_order(id),
    member_coupon_id INTEGER NOT NULL,
    template_id INTEGER NOT NULL,
    coupon_currency TEXT NOT NULL,
    discount_minor INTEGER NOT NULL,
    contract_version INTEGER NOT NULL DEFAULT 2
  )`);
  // Freight is quoted per shipment destination and snapshotted with the order.
  db.exec(`CREATE TABLE IF NOT EXISTS goods_order_freight (
    order_id INTEGER PRIMARY KEY REFERENCES goods_order(id),
    region TEXT NOT NULL,
    freight_currency TEXT NOT NULL,
    freight_minor INTEGER NOT NULL,
    contract_version INTEGER NOT NULL DEFAULT 2
  )`);
  // Separate versioned metadata: never reinterpret or rewrite ambiguous historical orders.
  db.exec(`CREATE TABLE IF NOT EXISTS goods_order_payment (
    order_id INTEGER PRIMARY KEY REFERENCES goods_order(id),
    amount_version INTEGER NOT NULL DEFAULT 2,
    source_currency TEXT NOT NULL,
    source_unit_minor INTEGER NOT NULL,
    settlement_currency TEXT NOT NULL,
    settlement_unit_minor INTEGER NOT NULL,
    settlement_total_minor INTEGER NOT NULL,
    rate REAL NOT NULL,
    rate_version TEXT NOT NULL,
    quote_hash TEXT NOT NULL,
    goods_name TEXT NOT NULL,
    goods_image TEXT,
    paid_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}
// LOOP-K N04（G-11）：原商城的报价/下单/订单投影已随 44 条退役路径删除（quote/purchase/inputs/describeOrder）。
// ensureShopTables 保留：挂载时的建表兜底，goods_order 及附属表不再写入（G-11）。
module.exports = { ensureShopTables };
