// Invoked by the owned two-process fixture harness, never a standalone write script.
module.exports=async function({db,primary,secondary,members,request,check}){
 const crypto=require('node:crypto'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const actor=members[0],jpy=members[1];
 db.prepare("UPDATE currency_rate SET rate=20 WHERE from_code='CNY' AND to_code='JPY'").run();
 const sourceVersion=require('../lib/probability').getActiveVersion(db,92);
 if(!sourceVersion)throw Error('Missing valid source to build synthetic open fixture');
 function insert(table,row){const columns=Object.keys(row);return Number(db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c])).lastInsertRowid);}
 const sourceBox=db.prepare('SELECT * FROM blind_box WHERE id=92').get();delete sourceBox.id;
 const boxId=insert('blind_box',{...sourceBox,name:'R13 synthetic atomic open',sales_count:0,box_type:'2.0',type:2,a_type:0});
 const candidates=db.prepare('SELECT * FROM blind_box_goods WHERE box_id=92 AND status=1 AND rate>0').all(),mapping=new Map();
 for(const old of candidates){const {id,...row}=old;mapping.set(id,insert('blind_box_goods',{...row,box_id:boxId,goods_name:'R13 synthetic '+id,stock:1000}));}
const snapshot={...sourceVersion.snapshot,blind_box:{...sourceVersion.snapshot.blind_box,id:boxId},candidate_pool:sourceVersion.snapshot.candidate_pool.map(p=>({...p,goods_ids:p.goods_ids.map(id=>mapping.get(id)).filter(Boolean)}))};
const rawSnapshot=JSON.stringify(snapshot);
const versionId=insert('probability_version',{odds_group_id:sourceVersion.odds_group_id,version_code:'r13-synthetic-'+crypto.randomUUID(),snapshot_data:rawSnapshot,snapshot_hash:crypto.createHash('sha256').update(rawSnapshot).digest('hex'),is_active:1,box_id:boxId});
// yfs 锁箱前置：合成 box 的 box_type='2.0' 被 derivePlayType 识别为 yfs，order/create 要求箱号被当前会员锁定。
// 锁箱必须通过 HTTP API 在 API 服务器的数据库连接上执行，而不是测试脚本的直接连接。
const lockActor=await request(primary.base,'/api/blind_box/lock_box',{blind_box_id:boxId,xiang_number:1},actor.token);
if(lockActor.code!==200)throw Error('Cannot lock yfs xiang for actor: code '+lockActor.code);
const lockJpy=await request(primary.base,'/api/blind_box/lock_box',{blind_box_id:boxId,xiang_number:2},jpy.token);
if(lockJpy.code!==200)throw Error('Cannot lock yfs xiang for jpy user: code '+lockJpy.code);
 const detail=await request(primary.base,'/api/box/detail/'+boxId),versions=await request(primary.base,'/api/box/probability_snapshot?blind_box_id='+boxId);
 check('box detail and snapshot use matching box-scoped version',detail.data?.probability?.version_id===versionId && versions.code===200 && versions.data.length===1 && versions.data[0].id===versionId,{boxId,expectedVersion:versionId,detailVersion:detail.data?.probability?.version_id,versions:versions.data?.map(v=>v.id)});
 for(const query of ['box_type=2','type=2','box_type=2&a_type=0']){
  const response=await request(primary.base,'/api/box/list?'+query+'&limit=100');
  const expected=db.prepare('SELECT id FROM blind_box WHERE status=1 AND '+(query.startsWith('box_type')?"box_type GLOB '[0-9]*' AND CAST(box_type AS REAL)=2" : 'type=2')+(query.includes('a_type')?' AND a_type=0':'')+' ORDER BY sort ASC,id DESC LIMIT 100').all().map(b=>b.id);
  check('gameplay list actual filter '+query,response.code===200 && same(response.data.list.map(b=>b.id),expected) && expected.includes(boxId),{actual:response.data?.list.map(b=>b.id),expected});
 }
 const states=()=>({
  members:db.prepare(`SELECT id,balance FROM member WHERE id IN (${members.map(m=>m.id).join(',')}) ORDER BY id`).all(),
  stock:db.prepare('SELECT id,stock FROM blind_box_goods WHERE box_id=? ORDER BY id').all(boxId),
  sales:db.prepare('SELECT sales_count FROM blind_box WHERE id=?').get(boxId),
  orders:db.prepare(`SELECT * FROM blind_box_order WHERE member_id IN (${members.map(m=>m.id).join(',')}) ORDER BY id`).all(),
  contracts:db.prepare(`SELECT * FROM blind_box_order_contract WHERE member_id IN (${members.map(m=>m.id).join(',')}) ORDER BY order_no`).all(),
  prizes:db.prepare(`SELECT * FROM prize_record WHERE member_id IN (${members.map(m=>m.id).join(',')}) ORDER BY id`).all(),
  logs:db.prepare(`SELECT * FROM money_log WHERE member_id IN (${members.map(m=>m.id).join(',')}) ORDER BY id`).all(),
  idem:db.prepare(`SELECT * FROM idempotency_log WHERE member_id IN (${members.map(m=>m.id).join(',')}) ORDER BY id`).all()
 });
 const payload=(count=2,xiangNumber=1)=>({box_id:boxId,count,request_id:crypto.randomUUID(),xiang_number:xiangNumber});
 const open=(server,p,user=actor)=>request(server.base,'/api/blind_box/open',p,user.token);
 const unit=db.prepare('SELECT price FROM blind_box WHERE id=?').get(boxId).price;
const paid=await request(primary.base,'/api/order/create',{box_id:boxId,buy_count:2,request_id:crypto.randomUUID(),xiang_number:1},actor.token);
if(paid.code!==200)throw Error('Cannot establish original order_no open contract');
// order/create 释放箱号锁定，重新锁定以供 open 内部 createOrder 使用。
const relock=await request(primary.base,'/api/blind_box/lock_box',{blind_box_id:boxId,xiang_number:1},actor.token);
if(relock.code!==200)throw Error('Cannot relock yfs xiang after order/create: code '+relock.code);
 const paidState=states(),cancel=await request(primary.base,'/api/order/cancel/'+paid.data.order_no,{},actor.token),receipt=await request(secondary.base,'/api/order/confirm_receipt',{order_no:paid.data.order_no},actor.token);
 check('paid draw intent cannot be silently cancelled or falsely marked received',cancel.code===400 && receipt.code===400 && same(paidState,states()),{codes:[cancel.code,receipt.code]});
 const paidBefore=states(),paidResults=await Promise.all([open(primary,{order_no:paid.data.order_no}),open(secondary,{order_no:paid.data.order_no})]),paidAfter=states();
 check('original order_no open adapter draws paid order without another debit',paidResults.every(r=>r.code===200) && same(paidResults[0].data,paidResults[1].data) && same(paidBefore.members,paidAfter.members) && paidBefore.orders.length===paidAfter.orders.length && paidBefore.logs.length===paidAfter.logs.length && paidAfter.prizes.length===paidBefore.prizes.length+2,{codes:paidResults.map(r=>r.code),order:paid.data.order_no});
 const foreign=await open(secondary,{order_no:paid.data.order_no},jpy),mixed=await open(primary,{order_no:paid.data.order_no,box_id:boxId});
 check('original order_no ownership and mixed contract refusal',foreign.code===404 && mixed.code===400 && same(paidAfter,states()),{codes:[foreign.code,mixed.code]});
 let retained;
for(const user of [actor,jpy]){
 const p=payload(2,user===jpy?2:1),before=states(),response=await open(primary,p,user),after=states();
 if(response.code!==200)console.error('[R13-OPEN-DEBUG] user='+user.currency+' request_id='+p.request_id+' xiang_number='+p.xiang_number+' code='+response.code+' msg='+response.msg);
  const expected=user.currency==='JPY'?Math.round(unit/100*20)*2:unit*2;
  const delta=before.members.find(m=>m.id===user.id).balance-after.members.find(m=>m.id===user.id).balance;
  const order=db.prepare('SELECT * FROM blind_box_order WHERE order_no=?').get(response.data?.order_no || '');
  const prizes=db.prepare('SELECT * FROM prize_record WHERE order_no=?').all(order?.order_no || '');
  const contract=db.prepare('SELECT * FROM blind_box_order_contract WHERE order_no=?').get(order?.order_no || '');
  check('atomic open correct settlement '+user.currency,response.code===200 && delta===expected && response.data.currency===user.currency && response.data.total_price_cents===expected && order?.status===2 && prizes.length===2 && after.logs.length===before.logs.length+1 && before.stock.reduce((s,g)=>s+g.stock,0)-after.stock.reduce((s,g)=>s+g.stock,0)===2,{code:response.code,currency:user.currency,expected,delta,order:order?.order_no,prizes:prizes.map(p=>p.id)});
  check('draw order immutable original source and currency snapshot '+user.currency,contract?.currency===user.currency && contract.total_minor===expected && contract.source_total_minor===unit*2 && JSON.parse(contract.rate_snapshot).rate===(user.currency==='JPY'?20:1),{contract});
  const replay=await open(secondary,p,user);
  check('atomic open exact immutable replay '+user.currency,replay.code===200 && same(response.data,replay.data) && same(after,states()),{code:replay.code});
  const conflict=await open(secondary,{...p,count:1},user);
  check('atomic open changed body conflict '+user.currency,conflict.code===409 && same(after,states()),{code:conflict.code});
  if(user===actor)retained={payload:p,response:response.data};
 }
 const contended=payload(3),beforeRace=states();
 const race=await Promise.all([open(primary,contended),open(secondary,contended)]),afterRace=states();
 check('atomic open two-process same request once',race.every(r=>r.code===200) && same(race[0].data,race[1].data) && afterRace.orders.length===beforeRace.orders.length+1 && afterRace.prizes.length===beforeRace.prizes.length+3 && afterRace.logs.length===beforeRace.logs.length+1 && beforeRace.members[0].balance-afterRace.members[0].balance===unit*3,{codes:race.map(r=>r.code),orderDelta:afterRace.orders.length-beforeRace.orders.length,prizeDelta:afterRace.prizes.length-beforeRace.prizes.length});
 // Each fault happens after purchase has made writes. All intermediate savepoints must roll back.
 for(const [label,sql] of [
  ['order currency snapshot',`CREATE TRIGGER r13_open_fault BEFORE INSERT ON blind_box_order_contract WHEN NEW.member_id=${actor.id} BEGIN SELECT RAISE(ABORT,'open currency snapshot failure'); END`],
  ['prize storage',`CREATE TRIGGER r13_open_fault BEFORE INSERT ON prize_record WHEN NEW.member_id=${actor.id} BEGIN SELECT RAISE(ABORT,'open prize failure'); END`],
  ['draw replay storage',`CREATE TRIGGER r13_open_fault BEFORE INSERT ON idempotency_log WHEN NEW.member_id=${actor.id} AND NEW.action='draw' BEGIN SELECT RAISE(ABORT,'open draw idempotency failure'); END`],
  ['final replay storage',`CREATE TRIGGER r13_open_fault BEFORE INSERT ON idempotency_log WHEN NEW.member_id=${actor.id} AND NEW.action='blind_box_open' BEGIN SELECT RAISE(ABORT,'open final idempotency failure'); END`]
 ]){
  const p=payload(),before=states();db.exec(sql);
  try {
   const first=await open(primary,p),second=await open(secondary,p);
   check('atomic open rollback '+label,first.code===500 && second.code===500 && same(before,states()),{codes:[first.code,second.code]});
  }finally{db.exec('DROP TRIGGER r13_open_fault');}
  const recovered=await open(primary,p),after=states(),replay=await open(secondary,p);
  check('atomic open recovery and replay '+label,recovered.code===200 && after.orders.length===before.orders.length+1 && after.prizes.length===before.prizes.length+2 && same(recovered.data,replay.data) && same(after,states()),{code:recovered.code});
 }
 for(const [label,p] of [ ['missing request',{box_id:boxId,count:1}],['string count',{...payload(),count:'2'}],['over limit',payload(51)],['foreign box',{...payload(),box_id:99999999}] ]){
  const before=states(),r=await open(primary,p);
  check('atomic open rejects '+label,[400,404].includes(r.code) && same(before,states()),{code:r.code});
 }
 for(const price of [-1,0,1.1,Number.MAX_SAFE_INTEGER]){
  db.prepare('UPDATE blind_box SET price=? WHERE id=?').run(price,boxId);
  const before=states(),r=await open(primary,payload(2));check('draw source price rejects unsafe configuration '+price,r.code===400 && same(before,states()),{code:r.code,price});
 }
 db.prepare('UPDATE blind_box SET price=? WHERE id=?').run(unit,boxId);
 db.prepare("UPDATE currency_rate SET rate=21 WHERE from_code='CNY' AND to_code='JPY'").run();
 const history=await request(primary.base,'/api/order/my_orders?limit=100',null,jpy.token),latestJpy=history.data?.list.find(o=>o.box_id===boxId);
 check('draw history uses persisted settlement after exchange rate changes',history.code===200 && latestJpy?.currency==='JPY' && latestJpy.amount_unit==='minor' && latestJpy.total_price===Math.round(unit/100*20)*2,{currency:latestJpy?.currency,total:latestJpy?.total_price});
 db.prepare("UPDATE currency_rate SET rate=20 WHERE from_code='CNY' AND to_code='JPY'").run();
 const unknownOrder='R13-LEGACY-UNKNOWN-'+crypto.randomUUID();
 db.prepare('INSERT INTO blind_box_order(order_no,member_id,box_id,buy_count,unit_price,total_price,status) VALUES(?,?,?,1,129,129,2)').run(unknownOrder,jpy.id,boxId);
 const legacy=await request(primary.base,'/api/order/detail/'+unknownOrder,null,jpy.token);
 check('ambiguous legacy draw order is not reinterpreted using current wallet currency',legacy.code===200 && legacy.data.currency===null && legacy.data.amount_unit==='legacy_unverified' && legacy.data.total_price===129,{currency:legacy.data?.currency,unit:legacy.data?.amount_unit,total:legacy.data?.total_price});
 // Valid subjects genuinely contend for the last item across different API processes.
 const stock=states().stock;db.prepare('UPDATE blind_box_goods SET stock=0 WHERE box_id=?').run(boxId);
 const version=require('../lib/probability').getActiveVersion(db,boxId);
 const levels=version.snapshot.odds.filter(o=>o[version.snapshot.rate_field || 'rate']>0);
 // A deterministic single-level published fixture avoids random empty-level failures.
 const candidate=version.snapshot.candidate_pool.find(p=>p.odds_id===levels[0].id).goods_ids[0];
 const raw=JSON.stringify({...version.snapshot,odds:[{...levels[0],rate:1}]}),hash=crypto.createHash('sha256').update(raw).digest('hex');
 const old=db.prepare('SELECT snapshot_data,snapshot_hash FROM probability_version WHERE id=?').get(version.id);
 db.prepare('UPDATE probability_version SET snapshot_data=?,snapshot_hash=? WHERE id=?').run(raw,hash,version.id);
 try {
  db.prepare('UPDATE blind_box_goods SET stock=1 WHERE id=?').run(candidate);
  const member3=members[2];
  const lock3=await request(primary.base,'/api/blind_box/lock_box',{blind_box_id:boxId,xiang_number:3},member3.token);
  if(lock3.code!==200)throw Error('Cannot lock yfs xiang for member3: code '+lock3.code);
  const before=states(),results=await Promise.all([open(primary,payload(1,1),actor),open(secondary,payload(1,3),member3)]),after=states();
  check('atomic open last stock two valid subjects conserves assets',results.filter(r=>r.code===200).length===1 && results.filter(r=>r.code===400).length===1 && after.orders.length===before.orders.length+1 && after.prizes.length===before.prizes.length+1 && after.logs.length===before.logs.length+1 && db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(candidate).stock===0,{codes:results.map(r=>r.code),orderDelta:after.orders.length-before.orders.length});
 }finally{
  db.prepare('UPDATE probability_version SET snapshot_data=?,snapshot_hash=? WHERE id=?').run(old.snapshot_data,old.snapshot_hash,version.id);
  for(const g of stock)db.prepare('UPDATE blind_box_goods SET stock=? WHERE id=?').run(g.stock,g.id);
 }
 return async restarted=>{
  const before=states(),r=await open(restarted,retained.payload);
  check('atomic open replay survives actual service restart',r.code===200 && same(r.data,retained.response) && same(before,states()),{code:r.code,order:r.data?.order_no});
 };
};
