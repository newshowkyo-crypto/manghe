from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1];out=r/'docs/evidence/r13-20261109-131855/source-before-welfare'
for name in ['src/api/routes/welfare_room.js','src/api/routes/welfare.js','src/api/index.js']:
 p=r/name;dest=out/name;dest.parent.mkdir(parents=True,exist_ok=True)
 if not dest.exists():shutil.copy2(p,dest)
(r/'src/api/routes/welfare_room.js').write_text('''const express=require('express');
const {getDB}=require('../lib/db');
const auth=require('../middleware/auth');
const rooms=require('../lib/welfare-room');
const router=express.Router();
rooms.ensureSchema(getDB());
function handle(action){return(req,res)=>{try{return res.json({code:200,msg:'success',data:action(req)});}catch(error){if(!error.businessCode)console.error('[welfare-room]',error.code || 'STORAGE_ERROR');return res.json({code:error.businessCode || 500,msg:error.businessCode?error.message:'福利房操作失败',data:null});}};}
router.get('/list',handle(req=>{
 const page=Math.max(1,parseInt(req.query.page)||1),limit=Math.min(100,Math.max(1,parseInt(req.query.limit)||10));
 const status=req.query.selectType;
 if(status!==undefined && status!=='all' && !['1','2'].includes(status))throw Object.assign(new Error('房间状态不合法'),{businessCode:400});
 const where=status && status!=='all'?' WHERE status=?':'';
 const args=where?[Number(status)]:[];
 return getDB().prepare(`SELECT id,name,type,status,created_by,created_at,description,draw_at,settled_at,CASE WHEN password IS NOT NULL AND password!='' THEN 1 ELSE 0 END AS have_password,
 (SELECT COUNT(*) FROM welfare_room_participant p WHERE p.room_id=welfare_room.id) AS player_count FROM welfare_room${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args,limit,(page-1)*limit);
}));
const detail=handle(req=>{const id=Number(req.params.id ?? req.query.room_id);if(!Number.isSafeInteger(id) || id<1)throw Object.assign(new Error('房间ID不合法'),{businessCode:400});return rooms.detail(getDB(),id);});
router.get('/detail/:id',detail);router.get('/detail',detail);
router.post('/create',auth,handle(req=>rooms.create(getDB(),req.user.id,req.body)));
const join=handle(req=>rooms.join(getDB(),req.user.id,{...req.body,room_id:req.params.id ?? req.body.room_id}));
router.post('/join/:id',auth,join);router.post('/join',auth,join);
module.exports=router;
''',encoding='utf8')
(r/'src/api/routes/welfare.js').write_text("// The legacy frontend alias shares the same stateful implementation.\nmodule.exports=require('./welfare_room');\n",encoding='utf8')
