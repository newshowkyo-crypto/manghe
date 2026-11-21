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
function inputs(body, requireRequest = false) {
  const goodsId = Number(body.goods_id);
  const count = body.count === undefined ? 1 : body.count;
  if (!Number.isSafeInteger(goodsId) || goodsId <= 0 || !positiveInteger(count).valid) reject(400, '商品或数量不合法');
  let addressId = null;
  if (body.address_id !== undefined && body.address_id !== null && body.address_id !== '') {
    addressId = Number(body.address_id);
    if (!Number.isSafeInteger(addressId) || addressId <= 0) reject(400, '地址不合法');
  }
  const request = requestId(body.request_id);
  if (requireRequest && !request.valid) reject(400, '请提供有效request_id');
  if (body.quote_hash !== undefined && !/^[a-f0-9]{64}$/.test(body.quote_hash)) reject(400, '报价标识不合法');
  let couponId = null;
  if (body.coupon_id !== undefined && body.coupon_id !== null && body.coupon_id !== '') {
    couponId = Number(body.coupon_id);
    if (!Number.isSafeInteger(couponId) || couponId <= 0) reject(400, '优惠券不合法');
  }
  return { goodsId, count, addressId, request: request.value, quoteHash: body.quote_hash || null, couponId };
}
function quote(db, memberId, values) {
  const member = db.prepare('SELECT balance, currency_code, country_code FROM member WHERE id=? AND status=1').get(memberId);
  if (!member) reject(404, '用户不存在或已禁用');
  const goods = db.prepare('SELECT * FROM goods WHERE id=? AND status=1').get(values.goodsId);
  if (!goods) reject(404, '商品不存在或已下架');
  if (goods.stock !== -1 && goods.stock < values.count) reject(400, '商品库存不足');
  if (values.addressId && !db.prepare('SELECT id,country FROM member_address WHERE id=? AND member_id=?').get(values.addressId, memberId)) reject(404, '地址不存在');
  const currency = (member.currency_code || 'CNY').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) reject(400, '钱包币种不合法');
  const price = Number(goods.price);
  const sourceMinor = toCents(price, 'CNY');
  if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(sourceMinor) || sourceMinor <= 0 || Math.abs(price * 100 - sourceMinor) > 1e-7) reject(400, '商品价格不合法');
  let rate = 1, rateVersion = 'CNY:1';
  if (currency !== 'CNY') {
    const row = db.prepare('SELECT id,rate,updated_at FROM currency_rate WHERE from_code=? AND to_code=? ORDER BY id DESC LIMIT 1').get('CNY', currency);
    if (!row || !Number.isFinite(row.rate) || row.rate <= 0) reject(400, '钱包币种缺少有效汇率');
    rate = row.rate;
    rateVersion = `${row.id}:${row.updated_at}:${row.rate}`;
  }
  const unit = convertMinor(sourceMinor, rate, 'CNY', currency);
  const goodsTotal = unit * values.count;
  if (!Number.isSafeInteger(unit) || unit <= 0 || !Number.isSafeInteger(goodsTotal)) reject(400, '金额超出有效范围');
  // Freight is quoted from the destination region when an address is selected; it is
  // added to the settlement total in the same currency and never silently zero.
  let freightMinor = 0, freightRegion = null, freightCurrency = currency;
  if (values.addressId) {
    const address = db.prepare('SELECT country FROM member_address WHERE id=? AND member_id=?').get(values.addressId, memberId);
    const region = (address?.country || '').trim().toUpperCase();
    if (region) {
      const freight = db.prepare('SELECT price FROM config_freight WHERE region=? ORDER BY id DESC LIMIT 1').get(region);
      if (freight && Number.isFinite(Number(freight.price)) && Number(freight.price) >= 0) {
        // Source freight is already stored in CNY minor units (fen).
        const freightSource = Math.round(Number(freight.price));
        freightMinor = convertMinor(freightSource, rate, 'CNY', currency);
        freightRegion = region;
      }
    }
  }
  // Coupon discount is applied in the settlement currency after freight; it can never
  // make the payable total negative and is snapshotted on redemption.
  let discountMinor = 0, couponSnapshot = null;
  if (values.couponId) {
    const owned = db.prepare('SELECT mc.id, mc.status, mc.expired_at, ct.value, ct.min_amount, ct.scope FROM member_coupon mc JOIN coupon_template ct ON ct.id=mc.template_id WHERE mc.id=? AND mc.member_id=?').get(values.couponId, memberId);
    if (!owned) reject(404, '优惠券不存在');
    if (owned.status !== 1) reject(400, '优惠券不可用');
    if (owned.expired_at && owned.expired_at <= new Date().toISOString().slice(0, 19).replace('T', ' ')) reject(400, '优惠券已过期');
    const threshold = convertMinor(toCents(Number(owned.min_amount || 0), 'CNY'), rate, 'CNY', currency);
    if (goodsTotal < threshold) reject(400, '未达到优惠券使用门槛');
    discountMinor = convertMinor(toCents(Number(owned.value), 'CNY'), rate, 'CNY', currency);
    if (discountMinor <= 0) reject(400, '优惠券金额不合法');
    if (discountMinor > goodsTotal) discountMinor = goodsTotal;
    couponSnapshot = { member_coupon_id: values.couponId, value_minor: discountMinor };
  }
  const total = goodsTotal + freightMinor - discountMinor;
  if (!Number.isSafeInteger(total) || total < 0) reject(400, '金额超出有效范围');
  const result = { goods_id: values.goodsId, count: values.count, currency, currency_decimals: currencyDecimals(currency),
    unit_price: unit, goods_total: goodsTotal, shipping_minor: freightMinor, freight_region: freightRegion,
    discount_minor: discountMinor, total, amount_unit: 'minor', amount_version: 2,
    source_currency: 'CNY', source_unit_minor: sourceMinor, rate, rate_version: rateVersion };
  result.quote_hash = idem.bodyHash('goods_quote', result);
  return { result, member, goods };
}
function purchase(db, memberId, body) {
  const v = inputs(body, true);
  const hash = idem.bodyHash(ACTION, { goods_id:v.goodsId, count:v.count, address_id:v.addressId, coupon_id:v.couponId, quote_hash:v.quoteHash });
  // IMMEDIATE serializes independent connections before reading price, inventory or replay state.
  return db.transaction(() => {
    const old = idem.findExisting(db, memberId, ACTION, v.request);
    if (old) {
      if (old.body_hash !== hash) reject(409, 'request_id已存在但请求内容不同');
      return JSON.parse(old.result_json);
    }
    const { result:q, member, goods } = quote(db, memberId, v);
    if (v.quoteHash && v.quoteHash !== q.quote_hash) reject(409, '报价已变化，请确认最新报价');
    const paid = db.prepare('UPDATE member SET balance=balance-? WHERE id=? AND balance>=?').run(q.total, memberId, q.total);
    if (!paid.changes) reject(400, '余额不足');
    const stock = db.prepare('UPDATE goods SET stock=CASE WHEN stock=-1 THEN -1 ELSE stock-? END WHERE id=? AND status=1 AND (stock=-1 OR stock>=?)').run(v.count, v.goodsId, v.count);
    if (!stock.changes) reject(400, '商品库存不足');
    // Redeem the coupon inside the same transaction so a replay or failure cannot
    // consume it twice or leave it usable after a rolled-back order.
    if (v.couponId) {
      const redeemed = db.prepare("UPDATE member_coupon SET status=0, used_at=datetime('now') WHERE id=? AND member_id=? AND status=1").run(v.couponId, memberId);
      if (redeemed.changes !== 1) reject(409, '优惠券已被使用或不可用');
    }
    const orderNo = 'GOODS' + Date.now() + crypto.randomBytes(6).toString('hex').toUpperCase();
    const inserted = db.prepare(`INSERT INTO goods_order(order_no,member_id,goods_id,qty,price,total,address_id,status,currency)
      VALUES(?,?,?,?,?,?,?,1,?)`).run(orderNo,memberId,v.goodsId,v.count,q.unit_price,q.total,v.addressId,q.currency);
    const orderId = Number(inserted.lastInsertRowid);
    db.prepare(`INSERT INTO goods_order_payment(order_id,source_currency,source_unit_minor,settlement_currency,settlement_unit_minor,
      settlement_total_minor,rate,rate_version,quote_hash,goods_name,goods_image) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
      .run(orderId,'CNY',q.source_unit_minor,q.currency,q.unit_price,q.total,q.rate,q.rate_version,q.quote_hash,goods.name,goods.cover || null);
    if (v.couponId) {
      const templateId = db.prepare('SELECT template_id FROM member_coupon WHERE id=?').get(v.couponId).template_id;
      db.prepare(`INSERT INTO goods_order_coupon(order_id,member_coupon_id,template_id,coupon_currency,discount_minor) VALUES(?,?,?,?,?)`)
        .run(orderId, v.couponId, templateId, q.currency, q.discount_minor);
    }
    if (q.freight_region) {
      db.prepare(`INSERT INTO goods_order_freight(order_id,region,freight_currency,freight_minor) VALUES(?,?,?,?)`)
        .run(orderId, q.freight_region, q.currency, q.shipping_minor);
    }
    db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no) VALUES(?,'goods',?,?,?,'商品购买',?)`)
      .run(memberId,-q.total,member.balance,member.balance-q.total,orderNo);
    // R15-P1-02: 同事务写归因 outbox（由真实订单事件触发）
    callbackHandler.createAttributionEvent(db, 'order_created', orderId, orderNo, memberId, {
      order_id: orderId,
      order_no: orderNo,
      goods_id: v.goodsId,
      qty: v.count,
      amount_minor: q.total,
      currency: q.currency,
      timestamp: new Date().toISOString(),
    });
    const result = { ...q, order_id:orderId,order_no:orderNo,status:1,payment_status:'paid',balance:member.balance-q.total };
    idem.saveResult(db,memberId,ACTION,v.request,hash,result);
    return result;
  }).immediate();
}
function describeOrder(db, order) {
  if (!order) return null;
  const payment = db.prepare('SELECT * FROM goods_order_payment WHERE order_id=?').get(order.id);
  return payment ? { ...order,goods_name:payment.goods_name,goods_image:payment.goods_image,
    amount_unit:'minor',amount_version:payment.amount_version,currency:payment.settlement_currency,
    payment_status:'paid',pay_time:payment.paid_at,pay_type_text:'balance',quote:payment }
    : { ...order,amount_unit:'legacy_unverified',amount_version:null,payment_status:'unverified' };
}
module.exports = { ensureShopTables, inputs, quote, purchase, describeOrder };
