// Loss-prevention assertions only. These are explicitly NOT completed gameplay rules.
module.exports=async({db,primary,members,request,check})=>{
 const member=members[0],snapshot=()=>({wallet:db.prepare('SELECT balance,freeze_balance,integral FROM member WHERE id=?').get(member.id),orders:db.prepare('SELECT COUNT(*) n FROM blind_box_order WHERE member_id=?').get(member.id).n,prizes:db.prepare('SELECT COUNT(*) n FROM prize_record WHERE member_id=?').get(member.id).n,logs:db.prepare('SELECT COUNT(*) n FROM money_log WHERE member_id=?').get(member.id).n,stock:db.prepare('SELECT id,stock FROM blind_box_goods WHERE box_id=92 ORDER BY id').all()});
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),before=snapshot();
 // yfs xiang lock/unlock/queue are implemented in src/api/lib/yfs-xiang.js; they no longer 501.
 // ddp pair-match wish/collision/guarantee are implemented in src/api/lib/pair-match.js; they no longer 501.
 // get_challengers_count is implemented in src/api/lib/gameplay-lord.js (mounted at /api/common); no longer 501.
 for(const endpoint of ['get_fukubukuro_box_xiang_list','get_lt_box_xiang_list']){
  const response=await request(primary.base,'/api/blind_box/'+endpoint+'?blind_box_id=92');check('unfinished gameplay read explicitly unavailable '+endpoint,response.code===501 && same(before,snapshot()),{code:response.code,scope:'Not functional acceptance'});
 }
 for(const mode of ['tower','welfare_pool'])for(const endpoint of ['create','open']){
  const response=await request(primary.base,endpoint==='create'?'/api/order/create':'/api/blind_box/open',{box_id:92,buy_count:1,count:1,request_id:require('crypto').randomUUID(),play_type:mode},member.token);
  check('special gameplay cannot silently purchase ordinary draw '+mode+' '+endpoint,response.code===501 && same(before,snapshot()),{code:response.code});
 }
 // welfare_pool join is implemented in src/api/lib/gameplay-welfare-pool.js; no longer 501.
};
