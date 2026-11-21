from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1];p=r/'src/api/routes/order-ext.js';out=r/'docs/evidence/r13-20261109-131855/source-before-order-state';dest=out/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
s=p.read_text('utf8')
s=s.replace("const shop = require('../lib/shop');", "const shop = require('../lib/shop');\nconst boxContract=require('../lib/box-order-contract');")
a=s.index("router.get('/list'");b=s.index("router.get('/detail/:order_no'",a)
part=s[a:b].replace("data: list", "data: type==='withdrawal'?list:boxContract.projectMany(db,list)");s=s[:a]+part+s[b:]
s=s.replace("data: { ...order, prizes }", "data: { ...boxContract.projectMany(db,[order])[0], prizes }")
a=s.index("router.post('/cancel/:order_no'");b=s.index("// ==================== 兑换中心",a)
s=s[:a]+'''// Paid blind-box orders are draw intents. Physical receipt belongs to individual prizes.
router.post('/cancel/:order_no',(req,res)=>{
 const order=getDB().prepare('SELECT id FROM blind_box_order WHERE order_no=? AND member_id=?').get(req.params.order_no,req.user.id);
 return res.json({code:order?400:404,msg:order?'已付款盲盒订单不能通过此入口取消':'订单不存在',data:null});
});
router.post('/confirm_receipt',(req,res)=>{
 const order=getDB().prepare('SELECT id FROM blind_box_order WHERE order_no=? AND member_id=?').get(req.body.order_no,req.user.id);
 return res.json({code:order?400:404,msg:order?'实物奖品须按奖品发货状态确认收货':'订单不存在',data:null});
});

''' +s[b:]
s=s.replace("data: orders", "data: boxContract.projectMany(db,orders)")
p.write_text(s,encoding='utf8')
