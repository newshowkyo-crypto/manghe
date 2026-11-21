// Independent production-mode checks, exclusively on a fresh loopback synthetic fixture.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),s=JSON.parse(fs.readFileSync(path.join(root,'docs/codex-audit-r24-context/CURRENT_RUN.json'),'utf8'));
Object.assign(process.env,{DB_PATH:s.database,RUN_ID:s.run_id,V6_PROFILE:s.profile});require('../src/api/lib/test-config').getWriteContext({api:false});
const actors=require('../src/api/lib/fixture-actors').createActors(),Database=require('../src/api/node_modules/better-sqlite3'),db=new Database(s.database);
const log=path.join(s.evidence_dir,'production-payment-api.log'),fd=fs.openSync(log,'w'),base='http://127.0.0.1:'+s.ports.api;
const api=spawn(process.execPath,[path.join(root,'src/api/index.js')],{cwd:path.join(root,'src/api'),env:{...process.env,PORT:String(s.ports.api),HOST:'127.0.0.1',V6_ISOLATED_TEST:'1',NODE_ENV:'production',JWT_SECRET:crypto.randomBytes(32).toString('hex'),UPLOAD_DIR:path.join(s.evidence_dir,'uploads'),CALLBACK_SECRET:crypto.randomBytes(32).toString('hex')},stdio:['ignore',fd,fd],windowsHide:true});
const checks=[];const check=(name,pass,actual)=>{checks.push({name,pass,actual});console.log((pass?'PASS ':'FAIL ')+name)};
async function request(p,body,token){const res=await fetch(base+p,{method:body?'POST':'GET',headers:{'content-type':'application/json',Origin:'http://127.0.0.1:'+s.ports.h5,...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});let data;try{data=await res.json()}catch{data={}}return {http:res.status,...data};}
let identity;
(async()=>{
 for(let n=0;n<150;n++){if(api.exitCode!==null)throw Error('Own API exited');const line=fs.readFileSync(log,'utf8').split('\n').find(l=>l.startsWith('RUNTIME_IDENTITY '));if(line){identity=JSON.parse(line.slice(17));break;}await new Promise(r=>setTimeout(r,100));}
 if(identity?.pid!==api.pid || identity?.run_id!==s.run_id || identity?.db_path!==fs.realpathSync(s.database))throw Error('Owned PID/run/DB not established');
 const actor=actors.primary,login=await request('/api/auth/login',{mobile:actor.mobile,password:actor.password}),token=login.data?.token;if(!token)throw Error('Normal synthetic login failed');
 const snap=()=>({balance:db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance,logs:db.prepare("SELECT COUNT(*) n FROM money_log WHERE member_id=? AND type='recharge'").get(actor.id).n});
 const creation=await request('/api/pay/recharge_balance',{amount:10},token);
 check('Public recharge creation supports submitted database schema',creation.code===200 && !!creation.data?.payment_no,{http:creation.http,code:creation.code,paymentCurrencyColumnPresent:db.prepare('PRAGMA table_info(payment_log)').all().some(c=>c.name==='currency')});
 // Independent pre-existing-order fixture for payment handlers, not a replacement PASS for failed creation.
 function pendingFixture(){const payment_no='CODEX-R23-'+crypto.randomUUID();db.prepare("INSERT INTO payment_log(payment_no,member_id,amount,amount_cents,payment_method,payment_status) VALUES(?,?,10,1000,'fixture','pending')").run(payment_no,actor.id);return {code:200,data:{payment_no}};}
 for(const endpoint of ['go_pay','newer_pay','paypal_capture']){
  const pending=pendingFixture();
  const before=snap(),paid=await request('/api/pay/'+endpoint,{payment_no:pending.data.payment_no},token),after=snap();
  check('Production '+endpoint+' refuses unverified local payment',paid.code!==200 && after.balance===before.balance,{endpoint,code:paid.code,http:paid.http,balanceDelta:after.balance-before.balance,logDelta:after.logs-before.logs,providerContacted:false,signedConfirmationProvided:false});
  const second=pendingFixture();
  const b=snap();db.exec(`CREATE TRIGGER codex_r23_payment_fault BEFORE INSERT ON money_log WHEN NEW.member_id=${actor.id} AND NEW.type='recharge' BEGIN SELECT RAISE(ABORT,'CODEX_R23_SYNTHETIC_FAULT'); END`);
  let fault;try{fault=await request('/api/pay/'+endpoint,{payment_no:second.data.payment_no},token)}finally{db.exec('DROP TRIGGER codex_r23_payment_fault')}
  const a=snap(),payment=db.prepare('SELECT payment_status FROM payment_log WHERE payment_no=? AND member_id=?').get(second.data.payment_no,actor.id);
  check(endpoint+' storage failure rolls back all writes',fault.code!==200 && a.balance===b.balance && payment?.payment_status==='pending' && a.logs===b.logs,{endpoint,http:fault.http,code:fault.code,balanceDelta:a.balance-b.balance,logDelta:a.logs-b.logs,paymentStatus:payment?.payment_status});
 }
 const admin=actors.superadmin,adminLogin=await request('/admin/login',{username:admin.username,password:admin.password});
 if(!adminLogin.data?.token)throw Error('Synthetic admin normal login failed');
 const adminToken=adminLogin.data.token,jpy=actors.secondary;
 const jBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(jpy.id).balance;
 const adjust=await request('/admin/arbitrate',{member_id:jpy.id,amount:1,reason:'Codex synthetic JPY adjustment',request_id:crypto.randomUUID()},adminToken);
 const jAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(jpy.id).balance;
 check('Admin adjustment respects JPY minimal-unit contract',adjust.code===200 && jAfter-jBefore===1,{currency:'JPY',nominalAmount:1,code:adjust.code,balanceDelta:jAfter-jBefore});
 const balBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const logsBefore=db.prepare("SELECT COUNT(*) n FROM money_log WHERE member_id=? AND type='admin_compensation'").get(actor.id).n;
 db.exec(`CREATE TRIGGER codex_r23_admin_fault BEFORE INSERT ON money_log WHEN NEW.member_id=${actor.id} AND NEW.type='admin_compensation' BEGIN SELECT RAISE(ABORT,'CODEX_R23_ADMIN_SYNTHETIC_FAULT'); END`);
 let batch;try{batch=await request('/admin/batch_compensate',{member_ids:[actor.id],amount:1,reason:'Codex synthetic compensation fault',request_id:crypto.randomUUID()},adminToken)}finally{db.exec('DROP TRIGGER codex_r23_admin_fault')}
 const balAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const logsAfter=db.prepare("SELECT COUNT(*) n FROM money_log WHERE member_id=? AND type='admin_compensation'").get(actor.id).n;
 check('Batch compensation failed item leaves no wallet write',balBefore===balAfter && logsBefore===logsAfter,{code:batch.code,balanceDelta:balAfter-balBefore,logDelta:logsAfter-logsBefore,reportedFailedItems:batch.data?.errors?.length});
 const rid=crypto.randomUUID(),payload={member_id:actor.id,amount:1,reason:'Codex synthetic retry test',request_id:rid};
 const rb=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const first=await request('/admin/arbitrate',payload,adminToken),same=await request('/admin/arbitrate',payload,adminToken);
 const ra=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('Admin same request ID adjusts once',first.code===200&&same.code===200&&ra-rb===100,{codes:[first.code,same.code],balanceDelta:ra-rb,expectedDelta:100});
 const batchBody={member_ids:[actor.id],amount:1,reason:'Codex synthetic batch retry',request_id:crypto.randomUUID()},bb=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const b1=await request('/admin/batch_compensate',batchBody,adminToken),b2=await request('/admin/batch_compensate',batchBody,adminToken),ba=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('Batch same request ID compensates once',b1.code===200&&b2.code===200&&ba-bb===100,{codes:[b1.code,b2.code],balanceDelta:ba-bb,expectedDelta:100});
 const faultBody={member_ids:[actor.id],amount:1,reason:'Codex batch idempotency storage fault',request_id:crypto.randomUUID()};
 const beforeFault=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 db.exec(`CREATE TRIGGER codex_batch_idem_fault BEFORE INSERT ON funds_idempotency WHEN NEW.action='batch_compensate' BEGIN SELECT RAISE(ABORT,'CODEX_OWN_IDEM_FAULT'); END`);
 let idemFault;try{idemFault=await request('/admin/batch_compensate',faultBody,adminToken)}finally{db.exec('DROP TRIGGER codex_batch_idem_fault')}
 const afterFault=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('Batch idempotency storage failure rolls back compensation',idemFault.code!==200 && afterFault===beforeFault,{code:idemFault.code,balanceDelta:afterFault-beforeFault});
 const retry=await request('/admin/batch_compensate',faultBody,adminToken),afterRetry=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('Batch failed request recovery credits only once',retry.code===200 && afterRetry-beforeFault===100,{retryCode:retry.code,totalDelta:afterRetry-beforeFault,expectedDelta:100});
})().catch(e=>{check('Independent harness completed',false,{error:e.message});}).finally(async()=>{
 if(api.exitCode===null && api.signalCode===null)await new Promise(r=>{api.once('exit',r);api.kill()});
 db.close();fs.closeSync(fd);const report={run_id:s.run_id,environment:'NODE_ENV=production; V6_ISOLATED_TEST=1 only disables dotenv and exposes no production fixture route. No mock-payment opt-in set.',identity,checks,passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length,cleanup:{pid:api.pid,stopped:api.exitCode!==null || api.signalCode!==null,unknownProcessesTouched:false},scope:'Own consistent SQLite copy, new synthetic actor, loopback HTTP. No real payment/provider/main DB used.'};
 fs.writeFileSync(path.join(s.evidence_dir,'payment-independent-results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,failed:report.failed,cleanup:report.cleanup}));process.exitCode=report.failed?1:0;
});
