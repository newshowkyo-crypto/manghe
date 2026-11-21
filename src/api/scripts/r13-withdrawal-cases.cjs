module.exports=async function({db,primary,secondary,members,admins,password,request,check}){
 const crypto=require('node:crypto'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ids=members.map(m=>m.id).join(',');
 const banks=members.map(m=>Number(db.prepare("INSERT INTO member_bank(member_id,bank_name,account_name,account_no) VALUES(?,'R13 local bank','Synthetic receiver','LOCAL-NONPAYABLE-2468')").run(m.id).lastInsertRowid));
 const state=()=>({members:db.prepare(`SELECT id,balance,freeze_balance,commission_income FROM member WHERE id IN (${ids}) ORDER BY id`).all(),orders:db.prepare(`SELECT * FROM withdrawal WHERE member_id IN (${ids}) ORDER BY id`).all(),contracts:db.prepare(`SELECT c.* FROM withdrawal_contract c JOIN withdrawal w ON w.id=c.withdrawal_id WHERE w.member_id IN (${ids}) ORDER BY c.withdrawal_id`).all(),logs:db.prepare(`SELECT * FROM money_log WHERE member_id IN (${ids}) AND type='withdrawal' ORDER BY id`).all(),idem:db.prepare(`SELECT * FROM idempotency_log WHERE member_id IN (${ids}) AND action='withdrawal' ORDER BY id`).all()});
 const payload=(i=0)=>({amount:100,bank_id:banks[i],money_type:'balance',request_id:crypto.randomUUID()});
 const post=(server,p,user=members[0],alias=false)=>request(server.base,alias?'/api/order/withdraw':'/api/member/withdrawal',p,user.token);
 let retained;
 for(const index of [0,1,6]){
  const m=members[index],p=payload(index),before=state(),response=await post(primary,p,m),after=state(),minor={CNY:10000,JPY:100,KWD:100000}[m.currency];
  const balanceBefore=before.members.find(a=>a.id===m.id),balanceAfter=after.members.find(a=>a.id===m.id);
  check('withdrawal correct available/reserved currency '+m.currency,response.code===200 && balanceBefore.balance-balanceAfter.balance===minor && balanceAfter.freeze_balance-balanceBefore.freeze_balance===minor && balanceAfter.balance+balanceAfter.freeze_balance===balanceBefore.balance+balanceBefore.freeze_balance && after.orders.length===before.orders.length+1 && after.contracts.at(-1).currency===m.currency && response.data.amount_minor===minor,{code:response.code,minor,availableDelta:balanceBefore.balance-balanceAfter.balance,freezeDelta:balanceAfter.freeze_balance-balanceBefore.freeze_balance});
  const replay=await post(secondary,p,m,true),changed=await post(secondary,{...p,amount:50},m,true);
  check('withdrawal cross-alias replay and body conflict '+m.currency,replay.code===200 && same(replay.data,response.data) && changed.code===409 && same(after,state()),{codes:[replay.code,changed.code]});
  if(index===0)retained={payload:p,result:response.data};
 }
 const raceBody=payload(),before=state(),race=await Promise.all([post(primary,raceBody),post(secondary,raceBody,members[0],true)]),after=state();
 check('withdrawal two-process cross-alias effective same-ID concurrency',race.every(r=>r.code===200) && same(race[0].data,race[1].data) && after.orders.length===before.orders.length+1 && after.logs.length===before.logs.length+1 && after.idem.length===before.idem.length+1,{codes:race.map(r=>r.code),newOrders:after.orders.length-before.orders.length});
 // Explicit funding of a separate synthetic OMR actor for a real insufficient-funds race.
 db.prepare('UPDATE member SET balance=150000,freeze_balance=0 WHERE id=?').run(members[7].id);
 const lastBefore=state(),last=await Promise.all([post(primary,payload(7),members[7]),post(secondary,payload(7),members[7],true)]),lastAfter=state(),lastMember=lastAfter.members.find(m=>m.id===members[7].id);
 check('withdrawal distinct requests genuinely contend for last available funds',last.filter(r=>r.code===200).length===1 && last.filter(r=>r.code===400).length===1 && lastAfter.orders.length===lastBefore.orders.length+1 && lastMember.balance===50000 && lastMember.freeze_balance===100000,{codes:last.map(r=>r.code),available:lastMember.balance,reserved:lastMember.freeze_balance});
 for(const [label,p,user] of [['foreign bank',{...payload(),bank_id:banks[1]},members[0]],['missing request',{amount:100,bank_id:banks[0]},members[0]],['string amount',{...payload(),amount:'100'},members[0]],['JPY fractions',{...payload(1),amount:1.1},members[1]],['commission cannot debit wallet',{...payload(),money_type:'commission'},members[0]]]){
  const before=state(),r=await post(primary,p,user,true);check('withdrawal rejects '+label,[400,404].includes(r.code) && same(before,state()),{code:r.code});
 }
 for(const table of ['withdrawal','money_log','withdrawal_contract','idempotency_log']){
  const p=payload(),before=state();
  const condition=table==='withdrawal_contract'?'NEW.contract_version=2':`NEW.member_id=${members[0].id}`;
  db.exec(`CREATE TRIGGER r13_withdraw_fault BEFORE INSERT ON ${table} WHEN ${condition} BEGIN SELECT RAISE(ABORT,'withdrawal storage fault'); END`);
  try{const failed=await post(primary,p),retry=await post(secondary,p,members[0],true);check('withdrawal complete rollback '+table,failed.code===500 && retry.code===500 && same(before,state()),{codes:[failed.code,retry.code]});}finally{db.exec('DROP TRIGGER r13_withdraw_fault');}
  const recovered=await post(primary,p),after=state(),replay=await post(secondary,p,members[0],true);
  check('withdrawal recovery and exact replay '+table,recovered.code===200 && after.orders.length===before.orders.length+1 && same(recovered.data,replay.data) && same(after,state()),{code:recovered.code});
 }
 const projection=await request(primary.base,'/api/member/withdrawal_banks',null,members[0].token);
 check('withdrawal bank list returns only owned masked projection',projection.code===200 && projection.data.length===1 && projection.data[0].id===banks[0] && projection.data[0].account_tail==='2468' && !('account_no' in projection.data[0]),{ids:projection.data?.map(b=>b.id)});
 for(const admin of admins){const r=await request(primary.base,'/admin/login',{username:admin.username,password});admin.token=r.data?.token;if(!admin.token)throw Error('Withdrawal review synthetic admin login failed');}
 const candidate=await post(primary,payload());if(candidate.code!==200)throw Error('No valid pending withdrawal for review');
 const reviewBody={id:candidate.data.id,decision:'reject',note:'R13 local isolated review'},review=(server,body,admin=admins[0])=>request(server.base,'/admin/withdrawal/review',body,admin.token);
 const denialBefore=state();
 for(const admin of admins.slice(1)){
  const denied=await review(primary,reviewBody,admin);check('withdrawal review role denial '+admin.role,denied.code===403 && same(denialBefore,state()),{code:denied.code});
 }
 for(const action of ['create','update','delete']){
  const r=await request(primary.base,'/admin/withdrawal/'+action,{id:candidate.data.id,member_id:members[0].id,amount:1,status:1},admins[0].token);
  check('withdrawal generic CRUD cannot bypass settlement '+action,r.code===403 && same(denialBefore,state()),{code:r.code});
 }
 for(const table of ['money_log','admin_audit_log']){
  const before=state();
  const condition=table==='money_log'?"NEW.type='withdrawal_refund'":"NEW.action='withdrawal_review'";
  db.exec(`CREATE TRIGGER r13_review_fault BEFORE INSERT ON ${table} WHEN ${condition} BEGIN SELECT RAISE(ABORT,'withdrawal review storage fault'); END`);
  try{const broken=await review(primary,reviewBody);check('withdrawal review rollback '+table,broken.code===500 && same(before,state()),{code:broken.code});}finally{db.exec('DROP TRIGGER r13_review_fault');}
 }
 const beforeReview=state(),reviews=await Promise.all([review(primary,reviewBody),review(secondary,reviewBody)]),afterReview=state();
 const originalMember=beforeReview.members.find(m=>m.id===members[0].id),returnedMember=afterReview.members.find(m=>m.id===members[0].id);
 const refundCount=db.prepare("SELECT COUNT(*) n FROM money_log WHERE member_id=? AND type='withdrawal_refund' AND ref_no=?").get(members[0].id,'WD'+candidate.data.id).n;
 check('withdrawal rejection concurrent replay returns reserved money once',reviews.every(r=>r.code===200 && r.data.status===2) && returnedMember.balance-originalMember.balance===10000 && originalMember.freeze_balance-returnedMember.freeze_balance===10000 && refundCount===1 && db.prepare("SELECT COUNT(*) n FROM admin_audit_log WHERE action='withdrawal_review' AND resource_id=?").get(String(candidate.data.id)).n===1,{codes:reviews.map(r=>r.code),refundCount,availableDelta:returnedMember.balance-originalMember.balance});
 const wrongDecision=await review(primary,{...reviewBody,decision:'approve'});
 check('withdrawal completed review cannot switch decision',wrongDecision.code===409 && same(afterReview,state()),{code:wrongDecision.code});
 const approvalCandidate=await post(primary,payload()),approvalBefore=state(),approved=await review(primary,{id:approvalCandidate.data.id,decision:'approve',note:'Local approval only; no external payout'}),approvalAfter=state();
 check('withdrawal approval waits for external payout without claiming paid',approved.code===200 && approved.data.status===3 && approved.data.external_payment_required && same(approvalBefore.members,approvalAfter.members) && db.prepare('SELECT status FROM withdrawal WHERE id=?').get(approvalCandidate.data.id).status===3,{code:approved.code,status:approved.data?.status});
 const mobile='r13_default_currency_'+crypto.randomUUID();
 const defaultId=Number(db.prepare("INSERT INTO member(mobile,password,nickname,balance,freeze_balance,status,currency_code) VALUES(?,?,?,10000,0,1,NULL)").run(mobile,require('bcryptjs').hashSync(password,10),'R13 synthetic default CNY').lastInsertRowid);
 const defaultBank=Number(db.prepare("INSERT INTO member_bank(member_id,bank_name,account_no) VALUES(?,'R13 local bank','LOCAL-NONPAYABLE')").run(defaultId).lastInsertRowid);
 const defaultLogin=await request(primary.base,'/api/auth/login',{mobile,password});
 const defaultApply=await request(primary.base,'/api/member/withdrawal',{amount:1,bank_id:defaultBank,request_id:crypto.randomUUID()},defaultLogin.data?.token);
 const defaultReview=await review(primary,{id:defaultApply.data?.id,decision:'reject',note:'Default CNY fixture refund'}),defaultAccount=db.prepare('SELECT balance,freeze_balance FROM member WHERE id=?').get(defaultId);
 check('withdrawal default CNY currency refunds to same available bucket',defaultApply.code===200 && defaultApply.data.currency==='CNY' && defaultReview.code===200 && defaultAccount.balance===10000 && defaultAccount.freeze_balance===0,{member:defaultId,applyCode:defaultApply.code,reviewCode:defaultReview.code,account:defaultAccount});
 return async server=>{const before=state(),response=await post(server,retained.payload,members[0],true);check('withdrawal restart replay retains immutable currency contract',response.code===200 && same(response.data,retained.result) && same(before,state()),{code:response.code});};
};
