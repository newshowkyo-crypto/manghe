/**
 * 原版 H5 Order 扩展 API 路由
 * 覆盖 order 组全部 6 个端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();
const prizeActions = require('../lib/prize-actions');
const shop = require('../lib/shop');
const boxContract=require('../lib/box-order-contract');
const lifecycle=require('../lib/goods-order-lifecycle');
shop.ensureShopTables(getDB());
lifecycle.ensureLifecycleTables(getDB());

// ==================== 充值（已关闭直接到账，需支付回调） ====================
// R4-P0-01: 禁止会员直接到账，只能创建待支付订单
// M1/M2: 按会员币种处理金额，严格校验小数位
router.post('/recharge', (req, res) => {
  const memberId = req.user.id;
  const { amount, pay_type = 'balance' } = req.body;
  
  const db = getDB();
  
  // M2: 获取会员币种
  const member = db.prepare('SELECT currency_code FROM member WHERE id=?').get(memberId);
  if (!member) return res.json({ code: 404, msg: 'El usuario no existe.', data: null });
  const currency = String(member.currency_code || 'MXN').trim().toUpperCase(); // U25：兜底 MX
  if (!/^[A-Z]{3}$/.test(currency)) return res.json({ code: 400, msg: 'Moneda del usuario no válida.', data: null });
  
  // M1: 严格金额校验（使用 money.js 按币种处理）
  const money = require('../lib/money');
  const amountNum = Number(amount);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return res.json({ code: 400, msg: 'El monto debe ser mayor a 0.', data: null });
  }
  if (amountNum > 100000) {
    return res.json({ code: 400, msg: 'El monto por recarga no puede superar 100000.', data: null });
  }
  
  // M1: 校验小数位——金额必须符合币种精度
  const decimals = money.currencyDecimals(currency);
  const factor = 10 ** decimals;
  const scaled = amountNum * factor;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-9) {
    return res.json({ code: 400, msg: `El monto excede ${decimals} decimales permitidos`, data: null });
  }
  const amountCents = Math.round(scaled);
  
  // 创建待支付订单，不直接加余额
  const paymentNo = 'PAY' + Date.now() + require('../lib/random').randomToken(8).toUpperCase();
  const result = db.transaction(() => {
    // 检查是否有未支付的相同金额订单
    const existing = db.prepare(`
      SELECT payment_no FROM payment_log 
      WHERE member_id = ? AND amount_cents = ? AND payment_status = 'pending'
      AND created_at > datetime('now', '-30 minutes')
    `).get(memberId, amountCents);
    
    if (existing) {
      return { payment_no: existing.payment_no, status: 'pending', message: 'Ya tienes un pago pendiente.' };
    }
    
    db.prepare(`
      INSERT INTO payment_log (payment_no, member_id, order_no, amount, amount_cents, currency, payment_method, payment_status)
      VALUES (?, ?, NULL, ?, ?, ?, ?, 'pending')
    `).run(paymentNo, memberId, amountNum, amountCents, currency, pay_type);
    
    return { payment_no: paymentNo, status: 'pending', message: 'Completa el pago.' };
  })();
  
  res.json({ code: 200, msg: 'Completa el pago.', data: result });
});

// ==================== 提现与旧开盒订单查询（LOOP-K N01：上游提现链路下线，G-20） ====================
router.post('/withdraw', require('../lib/feature-retired').featureRetired);
router.get('/list', require('../lib/feature-retired').featureRetired); // LOOP-K N01：上游商城订单查询（G-20）；与旧玩法守卫无关，恒 410（N23 核对后保持）

router.get('/detail/:order_no', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  
  const order = db.prepare(`
    SELECT o.*, b.name as box_name, b.cover_image
    FROM blind_box_order o
    LEFT JOIN blind_box b ON o.box_id = b.id
    WHERE o.order_no = ? AND o.member_id = ?
  `).get(req.params.order_no, memberId);
  
  if (!order) {
    return res.json({ code: 404, msg: 'El pedido no existe.', data: null });
  }
  
  const prizes = db.prepare('SELECT * FROM prize_record WHERE order_no = ?').all(req.params.order_no);
  
  res.json({ code: 200, msg: 'success', data: { ...boxContract.projectMany(db,[order])[0], prizes } });
});

// Paid blind-box orders are draw intents. Physical receipt belongs to individual prizes.
// The extended cancel/confirm_receipt handlers below distinguish box orders from goods orders.

// ==================== 商品订单履约 ====================
// Blind-box draw intents are not physical orders; keep their guards distinct.
// ==================== 原商城履约与售后（LOOP-K N04 / G-11：全部 410；售后退款函数已由 N02 纯 410 化） ====================
router.post('/cancel/:order_no', require('../lib/feature-retired').featureRetired);
router.post('/ship/:order_no', require('../lib/feature-retired').featureRetired);
router.post('/confirm_receipt', require('../lib/feature-retired').featureRetired);
router.post('/aftersale/apply', require('../lib/feature-retired').featureRetired);
router.get('/aftersale/list', require('../lib/feature-retired').featureRetired);
router.get('/refund/list', require('../lib/feature-retired').featureRetired);
router.post('/aftersale/review', require('../lib/feature-retired').featureRetired); // 越权漏洞口（会员可审售后触发退款）随之关闭
router.post('/refund/callback', require('../lib/feature-retired').featureRetired);

// ==================== R15-P1-02: 签名回调/通知/归因产品实现 ====================
const callbackHandler = require('../lib/callback-handler');
callbackHandler.ensureSchema(getDB());

// 签名支付回调端点（本地 fixture 调用）
router.post('/payment/callback',(req,res)=>{
 const db=getDB();
 try {
  const { payload, signature } = req.body || {};
  if (!payload || !signature) return res.json({code:400,msg:'Parámetros de callback incompletos.',data:null});
  const result = callbackHandler.handlePaymentCallback(db, payload, signature);
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});

// 处理归因 outbox（发送到本地 fixture）
// M6: 添加内部密钥校验——防止任意登录用户触发
router.post('/attribution/process',(req,res)=>{
 const db=getDB();
 // M6: 内部密钥校验
 const internalKey = req.headers['x-internal-key'] || req.body?.internal_key;
 const expectedKey = require('../lib/credential-resolver').readRuntime('INTERNAL_API_KEY') || '';
 if (!expectedKey || internalKey !== expectedKey) {
   return res.json({code:403,msg:'Se requiere la clave interna.',data:null});
 }
 callbackHandler.processAttributionOutbox(db, Number(req.body?.limit) || 50)
  .then(results => res.json({code:200,msg:'success',data:results}))
  .catch(e => res.json(require('../lib/security').errorBody(e, 500)));
});

// 处理通知 outbox（发送到本地 fixture）
// M6: 添加内部密钥校验——防止任意登录用户触发
router.post('/notification/process',(req,res)=>{
 const db=getDB();
 // M6: 内部密钥校验
 const internalKey = req.headers['x-internal-key'] || req.body?.internal_key;
 const expectedKey = require('../lib/credential-resolver').readRuntime('INTERNAL_API_KEY') || '';
 if (!expectedKey || internalKey !== expectedKey) {
   return res.json({code:403,msg:'Se requiere la clave interna.',data:null});
 }
 callbackHandler.processNotificationOutbox(db, Number(req.body?.limit) || 50)
  .then(results => res.json({code:200,msg:'success',data:results}))
  .catch(e => res.json(require('../lib/security').errorBody(e, 500)));
});

// 查询归因 outbox 状态
router.get('/attribution/list',(req,res)=>{
 const db=getDB();
 try {
  const { status, limit = 50 } = req.query;
  let rows;
  if (status) {
    rows = db.prepare('SELECT * FROM attribution_outbox WHERE status=? ORDER BY id DESC LIMIT ?').all(status, Number(limit));
  } else {
    rows = db.prepare('SELECT * FROM attribution_outbox ORDER BY id DESC LIMIT ?').all(Number(limit));
  }
  return res.json({code:200,msg:'success',data:rows});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});

// 查询通知 outbox 状态
router.get('/notification/list',(req,res)=>{
 const db=getDB();
 try {
  const { status, limit = 50 } = req.query;
  let rows;
  if (status !== undefined) {
    rows = db.prepare('SELECT * FROM notification_outbox WHERE status=? ORDER BY id DESC LIMIT ?').all(Number(status), Number(limit));
  } else {
    rows = db.prepare('SELECT * FROM notification_outbox ORDER BY id DESC LIMIT ?').all(Number(limit));
  }
  return res.json({code:200,msg:'success',data:rows});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});

// ==================== 佣金账本（LOOP-K N01：上游佣金台账下线，G-21） ====================
router.post('/commission/accrue', require('../lib/feature-retired').featureRetired);
router.get('/commission/list', require('../lib/feature-retired').featureRetired);
router.post('/commission/settle', require('../lib/feature-retired').featureRetired);

// ==================== 兑换中心 ====================
router.post('/exchange/create', require('../lib/feature-retired').featureRetired); // LOOP-K N02：积分商城兑换写冻结字段，G-22 关停

router.get('/exchange/list', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 20 } = req.query;
  const db = getDB();
  
  const list = db.prepare(`
    SELECT io.*, ig.name as goods_name, ig.image as goods_image
    FROM integral_order io
    LEFT JOIN integral_goods ig ON io.goods_id = ig.id
    WHERE io.member_id = ?
    ORDER BY io.id DESC LIMIT ? OFFSET ?
  `).all(memberId, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: list });
});

// ==================== 任务中心 ====================
router.get('/task/center', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  
  const tasks = db.prepare('SELECT * FROM task WHERE status = 1').all();
  const userTasks = db.prepare('SELECT * FROM member_task WHERE member_id = ?').all(memberId);
  
  const taskList = tasks.map(t => {
    const userTask = userTasks.find(ut => ut.task_id === t.id);
    return {
      ...t,
      progress: userTask ? userTask.progress : 0,
      completed: userTask ? userTask.completed : 0,
      received: userTask ? userTask.received : 0,
    };
  });
  
  res.json({ code: 200, msg: 'success', data: taskList });
});

router.post('/task/receive', require('../lib/feature-retired').featureRetired); // LOOP-K N02：任务奖励写冻结字段，G-22 关停

router.get('/get_goods_order', require('../lib/feature-retired').featureRetired); // LOOP-K N04（G-11）：旧商城订单不再展示（G-12）
router.get('/get_goods_order_info', require('../lib/feature-retired').featureRetired);

router.get('/get_prize_record', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 10, goods_source_type, in_safe_box = 0 } = req.query;
  const db = getDB();
  
  let whereClause = 'WHERE member_id = ? AND in_safe_box = ?';
  const params = [memberId, in_safe_box];
  
  if (goods_source_type) {
    const types = goods_source_type.split(',');
    whereClause += ` AND goods_source_type IN (${types.map(() => '?').join(',')})`;
    params.push(...types);
  }
  
  const records = db.prepare(`
    SELECT * FROM prize_record
    ${whereClause}
    ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: records });
});

// R19-01: 按 prize_id 精确查询本人奖品（不依赖分页列表）
router.get('/get_prize_detail', (req, res) => {
  const memberId = req.user.id;
  const prizeId = Number(req.query.prize_id);
  const db = getDB();
  
  if (!prizeId || !Number.isInteger(prizeId)) {
    return res.json({ code: 400, msg: 'prize_id no válido.', data: null });
  }
  
  const prize = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ?').get(prizeId, memberId);
  if (!prize) {
    return res.json({ code: 404, msg: 'El premio no existe o no tienes acceso.', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: prize });
});

router.get('/prize_give_log', require('../lib/feature-retired').featureRetired); // LOOP-K N04（G-11）：转赠记录下线

// ==================== 奖品操作（LOOP-K N04 / G-11：上游入口关停；confirm_deliver 保留） ====================
router.post('/apply_deliver', require('../lib/feature-retired').featureRetired); // 不收运费、不建面单的旧发货入口下线（K2 以 /api/prize/shipping_request 取代）

router.post('/confirm_deliver', prizeActions.handler(getDB, prizeActions.receipt)); // 保留（G-11）

router.post('/prize_give', require('../lib/feature-retired').featureRetired);

router.post('/prize_safe_box', require('../lib/feature-retired').featureRetired);

// ==================== 订单查询 ====================
// ==================== 订单查询 ====================
router.get('/get_blind_box_order', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, status } = req.query;
  const db = getDB();
  
  let orders;
  if (status !== undefined) {
    orders = db.prepare('SELECT * FROM blind_box_order WHERE member_id = ? AND status = ? ORDER BY id DESC LIMIT 20 OFFSET ?')
      .all(memberId, status, (page - 1) * 20);
  } else {
    orders = db.prepare('SELECT * FROM blind_box_order WHERE member_id = ? ORDER BY id DESC LIMIT 20 OFFSET ?')
      .all(memberId, (page - 1) * 20);
  }
  
  res.json({ code: 200, msg: 'success', data: boxContract.projectMany(db,orders) });
});

router.get('/get_express_data', (req, res) => {
  const { order_no } = req.query;
  const db = getDB();
  
  const express = db.prepare('SELECT * FROM express WHERE order_no = ?').get(order_no);
  res.json({ code: 200, msg: 'success', data: express || null });
});

router.get('/get_apply_deliver_price', require('../lib/feature-retired').featureRetired);

// ==================== 抽奖审核 ====================
// ==================== 抽奖审核 ====================
router.post('/draw_audit', (req, res) => {
  res.json({ code: 200, msg: 'success', data: { passed: true } });
});

module.exports = router;
