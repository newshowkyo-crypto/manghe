/**
 * 原版 H5 welfare_pool 路由
 * 覆盖 welfare_pool 组全部 2 个端点
 * R6-B01: GET 端点公开访问（列表/详情），写操作需鉴权
 */
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const pool = require('../lib/gameplay-welfare-pool');

const router = express.Router();
pool.ensureSchema(getDB());

function handle(action){return(req,res)=>{try{return res.json({code:200,msg:'success',data:action(req)});}catch(error){if(!error.businessCode)console.error('[welfare_pool]',error.code||'STORAGE_ERROR');return res.json({code:error.businessCode||500,msg:error.businessCode?error.message:'Error en la operación de la poza de beneficios.',data:null});}};}

// ==================== 福利池详情 ====================
// R15-P0-03: 详情需要鉴权以获取会员资格/参与记录（原站契约 detail 带会员上下文）
router.get('/detail', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pool.getDetail(getDB(), req.query.id, req.user?.id ?? null)));

// ==================== 福利池列表 ====================
router.get('/list', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pool.getList(getDB(), req.query.page, req.query.limit)));

// ==================== 参与福利池 ====================
router.post('/join', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pool.join(getDB(), req.user.id, req.body.pool_id ?? req.body.id, req.body.num ?? 1)));
router.get('/join', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>pool.join(getDB(), req.user.id, req.query.pool_id ?? req.query.id, req.query.num ?? 1)));

module.exports=router;
