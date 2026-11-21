/**
 * 原版 H5 pay 路由
 * 覆盖 pay 组静态解析补充端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

const shop = require('../lib/shop');
shop.ensureShopTables(getDB());
function shopAction(action) {
  return (req,res) => {
    try { return res.json({code:200,msg:'success',data:action(getDB(),req.user.id,req.body)}); }
    catch(e) {
      if (!e.businessCode) console.error('[shop]', e.code || 'STORAGE_ERROR');
      return res.json({code:e.businessCode || 500,msg:e.businessCode ? e.message : '购买失败，请使用相同请求号重试',data:null});
    }
  };
}
router.post('/quote_goods', shopAction((db,id,body) => shop.quote(db,id,shop.inputs(body)).result));
router.post('/buy_goods_to_warehouse', shopAction(shop.purchase));

// ==================== 获取盲盒价格 ====================
router.post('/get_box_price', (req, res) => {
  const { box_id, count = 1 } = req.body;
  const db = getDB();
  
  const box = db.prepare('SELECT price FROM blind_box WHERE id = ?').get(box_id);
  if (!box) {
    return res.json({ code: 404, msg: '盲盒不存在', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: { price: box.price * count } });
});

// ==================== 商品支付 ====================
router.post('/go_goods_pay', (req, res) => {
  const memberId = req.user.id;
  const { order_id } = req.body;
  const db = getDB();
  
  const order = db.prepare('SELECT * FROM goods_order WHERE id = ? AND member_id = ?').get(order_id, memberId);
  if (!order) {
    return res.json({ code: 404, msg: '订单不存在', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: { order_id } });
});

// ==================== 去支付（未实现） ====================
// R22-P0-01: 禁止普通会员直接到账。无真实供应商时停在 pending，不伪造 paid。
// 真实到账只能由可信供应商确认或已验证签名/金额/币种/订单归属的事件进入同一事务。
router.post('/go_pay', (req, res) => {
  res.json({ code: 501, msg: '支付功能未实现，请使用余额支付或联系管理员', data: null });
});

// ==================== 聚合支付查询（未实现） ====================
router.post('/juhepay_query', (req, res) => {
  res.json({ code: 501, msg: '聚合支付查询未实现', data: null });
});

// ==================== 新手支付（未实现） ====================
router.post('/newer_pay', (req, res) => {
  res.json({ code: 501, msg: '新手支付未实现', data: null });
});

// ==================== PayPal 捕获（未实现） ====================
router.post('/paypal_capture', (req, res) => {
  res.json({ code: 501, msg: 'PayPal 支付未实现', data: null });
});

// ==================== 余额充值（已关闭直接到账） ====================
// R4-P0-01: 禁止会员直接到账，只能创建待支付订单
// M1/M2: 按会员币种处理金额，严格校验小数位
router.post('/recharge_balance', (req, res) => {
  const memberId = req.user.id;
  const { amount } = req.body;
  
  const db = getDB();
  
  // M2: 获取会员币种
  const member = db.prepare('SELECT currency_code FROM member WHERE id=?').get(memberId);
  if (!member) return res.json({ code: 404, msg: '会员不存在', data: null });
  const currency = String(member.currency_code || 'CNY').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return res.json({ code: 400, msg: '会员币种不合法', data: null });
  
  // M1: 严格金额校验（使用 money.js 按币种处理）
  const money = require('../lib/money');
  const amountNum = Number(amount);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return res.json({ code: 400, msg: '充值金额必须大于0', data: null });
  }
  if (amountNum > 100000) {
    return res.json({ code: 400, msg: '单笔充值金额不能超过100000', data: null });
  }
  
  // M1: 校验小数位——金额必须符合币种精度
  const decimals = money.currencyDecimals(currency);
  const factor = 10 ** decimals;
  const scaled = amountNum * factor;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-9) {
    return res.json({ code: 400, msg: `充值金额精度超过 ${decimals} 位小数`, data: null });
  }
  const amountCents = Math.round(scaled);
  
  // 创建待支付订单，不直接加余额
  const paymentNo = 'PAY' + Date.now() + require('../lib/random').randomToken(8).toUpperCase();
  const result = db.transaction(() => {
    db.prepare(`
      INSERT INTO payment_log (payment_no, member_id, order_no, amount, amount_cents, currency, payment_method, payment_status)
      VALUES (?, ?, NULL, ?, ?, ?, 'balance', 'pending')
    `).run(paymentNo, memberId, amountNum, amountCents, currency);
    
    return { payment_no: paymentNo, status: 'pending', message: '请完成支付' };
  })();
  
  res.json({ code: 200, msg: '请完成支付', data: result });
});

// ==================== 风控检查（未实现） ====================
router.post('/risk_check', (req, res) => {
  res.json({ code: 501, msg: '风控检查功能未实现', data: null });
});

// ==================== 获取商品运费报价（未实现） ====================
router.post('/get_goods_freight_quote', (req, res) => {
  res.json({ code: 501, msg: '运费报价功能未实现', data: null });
});

// ==================== 获取订单状态（R4-P1-02: 必须校验归属） ====================
router.get('/get_order_status', (req, res) => {
  const memberId = req.user.id;
  const { order_no } = req.query;
  const db = getDB();
  
  const order = db.prepare('SELECT status FROM blind_box_order WHERE order_no = ? AND member_id = ?').get(order_no, memberId);
  res.json({ code: 200, msg: 'success', data: { status: order ? order.status : null } });
});

// ==================== 订单详情（R4-P1-02: 必须校验归属） ====================
router.post('/order_details', (req, res) => {
  const memberId = req.user.id;
  const { order_no } = req.body;
  const db = getDB();
  
  const order = db.prepare('SELECT * FROM blind_box_order WHERE order_no = ? AND member_id = ?').get(order_no, memberId);
  res.json({ code: 200, msg: 'success', data: order?require('../lib/box-order-contract').projectMany(db,[order])[0]:null });
});

module.exports = router;
