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

function handle(action){return(req,res)=>{try{return res.json({code:200,msg:'success',data:action(req)});}catch(error){if(!error.businessCode)console.error('[blind_box]',error.code||'STORAGE_ERROR');return res.json({code:error.businessCode||500,msg:error.businessCode?error.message:'Error en la operación. Intenta de nuevo.',data:null});}};}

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
router.get('/get_fukubukuro_detail', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const { type, blind_box_id, current_xiang, xiang_number } = req.query;
  const db = getDB();
  
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ?').get(blind_box_id);
  if (!box) {
    return res.json({ code: 404, msg: 'La caja misteriosa no existe.', data: null });
  }
  
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(blind_box_id);
  
  res.json({ code: 200, msg: 'success', data: { ...box, goods, current_xiang, xiang_number } });
});

// ==================== YFS 盲盒详情 ====================
router.get('/get_yfs_box_detail', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>{
 const { type, blind_box_id, current_xiang, xiang_number } = req.query;
 return yfs.getDetail(getDB(), blind_box_id, current_xiang, xiang_number);
}));

// ==================== YFS 箱号列表（changeBox 选择用） ====================
router.get('/get_yfs_box_xiang_list', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>{
 const { blind_box_id } = req.query;
 return yfs.listXiang(getDB(), blind_box_id);
}));

// ==================== YFS 锁箱/解锁/排队 ====================
// ==================== 一番赏锁箱/排队/旧开盒（LOOP-K N02：写冻结字段、绕过可验证机制，恒 410 不随开关恢复，G-91 例外） ====================
const RETIRED = require('../lib/feature-retired').featureRetired;
router.post('/lock_box', authMiddleware, RETIRED);
router.post('/unlock_box', authMiddleware, RETIRED);
router.get('/join_queue', authMiddleware, RETIRED);
router.post('/join_queue', authMiddleware, RETIRED);
router.get('/cancel_queue', authMiddleware, RETIRED);
router.post('/cancel_queue', authMiddleware, RETIRED);
router.get('/get_queue_status', authMiddleware, RETIRED);
router.post('/get_queue_status', authMiddleware, RETIRED);

// ==================== 旧开盒（LOOP-K N02：扣旧余额且绕过概率公示与可验证机制，红线 3 / G-11，恒 410） ====================
router.post('/open', authMiddleware, RETIRED);

// ==================== 对对碰愿望/碰撞/累积保底 ====================
// R15-P1-01: 原站契约全部为 GET 方法（见 gameplay-public-call-contracts.json）
router.get('/get_pair_match_accumulate_info', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pairMatch.accumulateInfo(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id)));
// 原站 get_pair_match_box_goods 返回 401（需登录），当前实现补充 authMiddleware
router.get('/get_pair_match_box_goods', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>{
 const { box_id } = req.query;
 const db=getDB();
 const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(box_id);
 return goods;
}));
router.get('/box_match_guarantee_goods', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>{
 const db=getDB();
 const guarantee = db.prepare('SELECT * FROM ddp_guarantee_goods ORDER BY sort').all();
 return guarantee;
}));
// R15-P1-01: 原站契约为 GET，参数通过 query 传递
router.get('/choose_wish_goods', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pairMatch.chooseWishGoods(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id, req.query.goods_id)));
router.get('/pair_box_collision', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pairMatch.pairBoxCollision(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id, req.query.goods_id, req.query.start_idx, req.query.end_idx)));
router.get('/open_wish_card', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pairMatch.openWishCard(getDB(), req.user.id, req.query.box_id ?? req.query.blind_box_id)));

// R15-P1-01: 恢复原路径 /api/blind_box/get_challengers_count（原站契约）
router.get('/get_challengers_count', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>{
  const lord = require('../lib/gameplay-lord');
  return lord.getChallengersCount(getDB(), req.query.blind_box_id ?? req.query.box_id);
}));

// Original rule/state implementations are unfinished. Never report a no-op as success.
const unavailable=(req,res)=>res.json({code:501,msg:'Las reglas de este juego aún no están implementadas.',data:null});
for(const endpoint of ['get_fukubukuro_box_xiang_list','get_lt_box_xiang_list'])router.get('/'+endpoint, require('../lib/legacy-gameplay').legacyGameplayGuard, unavailable);
module.exports=router;
