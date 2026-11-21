// R14 batch 2 service-layer cases: yfs xiang (box-number) selection, lock/unlock,
// queue join/cancel/status, and the changeBox contract (no order/exchange call).
// Invoked by the owned harness; never a standalone write script.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Database=require('better-sqlite3');
const {getWriteContext}=require('../lib/test-config');
const yfs=require('../lib/yfs-xiang');
const context=getWriteContext({api:false});
const file=context.dbPath;
const resultDir=path.join(context.evidenceDir,'batch2-yfs-'+Date.now());
fs.mkdirSync(resultDir,{recursive:true});
const checks=[];
function check(name,ok,actual){checks.push({name,pass:!!ok,actual});fs.writeFileSync(path.join(resultDir,'results.json'),JSON.stringify(checks,null,2));console.log(`${ok?'PASS':'FAIL'} ${name}`);}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
(async()=>{
 const db=new Database(file);db.pragma('foreign_keys=ON');db.pragma('busy_timeout=10000');
 yfs.ensureSchema(db);
 const password='r14batch2'+crypto.randomBytes(8).toString('hex');
 const hash=require('bcryptjs').hashSync(password,10);
 const members=[];
 for(const c of ['CNY','JPY']){
  const mobile='199'+String(crypto.randomInt(10000000,100000000));
  const id=Number(db.prepare('INSERT INTO member(mobile,password,nickname,balance,status,currency_code) VALUES(?,?,?,10000000,1,?)').run(mobile,hash,'R14 B2 '+c,c).lastInsertRowid);
  members.push({id,mobile,currency:c,password});
 }
 const actor=members[0],other=members[1];
 const boxId=Number(db.prepare("INSERT INTO blind_box(name,price,stock,status,box_type,type,xiang_count) VALUES('R14 yfs synthetic',199,100,1,'2',2,10)").run().lastInsertRowid);
 db.prepare("INSERT INTO blind_box_goods(box_id,goods_name,goods_level,rate,stock,status) VALUES(?,'R14 yfs prize','SR',100,10,1)").run(boxId);
 // xiang list
 const list=yfs.listXiang(db,boxId);
 check('yfs xiang list returns selectable box numbers',Array.isArray(list)&&list.length===10,{count:list.length});
 const first=list[0].xiang_number;
 // detail
 const detail=yfs.getDetail(db,boxId,first,first);
 check('yfs detail exposes xiang list and current selection',Array.isArray(detail.xiang_list)&&detail.xiang_numbers.includes(first)&&detail.xiang_status===0,{xiang_numbers:detail.xiang_numbers,xiang_status:detail.xiang_status});
 // lock idempotent for owner
 const lock1=yfs.lock(db,actor.id,boxId,first);
 const lock2=yfs.lock(db,actor.id,boxId,first);
 check('yfs lock is idempotent for owner',lock1.locked===true&&lock2.repeated===true,{lock1,lock2});
 // other member cannot lock
 let otherLockCode=0;
 try{yfs.lock(db,other.id,boxId,first);}catch(e){otherLockCode=e.businessCode||500;}
 check('yfs lock refuses other member',otherLockCode===409,{code:otherLockCode});
 // unlock non-owner
 let unlockOtherCode=0;
 try{yfs.unlock(db,other.id,boxId,first);}catch(e){unlockOtherCode=e.businessCode||500;}
 check('yfs unlock refuses non-owner',unlockOtherCode===403,{code:unlockOtherCode});
 // unlock owner
 const unlock1=yfs.unlock(db,actor.id,boxId,first);
 check('yfs unlock by owner',unlock1.unlocked===true,{unlock1});
 // queue
 const q1=yfs.joinQueue(db,actor.id,boxId,first);
 const q2=yfs.joinQueue(db,actor.id,boxId,first);
 check('yfs queue join idempotent',q1.queued===true&&q2.repeated===true,{q1,q2});
 let qOtherCode=0;
 try{yfs.joinQueue(db,other.id,boxId,first);}catch(e){qOtherCode=e.businessCode||500;}
 check('yfs queue refuses second member',qOtherCode===409,{code:qOtherCode});
 const qs=yfs.queueStatus(db,boxId,first);
 check('yfs queue status reflects member',qs.queue_member_id===actor.id,{qs});
 const qc=yfs.cancelQueue(db,actor.id,boxId,first);
 check('yfs queue cancel by member',qc.cancelled===true,{qc});
 // audit events
 const events=db.prepare('SELECT COUNT(*) n FROM blind_box_xiang_event WHERE blind_box_id=?').get(boxId).n;
 check('yfs xiang events audited',events>0,{events});
 // no asset writes: wallet/orders/prizes unchanged by xiang operations
 const snapshot=()=>({wallet:db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance,orders:db.prepare('SELECT COUNT(*) n FROM blind_box_order WHERE member_id=?').get(actor.id).n,prizes:db.prepare('SELECT COUNT(*) n FROM prize_record WHERE member_id=?').get(actor.id).n});
 const before=snapshot();
 yfs.lock(db,actor.id,boxId,first+1);yfs.joinQueue(db,actor.id,boxId,first+1);
 check('yfs xiang ops do not touch wallet/orders/prizes',same(before,snapshot()),{before,after:snapshot()});
 // Pair-match (ddp): wish selection, collision, accumulate guarantee.
 const pm=require('../lib/pair-match');
 pm.ensureSchema(db);
 const ddpBoxId=Number(db.prepare("INSERT INTO blind_box(name,price,stock,status,box_type,type) VALUES('R14 ddp synthetic',199,100,1,'3',3)").run().lastInsertRowid);
 const ddpGoodsId=Number(db.prepare("INSERT INTO blind_box_goods(box_id,goods_name,goods_level,rate,stock,status) VALUES(?,'R14 ddp prize','SSR',100,10,1)").run(ddpBoxId).lastInsertRowid);
 db.prepare('INSERT INTO ddp_probability(box_id,win_rate,status) VALUES(?,0,1)').run(ddpBoxId); // 0 win rate -> deterministic accumulate
 db.prepare('INSERT INTO ddp_guarantee_goods(goods_name,goods_image,sort) VALUES(?,?,1)').run('R14 ddp guarantee','/assets/placeholders/goods.svg');
 // choose wish
 const wish=pm.chooseWishGoods(db,actor.id,ddpBoxId,ddpGoodsId);
 check('ddp choose wish goods',wish.wish_goods_id===ddpGoodsId,{wish});
 // collision without wish is refused for a fresh member
 let noWishCode=0;
 try{pm.pairBoxCollision(db,other.id,ddpBoxId,undefined,1,2);}catch(e){noWishCode=e.businessCode||500;}
 check('ddp collision requires wish first',noWishCode===400,{code:noWishCode});
 // collisions accumulate (win_rate=0 so all lose) up to guarantee threshold
 let lastCollision=null;
 for(let i=0;i<pm.DEFAULT_GUARANTEE_THRESHOLD;i++){lastCollision=pm.pairBoxCollision(db,actor.id,ddpBoxId,ddpGoodsId,i+1,i+2);}
 const info=pm.accumulateInfo(db,actor.id,ddpBoxId);
 check('ddp accumulate reaches guarantee threshold',lastCollision.accumulate_count===pm.DEFAULT_GUARANTEE_THRESHOLD && info.guarantee_reached===true,{lastCollision,info});
 // open wish card after guarantee
 const card=pm.openWishCard(db,actor.id,ddpBoxId);
 check('ddp open wish card guarantees win',card.is_win===true && card.prize_id===ddpGoodsId && card.accumulate_count===0,{card});
 // accumulate reset after wish card
 const info2=pm.accumulateInfo(db,actor.id,ddpBoxId);
 check('ddp accumulate resets after wish card',info2.accumulate_count===0 && info2.guarantee_reached===false,{info2});
 // open wish card before guarantee is refused
 pm.chooseWishGoods(db,other.id,ddpBoxId,ddpGoodsId);
 let earlyCode=0;
 try{pm.openWishCard(db,other.id,ddpBoxId);}catch(e){earlyCode=e.businessCode||500;}
 check('ddp wish card refused before guarantee',earlyCode===400,{code:earlyCode});
 // collision with mismatched goods is refused
 pm.chooseWishGoods(db,actor.id,ddpBoxId,ddpGoodsId);
 let mismatchCode=0;
 try{pm.pairBoxCollision(db,actor.id,ddpBoxId,ddpGoodsId+999,1,2);}catch(e){mismatchCode=e.businessCode||500;}
 check('ddp collision rejects mismatched goods',mismatchCode===400,{code:mismatchCode});
 // pair-match ops do not touch wallet/orders/prizes
 const pmBefore=snapshot();
 pm.pairBoxCollision(db,actor.id,ddpBoxId,ddpGoodsId,1,2);
 check('ddp ops do not touch wallet/orders/prizes',same(pmBefore,snapshot()),{before:pmBefore,after:snapshot()});
 // changeBox contract: the cached original chunk makes no API call; assert no
 // order/exchange handler exists for box-number swap (the route is absent).
 const exchangeRouteExists=fs.existsSync(path.join(__dirname,'../../routes/order.js')) &&
  fs.readFileSync(path.join(__dirname,'../../routes/order.js'),'utf8').includes("router.post('/exchange'");
 check('yfs changeBox does not use order/exchange route',!exchangeRouteExists,{exchangeRouteExists});

 // ==================== Lord (lord) gameplay ====================
 const lordMod=require('../lib/gameplay-lord');
 lordMod.ensureSchema(db);
 const lordBoxId=Number(db.prepare("INSERT INTO blind_box(name,price,stock,status,box_type,type,total_box_count,lord_reward) VALUES('R14 lord synthetic',199,100,1,'5',5,3,50)").run().lastInsertRowid);
 // challengers count starts at 0
 const cc0=lordMod.getChallengersCount(db,lordBoxId);
 check('lord challengers count starts at zero',cc0.challengers_count===0&&cc0.held_count===0,{cc0});
 // acquire xiang numbers
 const acq1=lordMod.acquireXiang(db,actor.id,lordBoxId,1);
 const acq2=lordMod.acquireXiang(db,other.id,lordBoxId,2);
 check('lord acquire assigns box numbers',acq1.already_held===false&&acq2.already_held===false&&acq2.held_count===2,{acq1,acq2});
 // duplicate acquire is idempotent for same member
 const acqDup=lordMod.acquireXiang(db,actor.id,lordBoxId,1);
 check('lord acquire idempotent for owner',acqDup.already_held===true,{acqDup});
 // other member cannot acquire held xiang
 let dupCode=0;
 try{lordMod.acquireXiang(db,other.id,lordBoxId,1);}catch(e){dupCode=e.businessCode||500;}
 check('lord acquire refuses held xiang',dupCode===409,{code:dupCode});
 // third acquire completes the box and assigns lord
 const acq3=lordMod.acquireXiang(db,actor.id,lordBoxId,3);
 check('lord acquire completes and assigns lord',acq3.is_lord_assigned===true&&acq3.held_count===3,{acq3});
 // lord detail reflects assigned lord
 const lordDetail=lordMod.getLordDetail(db,lordBoxId);
 check('lord detail reflects assigned lord',lordDetail.status.current_lord!==null&&lordDetail.status.status==='completed',{lord:lordDetail.status.current_lord,status:lordDetail.status.status});
 // lord record list
 const lordList=lordMod.getRecordList(db,1,10);
 check('lord record list returns structured data',Array.isArray(lordList.list)&&lordList.total>=0,{total:lordList.total});
 // lord ops do not touch wallet/orders/prizes
 const lordBefore=snapshot();
 lordMod.acquireXiang(db,other.id,lordBoxId,2);
 check('lord ops do not touch wallet/orders/prizes',same(lordBefore,snapshot()),{before:lordBefore,after:snapshot()});

 // ==================== Ring (ring/pk) gameplay ====================
 const ringMod=require('../lib/gameplay-ring');
 ringMod.ensureSchema(db);
 const ringBoxId=Number(db.prepare("INSERT INTO blind_box(name,price,stock,status,box_type,type,a_type,pk_integer) VALUES('R14 ring synthetic',199,100,1,'3',3,1,100)").run().lastInsertRowid);
 db.prepare("INSERT INTO blind_box_goods(box_id,goods_name,goods_level,rate,stock,status) VALUES(?,'R14 ring prize','SR',100,10,1)").run(ringBoxId);
 // detail
 const ringDetail=ringMod.getDetail(db,ringBoxId,0);
 check('ring detail exposes battle state',ringDetail.battle&&ringDetail.battle.total_challenges===0,{battle:ringDetail.battle});
 // lt odds
 const ltOdds=ringMod.getLtOdds(db,ringBoxId,1);
 check('ring lt odds returns per-box probability',Array.isArray(ltOdds.odds)&&ltOdds.xiang_number===1,{xiang:ltOdds.xiang_number,odds:ltOdds.odds.length});
 // pkhouse list
 const pkList=ringMod.getPkHouseList(db);
 check('ring pkhouse list returns ring boxes',Array.isArray(pkList)&&pkList.some(b=>b.box_id===ringBoxId),{count:pkList.length});
 // challenge: actor wins with higher pk
 const ch1=ringMod.challenge(db,actor.id,ringBoxId,200);
 check('ring challenge win becomes lord',ch1.result==='win'&&ch1.current_lord_member_id===actor.id&&ch1.current_lord_pk===200,{ch1});
 // challenge: other loses with lower pk
 const ch2=ringMod.challenge(db,other.id,ringBoxId,50);
 check('ring challenge lose keeps lord',ch2.result==='lose'&&ch2.current_lord_member_id===actor.id,{ch2});
 // cannot challenge self
 let selfCode=0;
 try{ringMod.challenge(db,actor.id,ringBoxId,300);}catch(e){selfCode=e.businessCode||500;}
 check('ring challenge refuses self',selfCode===400,{code:selfCode});
 // ring ops do not touch wallet/orders/prizes
 const ringBefore=snapshot();
 ringMod.challenge(db,other.id,ringBoxId,80);
 check('ring ops do not touch wallet/orders/prizes',same(ringBefore,snapshot()),{before:ringBefore,after:snapshot()});

 // ==================== Tower (pata/tower) gameplay ====================
 const towerMod=require('../lib/gameplay-tower');
 towerMod.ensureSchema(db);
 const towerBoxId=Number(db.prepare("INSERT INTO blind_box(name,price,stock,status,box_type,type,tower_play_mode,total_box_count) VALUES('R14 tower synthetic',199,100,1,'6',6,1,10)").run().lastInsertRowid);
 // tower levels: level 1 with 100% up probability for deterministic test
 db.prepare("INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,drop_safety_enabled,drop_safety_count,consecutive_up_threshold,reward_type) VALUES(?,1,100,0,0,0,3,3,'goods')").run(towerBoxId);
 db.prepare("INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,drop_safety_enabled,drop_safety_count,consecutive_up_threshold,reward_type) VALUES(?,2,100,0,0,0,3,3,'goods')").run(towerBoxId);
 db.prepare("INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,drop_safety_enabled,drop_safety_count,consecutive_up_threshold,reward_type) VALUES(?,3,0,100,0,0,3,3,'goods')").run(towerBoxId);
 // config detail
 const tConfig=towerMod.getConfigDetail(db,actor.id,towerBoxId);
 check('tower config returns levels and progress',Array.isArray(tConfig.levels)&&tConfig.levels.length===3&&tConfig.progress===null,{levels:tConfig.levels.length});
 // level detail
 const tLevel=towerMod.getLevelDetail(db,1);
 check('tower level detail returns level config',tLevel.level_no===1&&tLevel.prob_up===100,{level:tLevel.level_no});
 // challenge up
 const t1=towerMod.challenge(db,actor.id,towerBoxId);
 check('tower challenge up advances level',t1.result==='up'&&t1.to_level===2&&t1.from_level===1,{t1});
 // challenge up again
 const t2=towerMod.challenge(db,actor.id,towerBoxId);
 check('tower challenge up advances to level 3',t2.result==='up'&&t2.to_level===3,{t2});
 // challenge same at level 3 (100% same)
 const t3=towerMod.challenge(db,actor.id,towerBoxId);
 check('tower challenge same stays level',t3.result==='same'&&t3.to_level===3,{t3});
 // progress reflects challenges
 const tProgress=towerMod.getProgress(db,actor.id,towerBoxId);
 check('tower progress tracks challenges',tProgress.challenge_count===3&&tProgress.best_level===3,{challenge_count:tProgress.challenge_count,best_level:tProgress.best_level});
 // rank
 const tRank=towerMod.getRank(db);
 check('tower rank includes member',Array.isArray(tRank)&&tRank.some(r=>r.member_id===actor.id),{count:tRank.length});
 // tower ops do not touch wallet/orders/prizes
 const towerBefore=snapshot();
 towerMod.challenge(db,other.id,towerBoxId);
 check('tower ops do not touch wallet/orders/prizes',same(towerBefore,snapshot()),{before:towerBefore,after:snapshot()});
 // drop safety: configure all levels with 100% down + safety
 db.prepare("UPDATE tower_level SET prob_up=0,prob_same=0,prob_down=100,drop_safety_enabled=1,drop_safety_count=2 WHERE blind_box_id=?").run(towerBoxId);
 // reset progress to level 1
 db.prepare("DELETE FROM tower_member_progress WHERE member_id=? AND box_id=?").run(other.id,towerBoxId);
 // first down at level 1: 1->1 (consecutive_down=1, no safety yet)
 const tDown1=towerMod.challenge(db,other.id,towerBoxId);
 // second down at level 1: safety triggers (1+1>=2, result=same, stays level 1)
 const tDown2=towerMod.challenge(db,other.id,towerBoxId);
 check('tower drop safety triggers after threshold',tDown1.result==='down'&&tDown2.result==='same'&&tDown2.drop_safety_triggered===1,{tDown1,tDown2});

 // ==================== Welfare Pool gameplay ====================
 const wpMod=require('../lib/gameplay-welfare-pool');
 wpMod.ensureSchema(db);
 // create pool with threshold 100
 const wpPoolId=Number(db.prepare("INSERT INTO welfare_pool(name,threshold,current_val,status,box_id,daily_consumption) VALUES('R14 wp synthetic',100,0,1,?,50)").run(boxId).lastInsertRowid);
 // list
 const wpList=wpMod.getList(db);
 check('welfare pool list returns pools',Array.isArray(wpList)&&wpList.some(p=>p.id===wpPoolId),{count:wpList.length});
 // detail without membership
 const wpDetail0=wpMod.getDetail(db,wpPoolId,null);
 check('welfare pool detail returns structured data',wpDetail0.id===wpPoolId&&wpDetail0.joined_count===0,{joined:wpDetail0.joined_count});
 // join without consumption is refused
 let wpNoQualCode=0;
 try{wpMod.join(db,actor.id,wpPoolId,1);}catch(e){wpNoQualCode=e.businessCode||500;}
 check('welfare pool join refuses without consumption',wpNoQualCode===403,{code:wpNoQualCode});
// add consumption to meet threshold (R15: type='draw'/'goods' AND amount < 0)
db.prepare("INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark) VALUES(?,'draw',-150,10000000,9999850,'R14 wp consumption')").run(actor.id);
// join succeeds
const wpJoin=wpMod.join(db,actor.id,wpPoolId,1);
 check('welfare pool join succeeds with qualification',wpJoin.joined_count===1&&wpJoin.remain_quota===99,{wpJoin});
 // duplicate join is refused
 let wpDupCode=0;
 try{wpMod.join(db,actor.id,wpPoolId,1);}catch(e){wpDupCode=e.businessCode||500;}
 check('welfare pool join refuses duplicate',wpDupCode===409,{code:wpDupCode});
 // detail with membership reflects participation
 const wpDetail1=wpMod.getDetail(db,wpPoolId,actor.id);
 check('welfare pool detail reflects participation',wpDetail1.participation_available===true&&wpDetail1.my_records.length===1,{available:wpDetail1.participation_available,records:wpDetail1.my_records.length});
 // welfare pool ops do not touch wallet/orders/prizes
 db.prepare("INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark) VALUES(?,'draw',-150,10000000,9999850,'R14 wp consumption 2')").run(other.id);
 const wpBefore=snapshot();
 wpMod.join(db,other.id,wpPoolId,1);
 check('welfare pool ops do not touch wallet/orders/prizes',same(wpBefore,snapshot()),{before:wpBefore,after:snapshot()});

 fs.writeFileSync(path.join(resultDir,'state.json'),JSON.stringify({boxId,first,members:members.map(m=>({id:m.id,currency:m.currency})),lordBoxId,ringBoxId,towerBoxId,wpPoolId},null,2));
 const passed=checks.filter(c=>c.pass).length;
 fs.writeFileSync(path.join(resultDir,'summary.json'),JSON.stringify({passed,failed:checks.length-passed,total:checks.length,run_id:context.runId,local_only:true},null,2));
 console.log(`\n结果: ${passed} 通过, ${checks.length-passed} 失败`);
 process.exit(checks.length-passed?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
