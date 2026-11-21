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
const commission=require('../lib/commission');
shop.ensureShopTables(getDB());
lifecycle.ensureLifecycleTables(getDB());
commission.ensureSchema(getDB());

// ==================== 充值（已关闭直接到账，需支付回调） ====================
// R4-P0-01: 禁止会员直接到账，只能创建待支付订单
// M1/M2: 按会员币种处理金额，严格校验小数位
router.post('/recharge', (req, res) => {
  const memberId = req.user.id;
  const { amount, pay_type = 'balance' } = req.body;
  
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
    // 检查是否有未支付的相同金额订单
    const existing = db.prepare(`
      SELECT payment_no FROM payment_log 
      WHERE member_id = ? AND amount_cents = ? AND payment_status = 'pending'
      AND created_at > datetime('now', '-30 minutes')
    `).get(memberId, amountCents);
    
    if (existing) {
      return { payment_no: existing.payment_no, status: 'pending', message: '已有待支付订单' };
    }
    
    db.prepare(`
      INSERT INTO payment_log (payment_no, member_id, order_no, amount, amount_cents, currency, payment_method, payment_status)
      VALUES (?, ?, NULL, ?, ?, ?, ?, 'pending')
    `).run(paymentNo, memberId, amountNum, amountCents, currency, pay_type);
    
    return { payment_no: paymentNo, status: 'pending', message: '请完成支付' };
  })();
  
  res.json({ code: 200, msg: '请完成支付', data: result });
});

// ==================== 提现（R4-P1-10: 严格金额校验+条件更新+分单位） ====================
const withdrawalService=require('../lib/withdrawal');
withdrawalService.ensureSchema(getDB());
router.post('/withdraw',withdrawalService.handler(getDB));

router.get('/list', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 20, type } = req.query;
  const db = getDB();
  
  let list;
  if (type === 'withdrawal') {
    list = db.prepare('SELECT * FROM withdrawal WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(memberId, limit, (page - 1) * limit);
  } else {
    list = db.prepare('SELECT * FROM blind_box_order WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(memberId, limit, (page - 1) * limit);
  }
  
  res.json({ code: 200, msg: 'success', data: type==='withdrawal'?list:boxContract.projectMany(db,list) });
});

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
    return res.json({ code: 404, msg: '订单不存在', data: null });
  }
  
  const prizes = db.prepare('SELECT * FROM prize_record WHERE order_no = ?').all(req.params.order_no);
  
  res.json({ code: 200, msg: 'success', data: { ...boxContract.projectMany(db,[order])[0], prizes } });
});

// Paid blind-box orders are draw intents. Physical receipt belongs to individual prizes.
// The extended cancel/confirm_receipt handlers below distinguish box orders from goods orders.

// ==================== 商品订单履约 ====================
// Blind-box draw intents are not physical orders; keep their guards distinct.
router.post('/cancel/:order_no',(req,res)=>{
 const db=getDB();
 try {
  const box=db.prepare('SELECT id FROM blind_box_order WHERE order_no=? AND member_id=?').get(req.params.order_no,req.user.id);
  if (box) return res.json({code:400,msg:'已付款盲盒订单不能通过此入口取消',data:null});
  const result=lifecycle.cancel(db,req.params.order_no,req.user.id,String(req.body?.reason||''));
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
router.post('/ship/:order_no',(req,res)=>{
 const db=getDB();
 try {
  const result=lifecycle.ship(db,req.params.order_no,req.user.id,req.body?.tracking_no);
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
router.post('/confirm_receipt',(req,res)=>{
 const db=getDB();
 try {
  const box=db.prepare('SELECT id FROM blind_box_order WHERE order_no=? AND member_id=?').get(req.body.order_no,req.user.id);
  if (box) return res.json({code:400,msg:'实物奖品须按奖品发货状态确认收货',data:null});
  const result=lifecycle.confirmReceipt(db,req.body.order_no,req.user.id);
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
router.post('/aftersale/apply',(req,res)=>{
 const db=getDB();
 try {
  const {order_no,type,reason,images}=req.body||{};
  const result=lifecycle.applyAftersale(db,order_no,req.user.id,type,reason,images);
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
router.get('/aftersale/list',(req,res)=>{
 const db=getDB();
 try {
  return res.json({code:200,msg:'success',data:lifecycle.listAftersale(db,req.user.id,req.query.page,req.query.limit)});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
router.get('/refund/list',(req,res)=>{
 const db=getDB();
 try {
  return res.json({code:200,msg:'success',data:lifecycle.listRefunds(db,req.user.id,req.query.page,req.query.limit)});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
// Admin review of an aftersale: approve refunds to balance, reject closes it.
router.post('/aftersale/review',(req,res)=>{
 const db=getDB();
 try {
  const {aftersale_id,approve,note}=req.body||{};
  const id=Number(aftersale_id);
  if(!Number.isSafeInteger(id)||id<=0) return res.json({code:400,msg:'售后ID不合法',data:null});
  const result=lifecycle.reviewAftersale(db,id,!!approve,note);
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});
// Local signed-callback fixture adapter; real gateways remain external (X03).
// H1 修复：退款回调必须携带签名，否则拒绝。
router.post('/refund/callback',(req,res)=>{
 const db=getDB();
 try {
  const { payload, signature } = req.body || {};
  if (!payload || !signature) return res.json({code:400,msg:'回调参数不完整（需要 payload + signature）',data:null});
  const result=lifecycle.handleRefundCallback(db,payload,signature);
  return res.json({code:200,msg:'success',data:result});
 } catch(e){ return res.json(require('../lib/security').errorBody(e, 500)); }
});

// ==================== R15-P1-02: 签名回调/通知/归因产品实现 ====================
const callbackHandler = require('../lib/callback-handler');
callbackHandler.ensureSchema(getDB());

// 签名支付回调端点（本地 fixture 调用）
router.post('/payment/callback',(req,res)=>{
 const db=getDB();
 try {
  const { payload, signature } = req.body || {};
  if (!payload || !signature) return res.json({code:400,msg:'回调参数不完整',data:null});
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
 const expectedKey = process.env.INTERNAL_API_KEY;
 if (!expectedKey || internalKey !== expectedKey) {
   return res.json({code:403,msg:'需要内部密钥',data:null});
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
 const expectedKey = process.env.INTERNAL_API_KEY;
 if (!expectedKey || internalKey !== expectedKey) {
   return res.json({code:403,msg:'需要内部密钥',data:null});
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

// ==================== 佣金账本 ====================
router.post('/commission/accrue',commission.handler(getDB).accrue);
router.get('/commission/list',commission.handler(getDB).list);
router.post('/commission/settle',commission.handler(getDB).settle);

// ==================== 兑换中心 ====================
router.post('/exchange/create', (req, res) => {
  const memberId = req.user.id;
  const { goods_id, address_id } = req.body;
  const db = getDB();
  
  const goods = db.prepare('SELECT * FROM integral_goods WHERE id = ? AND status = 1').get(goods_id);
  if (!goods) {
    return res.json({ code: 404, msg: '商品不存在', data: null });
  }
  
  const user = db.prepare('SELECT integral FROM member WHERE id = ?').get(memberId);
  if (user.integral < goods.integral) {
    return res.json({ code: 400, msg: '积分不足', data: null });
  }
  
  const result = db.transaction(() => {
    db.prepare('UPDATE member SET integral = integral - ? WHERE id = ?').run(goods.integral, memberId);
    
    db.prepare(`
      INSERT INTO integral_order (member_id, goods_id, address_id, integral, status)
      VALUES (?, ?, ?, ?, 0)
    `).run(memberId, goods_id, address_id, goods.integral);
    
    return { integral: user.integral - goods.integral };
  })();
  
  res.json({ code: 200, msg: '兑换成功', data: result });
});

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

router.post('/task/receive', (req, res) => {
  const memberId = req.user.id;
  const { task_id } = req.body;
  const db = getDB();

  const taskId = Number(task_id);
  if (!Number.isInteger(taskId) || taskId < 1) {
    return res.json({ code: 400, msg: '任务ID不合法', data: null });
  }

  const task = db.prepare('SELECT * FROM task WHERE id = ?').get(taskId);
  if (!task) {
    return res.json({ code: 404, msg: '任务不存在', data: null });
  }

  try {
    // 幂等：仅 received=0 的行发奖，原子 UPDATE 的 changes 决定是否真正发放
    const result = db.transaction(() => {
      const claim = db.prepare(`
        UPDATE member_task SET received = 1, received_at = datetime('now'), updated_at = datetime('now'))
        WHERE member_id = ? AND task_id = ? AND received = 0
      `).run(memberId, taskId);

      if (claim.changes === 0) return { alreadyReceived: true };

      if (task.reward_type === 'integral') {
        db.prepare('UPDATE member SET integral = integral + ? WHERE id = ?').run(task.reward_val, memberId);
      } else if (task.reward_type === 'balance') {
        db.prepare('UPDATE member SET balance = balance + ? WHERE id = ?').run(task.reward_val, memberId);
      }
      return { alreadyReceived: false };
    })();

    if (result.alreadyReceived) {
      return res.json({ code: 200, msg: '任务奖励已领取', data: null });
    }
    return res.json({ code: 200, msg: '领取成功', data: null });
  } catch (error) {
    console.error('[order-ext/task/receive]', error.code || 'STORAGE_ERROR');
    return res.json({ code: 500, msg: '领取失败，请稍后重试', data: null });
  }
});

// 商品订单：不传status表示全部；显式0仍只查待支付。
router.get('/get_goods_order', (req,res) => {
  const db=getDB(), page=Number(req.query.page || 1), limit=20;
  const status=req.query.status;
  if (!Number.isSafeInteger(page) || page<1 || page>1000000 ||
      (status!==undefined && status!=='all' && !['0','1','2','3','4','9'].includes(String(status))))
    return res.json({code:400,msg:'分页或状态不合法',data:null});
  let where='go.member_id=?'; const args=[req.user.id];
  if (status!==undefined && status!=='all') {where+=' AND go.status=?';args.push(Number(status));}
  const total=db.prepare(`SELECT COUNT(*) AS n FROM goods_order go WHERE ${where}`).get(...args).n;
  const list=db.prepare(`SELECT go.*,g.name AS goods_name,g.cover AS goods_image FROM goods_order go
    LEFT JOIN goods g ON go.goods_id=g.id WHERE ${where} ORDER BY go.id DESC LIMIT ? OFFSET ?`)
    .all(...args,limit,(page-1)*limit).map(o=>shop.describeOrder(db,o));
  res.json({code:200,msg:'success',data:{list,total,page,limit}});
});
router.get('/get_goods_order_info', (req,res) => {
  const db=getDB(), id=Number(req.query.order_id);
  const no=req.query.order_no;
  if ((!Number.isSafeInteger(id) || id<=0) && (typeof no!=='string' || !no || no.length>100))
    return res.json({code:400,msg:'订单标识不合法',data:null});
  const byId=Number.isSafeInteger(id) && id>0;
  const order=db.prepare(`SELECT go.*,g.name AS goods_name,g.cover AS goods_image FROM goods_order go
    LEFT JOIN goods g ON go.goods_id=g.id WHERE ${byId?'go.id':'go.order_no'}=? AND go.member_id=?`)
    .get(byId?id:no,req.user.id);
  if (!order) return res.json({code:404,msg:'订单不存在',data:null});
  res.json({code:200,msg:'success',data:shop.describeOrder(db,order)});
});

// ==================== 奖品记录（仓库列表） ====================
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
    return res.json({ code: 400, msg: 'prize_id 无效', data: null });
  }
  
  const prize = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ?').get(prizeId, memberId);
  if (!prize) {
    return res.json({ code: 404, msg: '奖品不存在或无权访问', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: prize });
});

router.get('/prize_give_log', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, type = 0 } = req.query;
  const db = getDB();
  
  let logs;
  if (type === 0) {
    logs = db.prepare('SELECT * FROM prize_give_log WHERE from_uid = ? ORDER BY id DESC LIMIT 20 OFFSET ?')
      .all(memberId, (page - 1) * 20);
  } else {
    logs = db.prepare('SELECT * FROM prize_give_log WHERE to_uid = ? ORDER BY id DESC LIMIT 20 OFFSET ?')
      .all(memberId, (page - 1) * 20);
  }
  
  res.json({ code: 200, msg: 'success', data: logs });
});

// ==================== 奖品操作 ====================
router.post('/apply_deliver', prizeActions.handler(getDB, prizeActions.deliver));

router.post('/confirm_deliver', prizeActions.handler(getDB, prizeActions.receipt));

// prize_exchange 已移至 order.js（含事务和 changes 检查）

router.post('/prize_give', prizeActions.handler(getDB, prizeActions.transfer));

// redraw_prize 已移至 prize_record.js（真实重抽逻辑）

// ==================== 保险柜 ====================
router.post('/prize_safe_box', prizeActions.handler(getDB, prizeActions.safe));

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

router.get('/get_apply_deliver_price', (req, res) => {
  res.json({ code: 200, msg: 'success', data: { price: 0 } });
});

// ==================== 抽奖审核 ====================
router.post('/draw_audit', (req, res) => {
  res.json({ code: 200, msg: 'success', data: { passed: true } });
});

module.exports = router;
