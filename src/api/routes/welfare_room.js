const express=require('express');
const {getDB}=require('../lib/db');
const auth=require('../middleware/auth');
const rooms=require('../lib/welfare-room');
const router=express.Router();
rooms.ensureSchema(getDB());
router.get('/rules',(req,res)=>res.json({code:200,data:{enabled:process.env.WELFARE_SETTLEMENT_POLICY==='local_uniform_per_gift_v1',settlement_policy:process.env.WELFARE_SETTLEMENT_POLICY==='local_uniform_per_gift_v1'?'local_uniform_per_gift_v1':null,original_allocation_verified:false}}));
function handle(action){return(req,res)=>{try{return res.json({code:200,msg:'success',data:action(req)});}catch(error){if(!error.businessCode)console.error('[welfare-room]',error.code || 'STORAGE_ERROR');return res.json({code:error.businessCode || 500,msg:error.businessCode?error.message:'Error en la operación de la sala de beneficios.',data:null});}};}
router.get('/list',handle(req=>{
 const page=Math.max(1,parseInt(req.query.page)||1),limit=Math.min(100,Math.max(1,parseInt(req.query.limit)||10));
 const status=req.query.selectType;
 if(status!==undefined && status!=='all' && !['1','2'].includes(status))throw Object.assign(new Error('Estado de sala no válido.'),{businessCode:400});
 const where=status && status!=='all'?' WHERE status=?':'';
 const args=where?[Number(status)]:[];
 return getDB().prepare(`SELECT id,name,type,status,created_by,created_at,description,draw_at,settled_at,CASE WHEN password IS NOT NULL AND password!='' THEN 1 ELSE 0 END AS have_password,
 (SELECT COUNT(*) FROM welfare_room_participant p WHERE p.room_id=welfare_room.id) AS player_count FROM welfare_room${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args,limit,(page-1)*limit);
}));
const detail=handle(req=>{const id=Number(req.params.id ?? req.query.room_id);if(!Number.isSafeInteger(id) || id<1)throw Object.assign(new Error('ID de sala no válido.'),{businessCode:400});return rooms.detail(getDB(),id);});
router.get('/detail/:id',detail);router.get('/detail',detail);
router.get('/eligible_gifts',auth,handle(req=>{
 const page=Math.max(1,parseInt(req.query.page)||1),limit=Math.min(100,Math.max(1,parseInt(req.query.limit)||20));
 const keyword=typeof req.query.keyword==='string'?req.query.keyword.slice(0,100):'';
 const where="member_id=? AND status=0 AND in_safe_box=0 AND goods_name LIKE ? ESCAPE '\\'";
 const args=[req.user.id,'%'+keyword.replace(/[\\%_]/g,'\\$&')+'%'];
 const db=getDB(),total=db.prepare('SELECT COUNT(*) n FROM prize_record WHERE '+where).get(...args).n;
 return {list:db.prepare('SELECT id,goods_name,goods_image,goods_level,prize_value FROM prize_record WHERE '+where+' ORDER BY id DESC LIMIT ? OFFSET ?').all(...args,limit,(page-1)*limit),total,page,limit};
}));
router.post('/create',auth,handle(req=>rooms.create(getDB(),req.user.id,req.body)));
const join=handle(req=>rooms.join(getDB(),req.user.id,{...req.body,room_id:req.params.id ?? req.body.room_id}));
router.post('/join/:id',auth,join);router.post('/join',auth,join);
module.exports=router;
