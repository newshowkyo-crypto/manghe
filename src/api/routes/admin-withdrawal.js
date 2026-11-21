const router=require('express').Router();
const {getDB}=require('../lib/db');
const {adminAuth,requirePermission}=require('../middleware/admin-auth');
const withdrawal=require('../lib/withdrawal');
router.use(adminAuth);
const bind=(req,res,next)=>{req.params.table='withdrawal';next();};
router.get('/review_capability',(req,res)=>res.json({code:200,data:{can_review:!!((req.adminPermissions.allResources && req.adminPermissions.allActions) || req.adminPermissions.resources?.withdrawal?.has('review'))}}));
router.get('/records',bind,requirePermission('list'),(req,res)=>{
 const page=Math.max(1,parseInt(req.query.page)||1),limit=Math.min(100,Math.max(1,parseInt(req.query.limit)||20)),db=getDB();
 const count=db.prepare('SELECT COUNT(*) n FROM withdrawal').get().n;
 const data=db.prepare("SELECT w.*,c.currency,CASE WHEN c.contract_version=2 THEN 'minor' ELSE 'legacy_unverified' END AS amount_unit FROM withdrawal w LEFT JOIN withdrawal_contract c ON c.withdrawal_id=w.id ORDER BY w.id DESC LIMIT ? OFFSET ?").all(limit,(page-1)*limit);
 return res.json({code:0,data,count});
});
router.post('/review',bind,requirePermission('review'),(req,res)=>{
 try{return res.json({code:200,data:withdrawal.review(getDB(),req.admin,req.body)});}catch(error){if(!error.businessCode)console.error('[withdrawal-review]',error.code || 'STORAGE_ERROR');return res.json({code:error.businessCode || 500,msg:error.businessCode?error.message:'提现审核失败',data:null});}
});
module.exports=router;
