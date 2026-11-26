const fs=require('fs'),path=require('path'),crypto=require('crypto');const conf=require('./evidence/local-runtime.json');
const api=path.resolve(__dirname,'../../src/api'),r=p=>require(path.join(api,p));
Object.assign(process.env,{MX_DB_PATH:conf.dbPath,JWT_SECRET:conf.secret,NODE_ENV:'test'});const db=r('lib/db').getDB(),wallet=r('lib/wallet'),jwt=r('node_modules/jsonwebtoken'),ses=r('lib/session-state');
const results=[];const log=(id,v)=>{results.push({id,...v});console.log(id,JSON.stringify(v))};
function member(id,country='MX'){db.prepare('INSERT INTO member(id,mobile,password,status,country_code,currency_code) VALUES(?,?,?,1,?,?)').run(id,'audit'+id,'fixture-only',country,r('lib/currency').currencyForCountry(country));wallet.credit(db,id,1000000,'balance','admin_grant','deep-audit');const m=db.prepare('SELECT * FROM member WHERE id=?').get(id);return jwt.sign({id,role:'member',auth_state:ses.fingerprint('member',m,conf.secret)},conf.secret,{expiresIn:'2h'});}
async function call(p,body,token){const resp=await fetch('http://127.0.0.1:3101'+p,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {http:resp.status,...await resp.json()}}
async function main(){
 const tokens=Array.from({length:9},(_,i)=>member(9100+i));
 db.prepare("INSERT INTO blind_box(id,name,price,status,extra_config) VALUES(8997,'BR audit controlled box',100,1,?)").run(JSON.stringify({mx:{price_cents:10000}}));
 const bg=Number(db.prepare("INSERT INTO blind_box_goods(box_id,goods_name,status,rate,prize_value,mx_meta) VALUES(8997,'Constant value audit prize',1,100,100,?)").run(JSON.stringify({odds_bps:10000,value_cents:10000,cashout_rate_bps:8000,fulfill_type:'stock',deliverable_countries:['MX']})).lastInsertRowid);
 const br=r('services/fair/br-engine');const room=br.createRoom(db,9100,8997,8,'MX');for(let i=1;i<8;i++)br.joinRoom(db,9100+i,room.room_id);
 const unrelated=await call('/api/br/'+room.room_id+'/round',{},tokens[8]);while(br.state(db,room.room_id).status==='running')br.playRound(db,room.room_id);
 const st=br.state(db,room.room_id),cash=db.prepare("SELECT SUM(amount_cents) n FROM mx_wallet_ledger WHERE source='br_pool' AND biz_ref=?").get('br:'+room.room_id).n;
 log('GAME-01',{entrants:8,paidEntryTotal:80000,prizeCashPaid:cash,liabilityExceedsEntryBy:cash-80000,rounds:st.round,prizeRecordsCreated:db.prepare('SELECT count(*) n FROM prize_record WHERE box_id=8997').get().n});
 log('GAME-02',{nonParticipantRoundCode:unrelated.code,nonParticipantAdvancedRound:unrelated.data?.round});
 const pvp=r('services/fair/pvp');db.prepare("UPDATE blind_box_goods SET mx_meta=? WHERE id=?").run(JSON.stringify({odds_bps:10000,value_cents:1000000,cashout_rate_bps:8000,fulfill_type:'stock'}),bg);
 db.prepare('UPDATE blind_box SET price=10000,extra_config=? WHERE id=8997').run(JSON.stringify({mx:{price_cents:1000000}}));
 const pv=pvp.createRoom(db,9100,8997,'MX');pvp.joinRoom(db,9101,pv.room_id);const prizeTotal=db.prepare('SELECT SUM(value_basis) n FROM prize_record WHERE order_no LIKE ?').get('PVP-'+pv.room_id+'%').n;
 log('GAME-03',{selectedBoxPrice:1000000,entryFeeEach:pv.entry_fee_cents,totalPaid:pv.entry_fee_cents*2,prizeValueMinted:prizeTotal,potentialCashAt80Percent:Math.floor(prizeTotal*0.8)});
 const battle=r('services/fair/battle-service');const mx=member(9120,'MX'),co=member(9121,'CO');const bt=await call('/api/battle/create',{box_id:8001,rounds:1},mx);const cross=await call('/api/battle/join',{room_id:bt.data.room_id},co);log('GAME-04',{mxRoomFee:bt.data.entry_fee_cents,crossCurrencyJoinCode:cross.code});
 const defaults=await call('/api/member/privacy_center',undefined,conf.tokens.member);const pref=await call('/api/member/update_privacy_preferences',{email:false,analytics:false},conf.tokens.member);const after=await call('/api/member/privacy_center',undefined,conf.tokens.member);const deletion=await call('/api/member/request_account_delete',{},conf.tokens.member);
 log('PRIV-01',{saveCode:pref.code,readBefore:defaults.data,readAfter:after.data,deleteRequestCode:deletion.code,memberStillActive:db.prepare('SELECT status FROM member WHERE id=9001').get().status});
 // A scoped role has cashout permissions, but the special route never sets params.table.
 db.prepare("INSERT INTO auth_group(id,name,rules,status) VALUES(91,'Audit cashier','[\"cashout.list\",\"cashout.update\"]',1)").run();db.prepare("INSERT INTO admin(id,username,password,group_id,status) VALUES(91,'audit_cashier','fixture-only',91,1)").run();const aa=db.prepare('SELECT * FROM admin WHERE id=91').get();const at=jwt.sign({id:91,role:'editor',group_id:91,auth_state:ses.fingerprint('admin',aa,conf.secret)},conf.secret,{expiresIn:'2h'});const queue=await call('/admin/cashout/queue',undefined,at);log('ADM-03',{cashoutSpecificRoleCode:queue.code,http:queue.http,msg:queue.msg});
 const policies=[];for(const country of ['MX','CO','CL','PE','AR','US','GT']){const x=await fetch('http://127.0.0.1:3101/api/track/region-policy?country='+country);policies.push({country,...(await x.json()).data})}fs.writeFileSync(path.join(__dirname,'evidence/countries.json'),JSON.stringify(policies,null,2));
 // Read deployed/local configuration presence without returning any secret values.
 const envFile=path.join(api,'.env');const env=fs.existsSync(envFile)?r('node_modules/dotenv').parse(fs.readFileSync(envFile)):{};
 const credentialKeys=['JWT_SECRET','MX_PSP_SECRET','PSP_MX','GENERIC_PSP_BASE_URL','GENERIC_PSP_API_KEY','GENERIC_PSP_SECRET','DLOCAL_LOGIN','DLOCAL_TRANS_KEY','DLOCAL_SECRET','GENERIC_PAYOUT_BASE_URL','GENERIC_PAYOUT_API_KEY','GENERIC_PAYOUT_SECRET','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TPL_MODE','SKYDROPX_API_KEY','VAPID_PRIVATE_KEY','PUBLIC_BASE_URL'];
 fs.writeFileSync(path.join(__dirname,'evidence/config-presence.json'),JSON.stringify({file:envFile,keys:credentialKeys.map(key=>({key,nonEmpty:!!env[key]}))},null,2));
 db.prepare('UPDATE blind_box SET status=0 WHERE id=8997').run();fs.writeFileSync(path.join(__dirname,'evidence/deep-probe-results.json'),JSON.stringify(results,null,2));db.close();
}
main().catch(e=>{fs.writeFileSync(path.join(__dirname,'evidence/deep-probe-results.json'),JSON.stringify(results,null,2));console.error(e);process.exitCode=1});
