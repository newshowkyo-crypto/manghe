const fs=require('fs'),path=require('path'),crypto=require('crypto');
const conf=require('./evidence/local-runtime.json'),root=path.resolve(__dirname,'../..'),api=path.join(root,'src/api');
Object.assign(process.env,{MX_DB_PATH:conf.dbPath,DB_PATH:conf.dbPath,JWT_SECRET:conf.secret,NODE_ENV:'test',V6_ISOLATED_TEST:'1'});
const req=p=>require(path.join(api,p)),db=req('lib/db').getDB(),fair=req('services/fair'),open=req('services/fair/open-service');
const findings=[];const record=(id,data)=>{findings.push({id,...data});console.log(id,JSON.stringify(data))};
async function call(p,body,role='member',headers={}){const res=await fetch('http://127.0.0.1:3101'+p,{method:body===undefined?'GET':'POST',headers:{...(role?{Authorization:'Bearer '+conf.tokens[role]}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});let json;try{json=await res.json()}catch{json={}}return {status:res.status,...json}}
function fixtureBox(id,{run=false,guarantee=false,two=false}={}){
 db.prepare('INSERT INTO blind_box(id,name,price,status,stock,extra_config,run_total,run_left) VALUES(?,?,100,1,0,?,?,?)').run(id,'Caja de auditoría '+id,JSON.stringify({mx:{price_cents:10000,guarantee:{enabled:guarantee,max_draws:2}}}),run?10:null,run?10:null);
 const add=(name,odds,value)=>Number(db.prepare('INSERT INTO blind_box_goods(box_id,goods_name,status,stock,rate,prize_value,mx_meta) VALUES(?,?,1,0,?,?,?)').run(id,name,odds/100,value/100,JSON.stringify({odds_bps:odds,value_cents:value,fulfill_type:'stock',cashout_rate_bps:8000,deliverable_countries:['MX']})).lastInsertRowid);
 return two?[add('Normal',9999,10000),add('Premio alto',1,100000)]:[add('Premio físico sin stock',10000,10000)];
}
async function main(){
 const initial=await call('/api/fair/open',{box_id:8001,client_seed:'audit-first',count:1});
 const openId=initial.data?.results?.[0]?.open_id;if(!openId)throw new Error(JSON.stringify(initial));
 const v=await call('/api/fair/verify?open_id='+openId,undefined,null);
 record('SEC-01',{anonymousStatus:v.status,seedRetired:v.data?.roll?.seed_retired,serverSeedReturned:!!v.data?.roll?.server_seed,seedCharacters:v.data?.roll?.server_seed?.length});
 const seed=db.prepare("SELECT * FROM fair_seed WHERE status='active' ORDER BY id DESC").get();
 const nextNonce=db.prepare('SELECT count(*) n FROM fair_open_record WHERE server_seed_id=?').get(seed.id).n+1;
 const predicted=fair.computeTicket({serverSeed:v.data.roll.server_seed,clientSeed:'audit-predict',nonce:nextNonce});
 const pred=await call('/api/fair/open',{box_id:8001,client_seed:'audit-predict',count:1});
 record('SEC-01-PREDICT',{predictedTicket:predicted,actualTicket:pred.data?.results?.[0]?.ticket,predictionMatched:predicted===pred.data?.results?.[0]?.ticket});
 const bBefore=db.prepare('SELECT balance_mx FROM member WHERE id=9001').get().balance_mx;
 const duplicatePayload={box_id:8001,client_seed:'identical-request-audit',count:1};const du1=await call('/api/fair/open',duplicatePayload),du2=await call('/api/fair/open',duplicatePayload);
 record('FUND-01',{codes:[du1.code,du2.code],differentOpenIds:du1.data?.results[0].open_id!==du2.data?.results[0].open_id,charged:bBefore-db.prepare('SELECT balance_mx FROM member WHERE id=9001').get().balance_mx});
 fixtureBox(8998,{run:true});const runBefore=db.prepare('SELECT run_left FROM blind_box WHERE id=8998').get().run_left;
 const bad=await call('/api/fair/open',{box_id:8998,client_seed:'',count:1});
 record('FUND-02',{code:bad.code,runBefore,runAfterFailedRequest:db.prepare('SELECT run_left FROM blind_box WHERE id=8998').get().run_left});
 const batch=await call('/api/fair/open',{box_id:8998,client_seed:'audit-batch',count:10});
 const physicalId=db.prepare('SELECT id FROM prize_record WHERE order_no=?').get(batch.data.results[0].open_id).id;
 record('FUND-03',{code:batch.code,awarded:batch.data.results.length,remainingRun:db.prepare('SELECT run_left FROM blind_box WHERE id=8998').get().run_left});
 record('INV-01',{stockBefore:0,stockAfter:db.prepare('SELECT stock FROM blind_box_goods WHERE box_id=8998').get().stock,prizesAwarded:batch.data.results.length});
 const addr=Number(db.prepare("INSERT INTO member_address(member_id,consignee,mobile,province,city,district,detail,postcode,is_default) VALUES(9001,'Auditor','5512345678','Ciudad de México','Cuauhtémoc','Centro','Calle de prueba 123','06000',1)").run().lastInsertRowid);
 const shipBal=db.prepare('SELECT balance_mx FROM member WHERE id=9001').get().balance_mx;
 const s1=await call('/api/prize/shipping_request',{user_goods_id:physicalId,address_id:addr});const s2=await call('/api/prize/shipping_request',{user_goods_id:physicalId,address_id:addr});
 record('SHIP-01',{codes:[s1.code,s2.code],shippingRecords:db.prepare('SELECT count(*) n FROM mx_shipping WHERE prize_record_id=?').get(physicalId).n,prizeStatus:db.prepare('SELECT status FROM prize_record WHERE id=?').get(physicalId).status,quotedFee:s1.data?.fee_mx,balanceDebited:shipBal-db.prepare('SELECT balance_mx FROM member WHERE id=9001').get().balance_mx});
 const rec=await call('/api/recycle',{items:[{user_goods_id:physicalId,num:1}]});record('SHIP-02',{recycleAfterShippingCode:rec.code,prizeCashAdded:rec.data?.prize_cash_added});
 fixtureBox(8999,{guarantee:true,two:true});await call('/api/fair/open',{box_id:8999,client_seed:'audit-g1',count:1});const g=await call('/api/fair/open',{box_id:8999,client_seed:'audit-g2',count:1});const gv=await call('/api/fair/verify?open_id='+g.data.results[0].open_id,undefined,null);
 record('FAIR-01',{guaranteed:g.data.results[0].guaranteed,verificationMatch:gv.data.match,ticket:gv.data.roll.ticket_recorded,recordedGoods:g.data.results[0].goods_id,recomputedGoods:gv.data.hit?.goods_id});
 const original=db.prepare('SELECT id,mx_meta FROM blind_box_goods WHERE box_id=8001').all(),won=initial.data.results[0].goods_id,target=original.find(r=>r.id!==won).id;
 db.transaction(()=>{for(const r of original){const mx=JSON.parse(r.mx_meta);mx.odds_bps=r.id===target?10000:0;db.prepare('UPDATE blind_box_goods SET mx_meta=? WHERE id=?').run(JSON.stringify(mx),r.id)}})();
 const changed=await call('/api/fair/verify?open_id='+openId,undefined,null);
 db.transaction(()=>{for(const r of original)db.prepare('UPDATE blind_box_goods SET mx_meta=? WHERE id=?').run(r.mx_meta,r.id)})();
 record('FAIR-02',{historicalVerificationAfterConfigChange:changed.data?.match,usesCurrentConfiguration:true});
 const reg=await call('/api/login/account_register',{account:'audit-'+crypto.randomBytes(5).toString('hex'),password:'AuditOnly!234'},null);record('AUTH-01',{registerWithoutAdultDeclaration:reg.code});
 const sms=await call('/api/auth/register',{mobile:'audit-sms',password:'AuditOnly!234',sms_code:'123456',adult_confirmed:true},null);record('AUTH-02',{registerWithSmsStatus:sms.status,code:sms.code,msg:sms.msg});
 const age=await call('/api/compliance/age_confirm',{});record('AUTH-03',{ageConfirmationStatus:age.status,code:age.code});
 const a1=await call('/api/address/create',{name:'Uno',phone:'bad',detail:'Test',province:'X',city:'Y',district:'Z',is_default:1});const a2=await call('/api/address/create',{name:'Dos',phone:'bad',detail:'Test',province:'X',city:'Y',district:'Z',is_default:1});
 record('ADDR-01',{invalidPhoneAndMissingPostcodeCodes:[a1.code,a2.code],numberOfDefaultAddresses:db.prepare('SELECT count(*) n FROM member_address WHERE member_id=9001 AND is_default=1').get().n});
 const mxChannel=await call('/admin/mxpsp/channels/update',{channels:[{channel:'spei',enabled:false,min_mx:99999999,max_mx:800000},{channel:'oxxo',enabled:false,min_mx:99999999,max_mx:1000000}]},'admin');
 const ch=await call('/api/pay/mx/channels');const quote=await call('/api/pay/mx/deposit_quote',{channel:'spei',amount_mx:10000});record('PAY-01',{configSaveCode:mxChannel.code,userChannelsStillPresent:ch.data?.channels?.map(c=>c.channel),disabledChannelOrderCode:quote.code});
 const stock=await call('/admin/digital_codes/stock',undefined,'admin'),double=await call('/admin/admin/digital_codes/stock',undefined,'admin');record('ADM-01',{correctPathCode:stock.code,frontendPathStatus:double.status,frontendPathCode:double.code});
 const originalConfig=db.prepare('SELECT extra_config FROM blind_box WHERE id=8001').get().extra_config;
 const edit=await call('/admin/blind_box/batchUpdate',{ids:[8001],data:{extra_config:JSON.stringify({mx:{price_cents:1}})}},'admin');
 record('ADM-02',{batchPricePatchCode:edit.code,savedPrice:JSON.parse(db.prepare('SELECT extra_config FROM blind_box WHERE id=8001').get().extra_config).mx.price_cents});
 // Restore the fixture box price immediately for browser reads.
 db.prepare('UPDATE blind_box SET extra_config=? WHERE id=8001').run(originalConfig);
 const readiness=req('scripts/commercial-readiness').buildItems(db).map(([name,ok,hint])=>({name,ok,hint}));fs.writeFileSync(path.join(__dirname,'evidence/readiness.json'),JSON.stringify(readiness,null,2));
 record('OPS-01',{ready:readiness.filter(x=>x.ok).length,total:readiness.length});
 db.prepare('UPDATE blind_box SET status=0 WHERE id IN(8998,8999)').run();
 fs.writeFileSync(path.join(__dirname,'evidence/probe-results.json'),JSON.stringify(findings,null,2));db.close();
}
main().catch(e=>{fs.writeFileSync(path.join(__dirname,'evidence/probe-results.json'),JSON.stringify(findings,null,2));console.error(e);process.exitCode=1});
