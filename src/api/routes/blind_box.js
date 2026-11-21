/**
 * 原版 H5 blind_box API 路由
 * 覆盖 blind_box 组全部 6 个端点
 */
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const yfs = require('../lib/yfs-xiang');
const pairMatch = require('../lib/pair-match');

const router = express.Router();
yfs.ensureSchema(getDB());
pairMatch.ensureSchema(getDB());

function handle(action){return(req,res)=>{try{return res.json({code:200,msg:'success',data:action(req)});}catch(error){if(!error.businessCode)console.error('[blind_box]',error.code||'STORAGE_ERROR');return res.json({code:error.businessCode||500,msg:error.businessCode?error.message:'操作失败',data:null});}};}

// ==================== 盲盒列表 ====================
router.get('/list', (req, res) => {
  const { page = 1, limit = 20, type } = req.query;
  const db = getDB();
  
  let whereClause = 'WHERE status = 1';
  const params = [];
  
  if (type !== undefined && type !== '') {
    whereClause += ' AND type = ?';
    params.push(type);
  }
  
  const list = db.prepare(`
    SELECT * FROM blind_box
    ${whereClause}
    ORDER BY sort DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: list });
});

// ==================== 福袋详情 ====================
router.get('/get_fukubukuro_detail', (req, res) => {
  const { type, blind_box_id, current_xiang, xiang_number } = req.query;
  const db = getDB();
  
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ?').get(blind_box_id);
  if (!box) {
    return res.json({ code: 404, msg: '盲盒不存在', data: null });
  }
  
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(blind_box_id);
  
  res.json({ code: 200, msg: 'success', data: { ...box, goods, current_xiang, xiang_number } });
});

// ==================== YFS 盲盒详情 ====================
router.get('/get_yfs_box_detail', handle(req=>{
 const { type, blind_box_id, current_xiang, xiang_number } = req.query;
 return yfs.getDetail(getDB(), blind_box_id, current_xiang, xiang_number);
}));

// ==================== YFS 箱号列表（changeBox 选择用） ====================
router.get('/get_yfs_box_xiang_list', handle(req=>{
 const { blind_box_id } = req.query;
 return yfs.listXiang(getDB(), blind_box_id);
}));

// ==================== YFS 锁箱/解锁/排队 ====================
router.post('/lock_box', authMiddleware, handle(req=>yfs.lock(getDB(), req.user.id, req.body.blind_box_id ?? req.body.box_id, Number(req.body.xiang_number ?? req.body.current_xiang))));
router.post('/unlock_box', authMiddleware, handle(req=>yfs.unlock(getDB(), req.user.id, req.body.blind_box_id ?? req.body.box_id, Number(req.body.xiang_number ?? req.body.current_xiang))));
router.get('/join_queue', authMiddleware, handle(req=>yfs.joinQueue(getDB(), req.user.id, req.query.blind_box_id ?? req.query.box_id, Number(req.query.xiang_number ?? req.query.current_xiang))));
router.post('/join_queue', authMiddleware, handle(req=>yfs.joinQueue(getDB(), req.user.id, req.body.blind_box_id ?? req.body.box_id, Number(req.body.xiang_number ?? req.body.current_xiang))));
router.get('/cancel_queue', authMiddleware, handle(req=>yfs.cancelQueue(getDB(), req.user.id, req.query.blind_box_id ?? req.query.box_id, Number(req.query.xiang_number ?? req.query.current_xiang))));
router.post('/cancel_queue', authMiddleware, handle(req=>yfs.cancelQueue(getDB(), req.user.id, req.body.blind_box_id ?? req.body.box_id, Number(req.body.xiang_number ?? req.body.current_xiang))));
router.get('/get_queue_status', authMiddleware, handle(req=>yfs.queueStatus(getDB(), req.query.blind_box_id ?? req.query.box_id, Number(req.query.xiang_number ?? req.query.current_xiang))));
router.post('/get_queue_status', authMiddleware, handle(req=>yfs.queueStatus(getDB(), req.body.blind_box_id ?? req.body.box_id, Number(req.body.xiang_number ?? req.body.current_xiang))));

// One committed operation: purchase + draw + replay record share the outer transaction.
// The ordinary order routes call these exact handlers; nested SQLite transactions use savepoints.
router.post('/open', authMiddleware, (req, res) => {
  const clientPlayType = req.body.play_type;
  if(clientPlayType!==undefined && clientPlayType!=='normal' && clientPlayType!=='yfs' && clientPlayType!=='tower' && clientPlayType!=='ring'){
    return res.json({code:501,msg:'该专用玩法尚未实现，未执行普通开奖',data:null});
  }
  const { positiveInteger, id, requestId } = require('../lib/validate');
  const { bodyHash, findExisting, saveResult } = require('../lib/idempotency');
  const { createOrder, drawOrder } = require('./order').handlers;
  // Cached original openBox client sends only an already-paid order_no.
  // This adapter must never create another order or debit the wallet again.
  if (req.body.order_no !== undefined) {
    if (['box_id','count','buy_count'].some(field => req.body[field] !== undefined)) {
      return res.json({ code: 400, msg: 'order_no 不能与购买参数混用', data: null });
    }
    return drawOrder(req, res);
  }
  const { box_id, count = 1, request_id, xiang_number } = req.body;
  const boxIdCheck = id(box_id), quantity = positiveInteger(count), key = requestId(request_id);
  if (!boxIdCheck.valid || !quantity.valid || !key.valid) {
    return res.json({ code: 400, msg: 'box_id、count 或 request_id 不合法', data: null });
  }
  const db = getDB(), action = 'blind_box_open';

  // 服务端可信玩法类型：从 box 配置推导，不信任客户端 play_type。
  const boxRow = db.prepare('SELECT * FROM blind_box WHERE id = ?').get(boxIdCheck.value);
  if (!boxRow) {
    return res.json({ code: 404, msg: '盲盒不存在', data: null });
  }
  const rawType = boxRow.box_type !== undefined && boxRow.box_type !== null && boxRow.box_type !== ''
    ? boxRow.box_type : boxRow.type;
  const numericType = Number(rawType);
  let serverPlayType = 'normal';
  if (Number.isFinite(numericType)) {
    if (numericType === 2) serverPlayType = 'yfs';
    else if (numericType === 6) serverPlayType = 'tower';
    else if (numericType === 3) serverPlayType = 'ring';
    else if (numericType === 1) serverPlayType = 'normal';
  } else {
    const s = String(rawType || '').trim().toLowerCase();
    if (s === 'yfs' || s === '2' || s === '2.0') serverPlayType = 'yfs';
    else if (s === 'tower' || s === '6' || s === '6.0') serverPlayType = 'tower';
    else if (s === 'ring' || s === '3' || s === '3.0') serverPlayType = 'ring';
  }
  if (serverPlayType === 'tower' || serverPlayType === 'ring') {
    return res.json({code:501,msg:'该专用玩法尚未实现，未执行普通开奖',data:null});
  }

  // 完整业务摘要：包含 play_type / xiang_number，防止变参绕过。
  const summary = {
    action,
    box_id: boxIdCheck.value,
    count: quantity.value,
    play_type: serverPlayType,
    xiang_number: xiang_number !== undefined && xiang_number !== null ? xiang_number : null,
  };
  const hash = bodyHash(action, summary);
  function invoke(handler, body, options) {
    let response;
    handler({ user: req.user, body }, { json(value) { response = value; return value; } }, options);
    if (!response || response.code !== 200) {
      const error = new Error('OPEN_STEP_FAILED');
      error.response = response || { code: 500, msg: '开盒失败', data: null };
      throw error;
    }
    return response.data;
  }
  try {
    const result = db.transaction(() => {
      const existing = findExisting(db, req.user.id, action, key.value);
      if (existing) {
        if (existing.body_hash !== hash) {
          const error = new Error('REQUEST_CONFLICT');
          error.response = { code: 409, msg: 'request_id 已存在但请求内容不同', data: null };
          throw error;
        }
        return JSON.parse(existing.result_json);
      }
      const order = invoke(createOrder, { box_id: boxIdCheck.value, buy_count: quantity.value, request_id: key.value, play_type: serverPlayType, xiang_number }, { action: 'open_create', releaseXiang: false });
      const draw = invoke(drawOrder, { order_no: order.order_no });
      const result = { ...order, ...draw };
      saveResult(db, req.user.id, action, key.value, hash, result);
      return result;
    }).immediate();
    return res.json({ code: 200, msg: '开盒成功', data: result });
  } catch (error) {
    if (error.response) return res.json(error.response);
    console.error('[blind_box/open]', error.message);
    return res.json({ code: 500, msg: '开盒失败', data: null });
  }
});

// ==================== 对对碰愿望/碰撞/累积保底 ====================
// R15-P1-01: 原站契约全部为 GET 方法（见 gameplay-public-call-contracts.json）
router.get('/get_pair_match_accumulate_info', authMiddleware, handle(req=>pairMatch.accumulateInfo(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id)));
// 原站 get_pair_match_box_goods 返回 401（需登录），当前实现补充 authMiddleware
router.get('/get_pair_match_box_goods', authMiddleware, handle(req=>{
 const { box_id } = req.query;
 const db=getDB();
 const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(box_id);
 return goods;
}));
router.get('/box_match_guarantee_goods', handle(req=>{
 const db=getDB();
 const guarantee = db.prepare('SELECT * FROM ddp_guarantee_goods ORDER BY sort').all();
 return guarantee;
}));
// R15-P1-01: 原站契约为 GET，参数通过 query 传递
router.get('/choose_wish_goods', authMiddleware, handle(req=>pairMatch.chooseWishGoods(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id, req.query.goods_id)));
router.get('/pair_box_collision', authMiddleware, handle(req=>pairMatch.pairBoxCollision(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id, req.query.goods_id, req.query.start_idx, req.query.end_idx)));
router.get('/open_wish_card', authMiddleware, handle(req=>pairMatch.openWishCard(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id)));

// R15-P1-01: 恢复原路径 /api/blind_box/get_challengers_count（原站契约）
router.get('/get_challengers_count', handle(req=>{
  const lord = require('../lib/gameplay-lord');
  return lord.getChallengersCount(getDB(), req.query.blind_box_id ?? req.query.box_id);
}));

// Original rule/state implementations are unfinished. Never report a no-op as success.
const unavailable=(req,res)=>res.json({code:501,msg:'该玩法的专用规则与状态流程尚未实现',data:null});
for(const endpoint of ['get_fukubukuro_box_xiang_list','get_lt_box_xiang_list'])router.get('/'+endpoint,unavailable);
module.exports=router;
