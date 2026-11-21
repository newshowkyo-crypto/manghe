// Called only by r13-verify-shop's owned two-process isolated fixture harness.
module.exports=async function({db,primary,secondary,members,request,check}){
 const crypto=require('crypto'),{getActiveVersion}=require('../lib/probability');
 const user=members[0],token=user.token;
 // PRIZE 测试需要普通盲盒（box_type=1），BOX92 是 ring 类型会被拒绝。
 // 创建合成普通盲盒，复制 BOX92 的概率版本但修改 blind_box.id 和 box_type。
 const sourceVersion=getActiveVersion(db,92);
 if(!sourceVersion)throw Error('BOX92 has no valid bound version for prize fixture');
 function insert(table,row){const columns=Object.keys(row);return Number(db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c])).lastInsertRowid);}
 const sourceBox=db.prepare('SELECT * FROM blind_box WHERE id=92').get();delete sourceBox.id;
 const boxId=insert('blind_box',{...sourceBox,name:'R13 synthetic prize normal',sales_count:0,box_type:'1.0',type:1});
 const candidates=db.prepare('SELECT * FROM blind_box_goods WHERE box_id=92 AND status=1 AND rate>0').all(),mapping=new Map();
 for(const old of candidates){const {id,...row}=old;mapping.set(id,insert('blind_box_goods',{...row,box_id:boxId,goods_name:'R13 prize '+id,stock:100}));}
 const snapshot={...sourceVersion.snapshot,blind_box:{...sourceVersion.snapshot.blind_box,id:boxId},candidate_pool:sourceVersion.snapshot.candidate_pool.map(p=>({...p,goods_ids:p.goods_ids.map(id=>mapping.get(id)).filter(Boolean)}))};
 const rawSnapshot=JSON.stringify(snapshot);
 insert('probability_version',{odds_group_id:sourceVersion.odds_group_id,version_code:'r13-prize-'+crypto.randomUUID(),snapshot_data:rawSnapshot,snapshot_hash:crypto.createHash('sha256').update(rawSnapshot).digest('hex'),is_active:1,box_id:boxId});
 const version=getActiveVersion(db,boxId);
 if(!version)throw Error('Synthetic prize box has no valid bound version');
 const stocks=()=>db.prepare('SELECT id,stock FROM blind_box_goods WHERE box_id=? ORDER BY id').all(boxId);
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const beforeStocks=stocks();
 const created=await request(primary.base,'/api/order/create',{box_id:boxId,buy_count:10,request_id:crypto.randomUUID()},token);
 check('synthetic prize box ten-draw paid order',created.code===200,{code:created.code});
 if(created.code!==200)throw Error('Cannot establish valid prize fixture');
 const draws=await Promise.all([request(primary.base,'/api/order/draw',{order_no:created.data.order_no},token),request(secondary.base,'/api/order/draw',{order_no:created.data.order_no},token)]);
 const prizes=db.prepare('SELECT * FROM prize_record WHERE order_no=? ORDER BY id').all(created.data.order_no);
 const afterStocks=stocks();
 check('two-process draw replay exactly ten unique prizes',draws.every(r=>r.code===200) && equal(draws[0].data,draws[1].data) && prizes.length===10,{codes:draws.map(r=>r.code),prizeIds:prizes.map(p=>p.id)});
 check('finite inventory decremented by exact ten',beforeStocks.reduce((s,g)=>s+g.stock,0)-afterStocks.reduce((s,g)=>s+g.stock,0)===10,{before:beforeStocks,after:afterStocks});
 check('real prize version/odds/hash association',prizes.every(p=>p.version_id===version.id && p.snapshot_hash===version.snapshot_hash && version.snapshot.candidate_pool.some(pool=>pool.odds_id===p.odds_id && pool.goods_ids.includes(p.goods_id))),{version:version.id,hash:version.snapshot_hash});
 if(prizes.length<6)throw Error('Valid prizes unavailable');
 const p=prizes[0],inside=await request(primary.base,'/api/order/prize_safe_box',{prize_id:p.id,in_safe_box:1},token);
 const safe=await request(primary.base,'/api/order/get_prize_record?in_safe_box=1&limit=100',null,token);
 const normal=await request(primary.base,'/api/order/get_prize_record?in_safe_box=0&limit=100',null,token);
 const outside=await request(secondary.base,'/api/prize_record/move_out_safe_box',{prize_id:p.id},token);
 check('same earned prize safe-box round trip across aliases',inside.code===200 && safe.data.some(x=>x.id===p.id) && !normal.data.some(x=>x.id===p.id) && outside.code===200 && db.prepare('SELECT in_safe_box FROM prize_record WHERE id=?').get(p.id).in_safe_box===0,{prizeId:p.id,codes:[inside.code,outside.code]});
 const invalidSafe=await request(primary.base,'/api/order/prize_safe_box',{prize_id:p.id,in_safe_box:'0'},token);
 check('safe-box strict value rejects string zero',invalidSafe.code===400,{code:invalidSafe.code});
 const beforeLogs=db.prepare('SELECT COUNT(*) n FROM prize_give_log WHERE prize_id=?').get(p.id).n;
 const gives=await Promise.all([request(primary.base,'/api/order/prize_give',{prize_id:p.id,to_uid:members[1].id},token),request(secondary.base,'/api/prize_record/prize_give',{prize_id:p.id,to_uid:members[2].id},token)]);
 const owner=db.prepare('SELECT member_id FROM prize_record WHERE id=?').get(p.id).member_id;
 check('two-process cross-alias transfer has one owner and one log',gives.filter(r=>r.code===200).length===1 && gives.filter(r=>r.code===404).length===1 && [members[1].id,members[2].id].includes(owner) && db.prepare('SELECT COUNT(*) n FROM prize_give_log WHERE prize_id=?').get(p.id).n===beforeLogs+1,{prizeId:p.id,owner,codes:gives.map(r=>r.code)});
 const address=db.prepare('SELECT id FROM member_address WHERE member_id=? LIMIT 1').get(user.id).id;
 const shipping=await request(primary.base,'/api/order/apply_deliver',{prize_id:prizes[1].id,address_id:address},token);
 const received=await request(secondary.base,'/api/prize_record/confirm_receipt',{prize_id:prizes[1].id},token);
 const again=await request(primary.base,'/api/order/confirm_deliver',{prize_id:prizes[1].id},token);
 const exchanged=await request(primary.base,'/api/prize_record/advanced_exchange_coupon',{prize_id:prizes[1].id},token);
 check('local fulfillment state chain and received coupon rejection',shipping.code===200 && received.code===200 && again.code===400 && exchanged.code===400 && db.prepare('SELECT status FROM prize_record WHERE id=?').get(prizes[1].id).status===4,{codes:[shipping.code,received.code,again.code,exchanged.code]});
 const fp=prizes[2],original=db.prepare('SELECT * FROM prize_record WHERE id=?').get(fp.id);
 db.exec(`CREATE TRIGGER r13_give_fault BEFORE INSERT ON prize_give_log WHEN NEW.prize_id=${fp.id} BEGIN SELECT RAISE(ABORT,'R13 transfer log fault'); END`);
 const broken=await request(primary.base,'/api/order/prize_give',{prize_id:fp.id,to_uid:members[1].id},token);
 check('transfer ledger failure rolls owner back',broken.code===500 && equal(original,db.prepare('SELECT * FROM prize_record WHERE id=?').get(fp.id)),{code:broken.code});
 db.exec('DROP TRIGGER r13_give_fault');
 const rp=prizes[3],before=stocks(),auditBefore=db.prepare('SELECT COUNT(*) n FROM draw_audit WHERE user_id=?').get(user.id).n;
 const redraws=await Promise.all([request(primary.base,'/api/prize_record/redraw_prize',{prize_id:rp.id},token),request(secondary.base,'/api/prize_record/redraw_prize',{prize_id:rp.id},token)]);
 const redrawn=db.prepare('SELECT * FROM prize_record WHERE id=?').get(rp.id),after=stocks();
 const audit=db.prepare('SELECT * FROM draw_audit WHERE user_id=? ORDER BY id DESC LIMIT 1').get(user.id);
 check('two-process effective redraw only once',redraws.filter(r=>r.code===200).length===1 && redraws.filter(r=>r.code===400).length===1 && redrawn.redraw_count===1 && redrawn.goods_id!==rp.goods_id,{codes:redraws.map(r=>r.code),prizeId:rp.id});
 check('redraw finite old/new inventory conserves identity',after.every(g=>g.stock===before.find(b=>b.id===g.id).stock+(g.id===rp.goods_id?1:0)-(g.id===redrawn.goods_id?1:0)),{before,after});
 check('redraw audit/version/provenance complete',audit?.old_goods_id===rp.goods_id && audit?.new_goods_id===redrawn.goods_id && audit?.version_id===version.id && audit?.snapshot_hash===version.snapshot_hash && db.prepare('SELECT COUNT(*) n FROM draw_audit WHERE user_id=?').get(user.id).n===auditBefore+1,{audit});
 db.prepare('UPDATE blind_box_goods SET stock=0 WHERE box_id=?').run(boxId);
 const zero=stocks(),untouched=db.prepare('SELECT * FROM prize_record WHERE id=?').get(prizes[4].id);
 const noCandidate=await request(primary.base,'/api/prize_record/redraw_prize',{prize_id:prizes[4].id},token);
 check('redraw no candidates preserves prize and stock',noCandidate.code===400 && equal(zero,stocks()) && equal(untouched,db.prepare('SELECT * FROM prize_record WHERE id=?').get(prizes[4].id)),{code:noCandidate.code});
 for(const g of after)db.prepare('UPDATE blind_box_goods SET stock=? WHERE id=?').run(g.stock,g.id);
 const faultPrize=prizes[5],beforeFault=stocks(),beforePrize=db.prepare('SELECT * FROM prize_record WHERE id=?').get(faultPrize.id);
 db.exec(`CREATE TRIGGER r13_redraw_fault BEFORE INSERT ON draw_audit WHEN NEW.user_id=${user.id} BEGIN SELECT RAISE(ABORT,'R13 redraw audit fault'); END`);
 const failed=await request(primary.base,'/api/prize_record/redraw_prize',{prize_id:faultPrize.id},token);
 check('redraw audit failure rolls all inventory and prize changes back',failed.code===500 && equal(beforeFault,stocks()) && equal(beforePrize,db.prepare('SELECT * FROM prize_record WHERE id=?').get(faultPrize.id)),{code:failed.code});
 db.exec('DROP TRIGGER r13_redraw_fault');
 // Explicitly labelled fixture rows for >100 pagination, separate from earned-prize checks.
for(let i=0;i<105;i++)db.prepare(`INSERT INTO prize_record(order_no,member_id,box_id,goods_id,goods_name,goods_level,prize_value,status,in_safe_box)
 VALUES(?,?,?,?,?,?,?,0,0)`).run('R13-PAGINATION-FIXTURE-'+crypto.randomUUID(),user.id,boxId,prizes[0].goods_id,'R13 pagination fixture',prizes[0].goods_level,prizes[0].prize_value);
 const expected=db.prepare('SELECT id FROM prize_record WHERE member_id=? AND in_safe_box=0 ORDER BY id DESC').all(user.id).map(p=>p.id),ids=[];
 for(let page=1;page<=Math.ceil(expected.length/20);page++){
  const r=await request(primary.base,'/api/order/get_prize_record?page='+page+'&limit=20&in_safe_box=0',null,token);
  if(r.code!==200 || !Array.isArray(r.data))throw Error('Pagination request failed');ids.push(...r.data.map(p=>p.id));
 }
 check('warehouse actual >100 pagination no loss or duplicates',expected.length>100 && equal(ids,expected) && new Set(ids).size===ids.length,{expected:expected.length,actual:ids.length});
};
