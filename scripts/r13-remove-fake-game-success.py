from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1];p=r/'src/api/routes/blind_box.js';out=r/'docs/evidence/r13-20261109-131855/source-before-game-truth';dest=out/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
s=p.read_text('utf8');a=s.index('// ==================== 额外端点')
s=s[:a]+'''// Original rule/state implementations are unfinished. Never report a no-op as success.
const unavailable=(req,res)=>res.json({code:501,msg:'该玩法的专用规则与状态流程尚未实现',data:null});
for(const endpoint of ['lock_box','unlock_box'])router.post('/'+endpoint,authMiddleware,unavailable);
for(const endpoint of ['open_wish_card','pair_box_collision','cancel_queue','join_queue','choose_wish_goods']){
 router.get('/'+endpoint,authMiddleware,unavailable);
 router.post('/'+endpoint,authMiddleware,unavailable);
}
router.get('/get_queue_status',authMiddleware,unavailable);
for(const endpoint of ['get_fukubukuro_box_xiang_list','get_lt_box_xiang_list','get_yfs_box_xiang_list','get_challengers_count'])router.get('/'+endpoint,unavailable);
module.exports=router;
''';p.write_text(s,encoding='utf8')
p=r/'src/api/routes/welfare_pool.js';dest=out/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
s=p.read_text('utf8');a=s.index('// ==================== 额外端点')
s=s[:a]+'''// Qualification, entitlement and reward allocation must be implemented before participation.
const join=(req,res)=>res.json({code:501,msg:'福利池资格、次数和奖励结算尚未实现',data:null});
router.post('/join',authMiddleware,join);
router.get('/join',authMiddleware,join);
module.exports=router;
'''
s=s.replace("data: pool }", "data: {...pool,participation_available:false} }")
p.write_text(s,encoding='utf8')
