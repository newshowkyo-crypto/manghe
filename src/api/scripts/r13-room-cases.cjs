module.exports=async function({db,primary,secondary,members,request,check}){
 const crypto=require('node:crypto'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),owner=members[0],a=members[1],b=members[2];
 // ROOMS 测试需要普通盲盒（box_type=1），BOX92 是 ring 类型会被拒绝。
 // 创建合成普通盲盒，复制 BOX92 的概率版本但修改 blind_box.id 和 box_type。
 const {getActiveVersion}=require('../lib/probability');
 const sourceVersion=getActiveVersion(db,92);
 if(!sourceVersion)throw Error('BOX92 has no valid bound version for room fixture');
 function insert(table,row){const columns=Object.keys(row);return Number(db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c])).lastInsertRowid);}
 const sourceBox=db.prepare('SELECT * FROM blind_box WHERE id=92').get();delete sourceBox.id;
 const boxId=insert('blind_box',{...sourceBox,name:'R13 synthetic room normal',sales_count:0,box_type:'1.0',type:1});
 const candidates=db.prepare('SELECT * FROM blind_box_goods WHERE box_id=92 AND status=1 AND rate>0').all(),mapping=new Map();
 for(const old of candidates){const {id,...row}=old;mapping.set(id,insert('blind_box_goods',{...row,box_id:boxId,goods_name:'R13 room '+id,stock:1000}));}
 const snapshot={...sourceVersion.snapshot,blind_box:{...sourceVersion.snapshot.blind_box,id:boxId},candidate_pool:sourceVersion.snapshot.candidate_pool.map(p=>({...p,goods_ids:p.goods_ids.map(id=>mapping.get(id)).filter(Boolean)}))};
 const rawSnapshot=JSON.stringify(snapshot);
 const versionId=insert('probability_version',{odds_group_id:sourceVersion.odds_group_id,version_code:'r13-room-'+crypto.randomUUID(),snapshot_data:rawSnapshot,snapshot_hash:crypto.createHash('sha256').update(rawSnapshot).digest('hex'),is_active:1,box_id:boxId});
 const create=await request(primary.base,'/api/order/create',{box_id:boxId,buy_count:10,request_id:crypto.randomUUID()},owner.token);
 if(create.code!==200)throw Error('Cannot create paid room-gift fixture');
 const draw=await request(primary.base,'/api/order/draw',{order_no:create.data.order_no},owner.token);
 if(draw.code!==200 || draw.data.prizes.length!==10)throw Error('Cannot earn room-gift fixture');
 const ids=draw.data.prizes.map(p=>p.id),roomIds=[];
 const state=()=>({prizes:db.prepare(`SELECT * FROM prize_record WHERE id IN (${ids.join(',')}) ORDER BY id`).all(),rooms:db.prepare('SELECT * FROM welfare_room WHERE created_by=? ORDER BY id').all(owner.id),gifts:db.prepare('SELECT g.* FROM welfare_room_gift g JOIN welfare_room r ON r.id=g.room_id WHERE r.created_by=? ORDER BY g.room_id,g.prize_id').all(owner.id),players:db.prepare('SELECT p.* FROM welfare_room_participant p JOIN welfare_room r ON r.id=p.room_id WHERE r.created_by=? ORDER BY p.room_id,p.member_id').all(owner.id),logs:db.prepare(`SELECT * FROM prize_give_log WHERE prize_id IN (${ids.join(',')}) ORDER BY id`).all()});
 const body=prizes=>({room_name:'R13 synthetic timed welfare',room_password:'2468',draw_at:new Date(Date.now()+3600000).toISOString(),activity_intro:'Isolated earned-prize gift fixture',goods_list:prizes.map(id=>({id})),request_id:crypto.randomUUID()});
 const absentBefore=state(),previousPolicy=process.env.WELFARE_SETTLEMENT_POLICY;delete process.env.WELFARE_SETTLEMENT_POLICY;
 let deniedWithoutPolicy=false;try{require('../lib/welfare-room').create(db,owner.id,body([ids[9]]));}catch(error){deniedWithoutPolicy=error.businessCode===501;}finally{if(previousPolicy!==undefined)process.env.WELFARE_SETTLEMENT_POLICY=previousPolicy;}
 check('unknown original welfare allocation is not silently enabled',deniedWithoutPolicy && same(absentBefore,state()),{policy:'explicit local_uniform_per_gift_v1 for fixture only; original allocation not verified'});
 const post=(server,p,token=owner.token,path='/api/welfare_room/create')=>request(server.base,path,p,token);
 const p=body(ids.slice(0,2)),r=await post(primary,p);if(r.code!==200)throw Error('Room create failed '+r.code);roomIds.push(r.data.id);
 const reserved=state();
 check('welfare creates real earned-prize escrow atomically',reserved.gifts.length===2 && reserved.prizes.filter(p=>ids.slice(0,2).includes(p.id)).every(p=>p.status===5 && p.member_id===owner.id),{room:r.data.id,prizeIds:ids.slice(0,2)});
 const replay=await post(secondary,p),conflict=await post(primary,{...p,room_name:'changed'});
 check('welfare create exact replay and changed request refusal',replay.code===200 && same(r.data,replay.data) && conflict.code===409 && same(reserved,state()),{codes:[replay.code,conflict.code]});
 for(const [path,payload] of [['/api/order/prize_give',{prize_id:ids[0],to_uid:a.id}],['/api/order/prize_exchange',{prize_id:ids[0]}],['/api/order/apply_deliver',{prize_id:ids[0],address_id:db.prepare('SELECT id FROM member_address WHERE member_id=? LIMIT 1').get(owner.id).id}],['/api/prize_record/redraw_prize',{prize_id:ids[0]}]]){
  const before=state(),response=await request(primary.base,path,payload,owner.token);
  check('escrow rejects competing asset action '+path,response.code===400 && same(before,state()),{code:response.code});
 }
 const detail=await request(primary.base,'/api/welfare_room/detail?room_id='+r.data.id),list=await request(primary.base,'/api/welfare_room/list');
 check('welfare public projections contain actual gifts and no password',detail.code===200 && detail.data.prizes.length===2 && detail.data.have_password===true && !('password' in detail.data) && list.data.every(room=>!('password' in room)),{giftIds:detail.data.prizes.map(g=>g.id),havePassword:detail.data.have_password});
 const joinPath='/api/welfare_room/join',join={room_id:r.data.id,room_password:'2468'},joinBefore=state();
 const wrong=await post(primary,{...join,room_password:'wrong'},a.token,joinPath),own=await post(primary,join,owner.token,joinPath),anonymous=await post(primary,join,null,joinPath);
 check('welfare join wrong password owner and anonymous rejected',wrong.code===400 && own.code===400 && anonymous.http===401 && same(joinBefore,state()),{codes:[wrong.code,own.code,anonymous.code],http:anonymous.http});
 const joins=await Promise.all([post(primary,join,a.token,joinPath),post(secondary,join,a.token,joinPath)]);
 const second=await post(secondary,join,b.token,'/api/welfare/join');
 check('welfare concurrent join and alias persist unique participants',joins.every(r=>r.code===200) && same(joins[0].data,joins[1].data) && second.code===200 && db.prepare('SELECT COUNT(*) n FROM welfare_room_participant WHERE room_id=?').get(r.data.id).n===2,{codes:joins.map(r=>r.code),other:second.code});
 const beforeFault=state(),faultBody=body(ids.slice(2,4));
 db.exec(`CREATE TRIGGER r13_room_fault BEFORE INSERT ON welfare_room_gift WHEN NEW.owner_id=${owner.id} BEGIN SELECT RAISE(ABORT,'welfare gift storage failure'); END`);
 try{const failed=await post(primary,faultBody);check('welfare create storage failure leaves no room or reserved asset',failed.code===500 && same(beforeFault,state()),{code:failed.code});}finally{db.exec('DROP TRIGGER r13_room_fault');}
 const recovered=await post(secondary,faultBody);roomIds.push(recovered.data.id);
 check('welfare create recovers with same request',recovered.code===200,{code:recovered.code});
 const distinctA=body([ids[4]]),distinctB=body([ids[4]]),beforeRace=state();
 const races=await Promise.all([post(primary,distinctA),post(secondary,distinctB)]);
 check('welfare two valid room creates cannot reserve same prize twice',races.filter(r=>r.code===200).length===1 && races.filter(r=>r.code===400).length===1 && state().gifts.length===beforeRace.gifts.length+1,{codes:races.map(r=>r.code)});
 roomIds.push(races.find(r=>r.code===200).data.id);
 for(const [label,invalid,who] of [['foreign gift',body([ids[5]]),a],['duplicate gift',body([ids[5],ids[5]]),owner],['timezone missing',{...body([ids[5]]),draw_at:'2030-01-01 00:00:00'},owner],['past draw',{...body([ids[5]]),draw_at:'2020-01-01T00:00:00Z'},owner],['malformed title',{...body([ids[5]]),room_name:{}},owner]]){
  const before=state(),result=await post(primary,invalid,who.token);check('welfare rejects '+label,result.code===400 && same(before,state()),{code:result.code});
 }
 const joinFaultBefore=state();db.exec(`CREATE TRIGGER r13_room_fault BEFORE INSERT ON welfare_room_participant WHEN NEW.member_id=${members[3].id} BEGIN SELECT RAISE(ABORT,'welfare join storage failure'); END`);
 try{const failed=await post(primary,join,members[3].token,joinPath);check('welfare join failure creates no participation',failed.code===500 && same(joinFaultBefore,state()),{code:failed.code});}finally{db.exec('DROP TRIGGER r13_room_fault');}
 // Fixture clock input: move only these newly-created rooms to due, never historical rows.
 db.prepare('UPDATE welfare_room SET draw_at=? WHERE id=?').run(new Date(Date.now()-1000).toISOString(),r.data.id);
 const due=state();db.exec(`CREATE TRIGGER r13_room_fault BEFORE INSERT ON prize_give_log WHEN NEW.from_uid=${owner.id} BEGIN SELECT RAISE(ABORT,'welfare settlement storage failure'); END`);
 try{const failed=await request(primary.base,'/api/welfare_room/detail?room_id='+r.data.id);check('welfare settlement ledger fault rolls every prize and room state back',failed.code===500 && same(due,state()),{code:failed.code});}finally{db.exec('DROP TRIGGER r13_room_fault');}
 const settled=await Promise.all([request(primary.base,'/api/welfare_room/detail?room_id='+r.data.id),request(secondary.base,'/api/welfare_room/detail?room_id='+r.data.id)]),after=state();
 check('welfare two-process timed settlement transfers existing prizes exactly once',settled.every(r=>r.code===200 && r.data.status===2 && r.data.winners.length===2) && after.logs.length===due.logs.length+2 && after.prizes.length===due.prizes.length && after.prizes.filter(p=>ids.slice(0,2).includes(p.id)).every(p=>p.status===0 && [a.id,b.id].includes(p.member_id)),{codes:settled.map(r=>r.code),winners:settled[0].data?.winners.map(g=>({prize:g.id,member:g.winner_id}))});
 const late=await post(primary,join,members[3].token,joinPath);check('welfare late join cannot mutate completed draw',late.code===400 && same(after,state()),{code:late.code});
 const emptyRoom=recovered.data.id;db.prepare('UPDATE welfare_room SET draw_at=? WHERE id=?').run(new Date(Date.now()-1000).toISOString(),emptyRoom);
 const empty=await request(primary.base,'/api/welfare_room/detail?room_id='+emptyRoom);
 check('welfare no eligible participants returns all escrow prizes to owner',empty.code===200 && empty.data.status===2 && empty.data.winners.length===0 && ids.slice(2,4).every(id=>db.prepare('SELECT status,member_id FROM prize_record WHERE id=?').get(id).status===0 && db.prepare('SELECT member_id FROM prize_record WHERE id=?').get(id).member_id===owner.id),{code:empty.code,room:emptyRoom});
 const retained=state();
 return async server=>{const result=await request(server.base,'/api/welfare_room/detail?room_id='+r.data.id);check('welfare persisted settlement replay after process restart',result.code===200 && result.data.winners.length===2 && same(retained,state()),{code:result.code});};
};
