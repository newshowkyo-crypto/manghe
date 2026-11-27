// Integration regression: two independent API processes, one new isolated SQLite fixture.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {spawn}=require('node:child_process');
const Database=require('better-sqlite3'),bcrypt=require('bcryptjs');
const root=path.resolve(__dirname,'../../..');
const {getDbPath,assertNotMainDb}=require('../lib/test-config');
const file=getDbPath(true);assertNotMainDb(file);
if(!process.env.RUN_ID || !process.env.TEST_API_URL) throw Error('RUN_ID and TEST_API_URL required');
const dir=path.dirname(file),bootstrap=JSON.parse(fs.readFileSync(path.join(dir,'bootstrap.json'),'utf8'));
const assignedTarget=new URL(process.env.TEST_API_URL);
if(assignedTarget.protocol!=='http:' || assignedTarget.hostname!=='127.0.0.1' || +assignedTarget.port!==bootstrap.ports.api || assignedTarget.pathname!=='/' || assignedTarget.username || assignedTarget.password || assignedTarget.search || assignedTarget.hash)throw Error('Unexpected API target');
const resultDir=path.join(dir,(process.env.R13_HARNESS_DIAGNOSTIC==='1'?'guard-attempt-':'shop-attempt-')+Date.now());fs.mkdirSync(resultDir);
function sourceHashes(){
 const hashes={};function walk(target){const stat=fs.statSync(target);if(stat.isDirectory()){for(const item of fs.readdirSync(target))walk(path.join(target,item));}else if(/\.(js|cjs|mjs|vue|json|css)$/.test(target))hashes[path.relative(root,target).replaceAll('\\','/')]=crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');}
 for(const item of ['src/api/index.js','src/api/lib','src/api/routes','src/api/middleware','src/api/scripts','src/h5/src','src/admin/src','src/h5/dist','src/admin/dist','config/ports.json'])walk(path.join(root,item));return hashes;
}
const sourceAtStart=sourceHashes();fs.writeFileSync(path.join(resultDir,'source-hashes-at-start.json'),JSON.stringify(sourceAtStart,null,2));
if(fs.realpathSync(file)!==fs.realpathSync(bootstrap.destination) || bootstrap.run_id!==process.env.RUN_ID) throw Error('Unknown fixture identity');
const registeredProfile=require('../../../config/ports.json')[bootstrap.profile];
if(!registeredProfile || !['api','h5','admin'].every(key=>registeredProfile[key]===bootstrap.ports?.[key]) || (process.env.V6_PROFILE && process.env.V6_PROFILE!==bootstrap.profile))throw Error('Fixture profile/port registration mismatch');
if(!file.includes(path.join('docs','evidence')) || path.basename(dir)!==process.env.RUN_ID) throw Error('Not a new evidence fixture');
let db;
const {ensureShopTables}=require('../lib/shop');
const checks=[],children=[],logs=[];
let browser,preview,adminUiState;
function check(name,ok,actual){checks.push({name,pass:!!ok,actual});fs.writeFileSync(path.join(resultDir,'shop-results.json'),JSON.stringify(checks,null,2));console.log(`${ok?'PASS':'FAIL'} ${name}`);}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function request(base,p,body,token){const r=await fetch(base+p,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});const json=await r.json();return {http:r.status,...json};}
async function start(port,label,{nodeEnv='test'}={}){
 const log=path.join(resultDir,`shop-${label}-api.log`),fd=fs.openSync(log,'w');logs.push(fd);
 const child=spawn(process.execPath,[path.join(root,'src/api/index.js')],{cwd:path.join(root,'src/api'),env:{...process.env,DB_PATH:file,PORT:String(port),HOST:'127.0.0.1',V6_PROFILE:bootstrap.profile,RUN_ID:bootstrap.run_id,V6_ISOLATED_TEST:'1',NODE_ENV:nodeEnv,UPLOAD_DIR:path.join(dir,'uploads'),JWT_SECRET:secret,FIXTURE_PROBE_SECRET:probeSecret,WELFARE_SETTLEMENT_POLICY:'local_uniform_per_gift_v1',CALLBACK_SECRET:callbackSecret},stdio:['ignore',fd,fd],windowsHide:true});children.push(child);
 const base='http://127.0.0.1:'+port;
 for(let i=0;i<100;i++){
  if(child.exitCode!==null || child.signalCode!==null)throw Error('Own API failed to start');
  if(fs.readFileSync(log,'utf8').split('\n').some(l=>l.startsWith('RUNTIME_IDENTITY ')))break;
  await pause(100);
 }
 const line=fs.readFileSync(log,'utf8').split('\n').find(l=>l.startsWith('RUNTIME_IDENTITY '));
 const identity=line?JSON.parse(line.slice('RUNTIME_IDENTITY '.length)):null;
 check('actual service identity '+label,identity?.pid===child.pid && identity?.db_path===fs.realpathSync(file) && identity?.run_id===bootstrap.run_id,{pid:child.pid,port,identity});
 if(identity?.pid!==child.pid || identity?.db_path!==fs.realpathSync(file) || identity?.run_id!==bootstrap.run_id || identity?.port!==port)throw Error('Owned API identity not established; no requests sent');
 if((await request(base,'/health')).status!=='ok')throw Error('Own API not healthy');
 return {base,child};
}
async function stop(child){if(child.exitCode!==null || child.signalCode!==null)return;await new Promise(resolve=>{child.once('exit',resolve);child.kill();});}
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function waitPreview(child,log,web){
 for(let i=0;i<300;i++){
  if(child.exitCode!==null || child.signalCode!==null)throw Error('Own preview failed before binding');
  const output=fs.readFileSync(log,'utf8').replace(/\x1b\[[0-9;]*m/g,'');
  if(output.includes(web+'/')){
   if(process.platform==='win32'){
    const netstat=require('node:child_process').execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
    const port=new URL(web).port;
    if(!netstat.split(/\r?\n/).some(line=>{const cells=line.trim().split(/\s+/);return cells[1]==='127.0.0.1:'+port && cells.at(-1)===String(child.pid) && /LISTENING/.test(line)}))throw Error('Preview listening PID not owned; no HTTP request sent');
   }
   if((await fetch(web)).ok)return;
  }
  await pause(100);
 }
 throw Error('Own preview readiness timed out: PID '+child.pid+', startup log bytes '+fs.statSync(log).size);
}
const probeSecret=crypto.randomBytes(32).toString('hex');
const secret=crypto.randomBytes(32).toString('hex'),password=crypto.randomBytes(18).toString('hex');
const callbackSecret=crypto.randomBytes(32).toString('hex');
const members=[],admins=[];let goodsId,addressId;
function fixture(){
 const hash=bcrypt.hashSync(password,10);
 for(const c of ['CNY','JPY','USD','EUR','HKD','KRW','KWD','OMR']){
  const mobile='188'+String(Date.now()).slice(-7)+String(members.length);
  const id=Number(db.prepare('INSERT INTO member(mobile,password,nickname,balance,status,currency_code) VALUES(?,?,?,10000000,1,?)').run(mobile,hash,'R13 synthetic '+c,c).lastInsertRowid);
  members.push({id,mobile,currency:c});
  db.prepare('INSERT INTO member_address(member_id,consignee,mobile,detail,is_default) VALUES(?,?,?,?,1)').run(id,'Synthetic recipient','00000000000','Local fixture address');
 }
 for(const [c,rate] of [['JPY',20],['USD',0.14],['EUR',0.13],['HKD',1.1],['KRW',180],['KWD',0.043],['OMR',0.055]]){
  db.prepare('DELETE FROM currency_rate WHERE from_code=? AND to_code=?').run('CNY',c);
  db.prepare('INSERT INTO currency_rate(from_code,to_code,rate) VALUES(?,?,?)').run('CNY',c,rate);
 }
 const cover=db.prepare("SELECT cover FROM goods WHERE cover LIKE '/assets/%' LIMIT 1").get()?.cover || '/assets/placeholders/goods.svg';
 goodsId=Number(db.prepare('INSERT INTO goods(name,price,stock,status,cover) VALUES(?,199,500,1,?)').run('R13 synthetic merchandise',cover).lastInsertRowid);
 addressId=Number(db.prepare('INSERT INTO member_address(member_id,consignee,mobile,detail) VALUES(?,?,?,?)').run(members[0].id,'Synthetic recipient','00000000000','Local fixture address').lastInsertRowid);
 const roles=admins;
 for(const [label,rules] of [['superadmin','["*"]'],['admin','["goods.*","member.list"]'],['editor','["goods.list","goods.detail","goods.create","goods.update"]'],['viewer','["goods"]']]){
  const group=Number(db.prepare('INSERT INTO auth_group(name,rules,status) VALUES(?,?,1)').run('R13 '+label,rules).lastInsertRowid);
  const username='r13_'+label+'_'+Date.now();
  const id=Number(db.prepare('INSERT INTO admin(username,password,nickname,group_id,status) VALUES(?,?,?,?,1)').run(username,hash,'R13 '+label,group).lastInsertRowid);roles.push({id,username,group,role:label});
 }
 db.exec('CREATE TABLE IF NOT EXISTS r13_fixture_identity(run_id TEXT PRIMARY KEY,marker TEXT NOT NULL)');
 db.prepare('INSERT OR REPLACE INTO r13_fixture_identity VALUES(?,?)').run(bootstrap.run_id,crypto.randomUUID());
 fs.writeFileSync(path.join(resultDir,'fixture.json'),JSON.stringify({run_id:bootstrap.run_id,members,roles,goodsId,addressId,secretPersisted:false},null,2));
}
function snapshot(){return {members:db.prepare(`SELECT id,balance,freeze_balance FROM member WHERE id IN (${members.map(m=>m.id).join(',')}) ORDER BY id`).all(),stock:db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock,orders:db.prepare('SELECT id,order_no,total,status,currency FROM goods_order WHERE goods_id=? ORDER BY id').all(goodsId),logs:db.prepare(`SELECT COUNT(*) n FROM money_log WHERE member_id IN (${members.map(m=>m.id).join(',')}) AND type='goods'`).get().n,idem:db.prepare(`SELECT COUNT(*) n FROM idempotency_log WHERE member_id IN (${members.map(m=>m.id).join(',')}) AND action='buy_goods'`).get().n,payments:db.prepare('SELECT COUNT(*) n FROM goods_order_payment p JOIN goods_order o ON o.id=p.order_id WHERE o.goods_id=?').get(goodsId).n};}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
(async()=>{
 await new Promise((resolve,reject)=>{const portCheck=net.createServer();portCheck.once('error',reject);portCheck.listen(+assignedTarget.port,'127.0.0.1',()=>portCheck.close(resolve));});
 db=new Database(file);db.pragma('foreign_keys=ON');db.pragma('busy_timeout=10000');ensureShopTables(db);
 fixture();
 const assigned=assignedTarget;
 let primary=await start(+assigned.port,'primary');
 const secondary=await start(await freePort(),'secondary');
 for(const [i,m] of members.entries()){const r=await request(i<3?primary.base:secondary.base,'/api/auth/login',{mobile:m.mobile,password});m.token=r.data?.token;if(!m.token)throw Error('Synthetic normal login failed: code '+r.code);}
 if(process.env.R13_GUARDS==='1')await require('./r13-guard-cases.cjs')({db,file,dir:resultDir,primary,secondary,probeSecret,start,stop,freePort,request,check});
 if(process.env.R13_GAME_TRUTH==='1')await require('./r13-unfinished-game-cases.cjs')({db,primary,members,request,check});
 const tokens=members.map(m=>m.token),body=(id=crypto.randomUUID(),count=2)=>({goods_id:goodsId,count,request_id:id});
 const retained=[];
 for(const [i,m] of members.entries()){
  const expected=[39800,7960,5572,5174,43780,71640,17114,21890][i];
  const before=db.prepare('SELECT balance FROM member WHERE id=?').get(m.id).balance;
  const q=await request(primary.base,'/api/pay/quote_goods',{goods_id:goodsId,count:2},m.token);
  const payload={...body(),quote_hash:q.data?.quote_hash};
  const r=await request(primary.base,'/api/pay/buy_goods_to_warehouse',payload,m.token);
  const row=db.prepare('SELECT * FROM goods_order WHERE order_no=?').get(r.data?.order_no || '');
  const delta=before-db.prepare('SELECT balance FROM member WHERE id=?').get(m.id).balance;
  check('normal currency '+m.currency,r.code===200 && r.data?.total===expected && delta===expected && row?.currency===m.currency && row.status===1,{code:r.code,expected,delta,rowCurrency:row?.currency,quote:q.data});
  const state=snapshot(), replay=await request(secondary.base,'/api/pay/buy_goods_to_warehouse',payload,m.token);
  check('cross-process replay '+m.currency,replay.code===200 && same(replay.data,r.data) && same(state,snapshot()),{code:replay.code});
  if(i===0)retained.push({payload,result:r.data});
 }
 const old=retained[0], state=snapshot();
 const conflict=await request(primary.base,'/api/pay/buy_goods_to_warehouse',{...old.payload,count:1},tokens[0]);
 check('same request changed parameters rejected',conflict.code===409 && same(state,snapshot()),{code:conflict.code});
 const sameId=body(),before=snapshot();
 const repeated=await Promise.all([request(primary.base,'/api/pay/buy_goods_to_warehouse',sameId,tokens[0]),request(secondary.base,'/api/pay/buy_goods_to_warehouse',sameId,tokens[0])]);
 const after=snapshot();
 check('two-process same request contention',repeated.every(r=>r.code===200) && same(repeated[0].data,repeated[1].data) && after.orders.length===before.orders.length+1 && after.stock===before.stock-2,{codes:repeated.map(r=>r.code),beforeOrders:before.orders.length,afterOrders:after.orders.length});
 db.prepare('UPDATE goods SET stock=1 WHERE id=?').run(goodsId);
 const raceBefore=snapshot();
 const race=await Promise.all([request(primary.base,'/api/pay/buy_goods_to_warehouse',body(undefined,1),tokens[0]),request(secondary.base,'/api/pay/buy_goods_to_warehouse',body(undefined,1),tokens[1])]);
 const raceAfter=snapshot();
 check('two-process two valid subjects last stock',race.filter(r=>r.code===200).length===1 && race.filter(r=>r.code===400).length===1 && raceAfter.stock===0 && raceAfter.orders.length===raceBefore.orders.length+1 && raceAfter.logs===raceBefore.logs+1,{codes:race.map(r=>r.code),before:raceBefore,after:raceAfter});
 db.prepare('UPDATE goods SET stock=500 WHERE id=?').run(goodsId);
 for(const table of ['goods_order','money_log','idempotency_log','goods_order_payment']){
  const trigger='r13_fault_'+table;
  db.exec(`CREATE TRIGGER ${trigger} BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'R13 local storage fault'); END`);
  const payload=body(),before=snapshot();
  const first=await request(primary.base,'/api/pay/buy_goods_to_warehouse',payload,tokens[0]);
  const retry=await request(secondary.base,'/api/pay/buy_goods_to_warehouse',payload,tokens[0]);
  check('rollback and same-request retry '+table,first.code===500 && retry.code===500 && same(before,snapshot()),{first:first.code,retry:retry.code,before,after:snapshot()});
  db.exec('DROP TRIGGER '+trigger);
  const recovered=await request(primary.base,'/api/pay/buy_goods_to_warehouse',payload,tokens[0]),stable=snapshot();
  const replay=await request(secondary.base,'/api/pay/buy_goods_to_warehouse',payload,tokens[0]);
  check('recovery replay '+table,recovered.code===200 && replay.code===200 && same(recovered.data,replay.data) && same(stable,snapshot()),{codes:[recovered.code,replay.code]});
 }
 for(const [name,change,restore,payload,token,code] of [
  ['missing request',()=>{},()=>{},{goods_id:goodsId,count:1},tokens[0],400],
  ['invalid quantity',()=>{},()=>{},{...body(),count:1.1},tokens[0],400],
  ['foreign address',()=>{},()=>{},{...body(),address_id:addressId},tokens[1],404],
  ['missing goods',()=>{},()=>{},{...body(),goods_id:2147483647},tokens[0],404],
  ['missing exchange rate',()=>db.prepare("UPDATE currency_rate SET rate=0 WHERE from_code='CNY' AND to_code='JPY'").run(),()=>db.prepare("UPDATE currency_rate SET rate=20 WHERE from_code='CNY' AND to_code='JPY'").run(),body(),tokens[1],400],
  ['insufficient balance',()=>db.prepare('UPDATE member SET balance=0 WHERE id=?').run(members[0].id),()=>db.prepare('UPDATE member SET balance=10000000 WHERE id=?').run(members[0].id),body(),tokens[0],400],
  ['out of stock',()=>db.prepare('UPDATE goods SET stock=0 WHERE id=?').run(goodsId),()=>db.prepare('UPDATE goods SET stock=500 WHERE id=?').run(goodsId),body(),tokens[0],400],
  ['delisted goods',()=>db.prepare('UPDATE goods SET status=0 WHERE id=?').run(goodsId),()=>db.prepare('UPDATE goods SET status=1 WHERE id=?').run(goodsId),body(),tokens[0],404],
  ['fractional source minor',()=>db.prepare('UPDATE goods SET price=1.005 WHERE id=?').run(goodsId),()=>db.prepare('UPDATE goods SET price=199 WHERE id=?').run(goodsId),body(),tokens[0],400]
 ]){
  change();const before=snapshot();const r=await request(primary.base,'/api/pay/buy_goods_to_warehouse',payload,token);check(name,r.code===code && same(before,snapshot()),{code:r.code});restore();
 }
 const stale=await request(primary.base,'/api/pay/quote_goods',{goods_id:goodsId,count:1},tokens[1]);
 db.prepare("UPDATE currency_rate SET rate=21 WHERE from_code='CNY' AND to_code='JPY'").run();
 const staleBefore=snapshot(), changed=await request(primary.base,'/api/pay/buy_goods_to_warehouse',{...body(undefined,1),quote_hash:stale.data.quote_hash},tokens[1]);
 check('changed rate stale quote rejected before debit',changed.code===409 && same(staleBefore,snapshot()),{code:changed.code});
 // Validate via the actual GET method, including ownership and pagination.
 const info=await request(primary.base,'/api/order/get_goods_order_info?order_no='+old.result.order_no,null,tokens[0]);
 const foreign=await request(primary.base,'/api/order/get_goods_order_info?order_no='+old.result.order_no,null,tokens[1]);
 check('paid order contract and owner boundary',info.code===200 && info.data?.status===1 && info.data?.amount_unit==='minor' && info.data?.total===39800 && foreign.code===404,{status:info.data?.status,total:info.data?.total,foreignCode:foreign.code});
 const pending=await request(primary.base,'/api/order/get_goods_order?status=0',null,tokens[0]);
 const all=await request(primary.base,'/api/order/get_goods_order',null,tokens[0]);
 check('all-orders default and explicit pending filter',all.data?.list.some(o=>o.id===old.result.order_id) && pending.data?.list.length===0,{total:all.data?.total,pending:pending.data?.total});
 const openRestart=process.env.R13_OPEN==='1'?await require('./r13-open-cases.cjs')({db,primary,secondary,members,request,check}):null;
 const roomRestart=process.env.R13_ROOMS==='1'?await require('./r13-room-cases.cjs')({db,primary,secondary,members,request,check}):null;
 const withdrawalRestart=process.env.R13_WITHDRAWAL_ALIASES==='1'?await require('./r13-withdrawal-cases.cjs')({db,primary,secondary,members,admins,password,request,check}):null;
 await stop(primary.child);primary=await start(+assigned.port,'restarted');
 const restartBefore=snapshot(), restart=await request(primary.base,'/api/pay/buy_goods_to_warehouse',old.payload,tokens[0]);
 check('restart replay with immutable result',restart.code===200 && same(restart.data,old.result) && same(restartBefore,snapshot()),{code:restart.code});
 if(openRestart)await openRestart(primary);
 if(roomRestart)await roomRestart(primary);
 if(withdrawalRestart)await withdrawalRestart(primary);
 if(process.env.R13_PRIZE==='1')await require('./r13-prize-cases.cjs')({db,primary,secondary,members,request,check});
 if(process.env.R13_ADMIN==='1')adminUiState=await require('./r13-admin-cases.cjs')({db,primary,secondary,admins,members,password,request,check});
 if(process.env.R14_BATCH1==='1')await require('./r14-batch1-http-cases.cjs')({db,primary,secondary,members,request,check,callbackSecret});
 if(process.env.R14_BATCH2==='1'){
  const b2=spawn(process.execPath,[path.join(root,'scripts/r14-run-batch2.cjs'),'r14-verify-b01-yfs.cjs'],{cwd:root,env:{...process.env,DB_PATH:file,RUN_ID:bootstrap.run_id},stdio:['ignore','inherit','inherit'],windowsHide:true});
  const b2exit=await new Promise(r=>b2.once('exit',r));
  check('batch2 yfs service-layer cases',b2exit===0,{exit:b2exit,scope:'yfs xiang selection/lock/queue + changeBox contract'});
  const b4=spawn(process.execPath,[path.join(root,'scripts/r14-run-batch2.cjs'),'r14-verify-b04-operations.cjs'],{cwd:root,env:{...process.env,DB_PATH:file,RUN_ID:bootstrap.run_id},stdio:['ignore','inherit','inherit'],windowsHide:true});
  const b4exit=await new Promise(r=>b4.once('exit',r));
  check('batch2 b04 operations service-layer cases',b4exit===0,{exit:b4exit,scope:'qiandao/vip/cdkey/red_packet/invite/commission/notification/integral_goods'});
 }
 if(process.env.R13_WITHDRAWAL==='1'){
  const fd=fs.openSync(path.join(resultDir,'withdrawal-regression.log'),'w');logs.push(fd);
  const test=spawn(process.execPath,[path.join(root,'src/api/scripts/r12-verify-b05-withdrawal-tx.cjs')],{cwd:root,env:{...process.env,DB_PATH:file,RUN_ID:bootstrap.run_id,TEST_API_URL:primary.base,FIXTURE_PROBE_SECRET:probeSecret,TEST_API_PID:String(primary.child.pid)},stdio:['ignore',fd,fd],windowsHide:true});children.push(test);
  const exit=await new Promise(r=>test.once('exit',r));
  const match=fs.readFileSync(path.join(resultDir,'withdrawal-regression.log'),'utf8').match(/结果:\s*(\d+)\s*通过,\s*(\d+)\s*失败/);
  check('withdrawal complete corrected regression',exit===0 && match && +match[1]>=30 && +match[2]===0,{exit,passed:match?+match[1]:null,failed:match?+match[2]:null});
 }
 if(process.env.R13_BROWSER==='1'){
  const fd=fs.openSync(path.join(resultDir,'h5-preview.log'),'w');logs.push(fd);
  preview=spawn(process.execPath,[path.join(root,'src/h5/node_modules/vite/bin/vite.js'),'preview','--host','127.0.0.1','--port',String(bootstrap.ports.h5),'--strictPort'],{cwd:path.join(root,'src/h5'),env:{...process.env,V6_PROFILE:bootstrap.profile,API_PROXY_TARGET:primary.base},stdio:['ignore',fd,fd],windowsHide:true});
  const web='http://127.0.0.1:'+bootstrap.ports.h5;
  await waitPreview(preview,path.join(resultDir,'h5-preview.log'),web);
  db.prepare("UPDATE currency_rate SET rate=20 WHERE from_code='CNY' AND to_code='JPY'").run();
  const {chromium}=require('../../probe/node_modules/playwright-core');
  browser=await chromium.launch({headless:true,executablePath:'D:/dev-tools/playwright-browsers/chromium-1248/chrome-win64/chrome.exe'});
  for(const [index,m] of [members[0],members[1],members[6]].entries()){
   const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,locale:'zh-CN',serviceWorkers:'block'});
   const page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===web?r.continue():r.abort());
   await page.goto(web+'/#/login');await page.locator('.login input').first().fill(m.mobile);await page.locator('.login input[type=password]').fill(password);
   await page.locator('.login .btn-group button').first().click();await page.waitForURL(u=>!u.hash.includes('/login'));
   await page.goto(web+'/#/pages/shop/goodsDetails?id='+goodsId);
   await page.locator('.action-right button').last().click();
   await page.waitForSelector('.confirm-order .order-content');
   const stepper=page.locator('.van-stepper__input');await stepper.fill('2');await stepper.press('Tab');
   const submit=page.locator('.confirm-order .action-bar button');await submit.waitFor();
   await page.waitForFunction(()=>{const b=document.querySelector('.confirm-order .action-bar button');return b && !b.disabled});
   const before=db.prepare('SELECT balance FROM member WHERE id=?').get(m.id).balance;
   const beforeOrders=db.prepare('SELECT COUNT(*) n FROM goods_order WHERE member_id=?').get(m.id).n;
   let lost=false;
   if(index===0)await page.route('**/api/pay/buy_goods_to_warehouse*',async r=>{if(!lost){lost=true;await r.fetch();await r.abort('failed');}else await r.continue();});
   await submit.click();
   if(index===0){await page.waitForFunction(()=>{const b=document.querySelector('.confirm-order .action-bar button');return b && !b.classList.contains('van-button--loading')});await submit.click();}
   try{await page.waitForURL(u=>u.hash.includes('/pages/shop/paySuccess'),{timeout:30000});}
   catch(e){const body=await page.locator('body').innerText().catch(()=>'');const url=page.url();const orderRows=db.prepare('SELECT order_no,status,total FROM goods_order WHERE member_id=? ORDER BY id DESC LIMIT 3').all(m.id);throw new Error('browser purchase timeout '+m.currency+' url='+url+' body='+body.slice(0,500)+' recentOrders='+JSON.stringify(orderRows));}
   await page.waitForSelector('.pay-success .success-content');
   const text=await page.locator('body').innerText();
   const expectedTotal={CNY:39800,JPY:7960,KWD:17114}[m.currency];
   const displayPattern={CNY:/398\.00/,JPY:/7[,.]?960/,KWD:/17\.114/}[m.currency];
   const delta=before-db.prepare('SELECT balance FROM member WHERE id=?').get(m.id).balance;
   const count=db.prepare('SELECT COUNT(*) n FROM goods_order WHERE member_id=?').get(m.id).n-beforeOrders;
   check('browser real purchase '+m.currency,delta===expectedTotal && count===1 && displayPattern.test(text),{delta,newOrders:count,lostResponseRetried:lost,body:text});
   await page.screenshot({path:path.join(resultDir,'browser-'+m.currency+'-paid.png')});
   await page.locator('.action-btns button').first().click();await page.waitForSelector('.order-card');
   const listText=await page.locator('.order-card').first().innerText();
   check('browser order list amount/status '+m.currency,!listText.includes('待付款') && displayPattern.test(listText),{body:listText});
   await page.locator('.order-card').first().click();await page.waitForSelector('.detail-content');
   const detailText=await page.locator('.detail-content').innerText();
   check('browser order detail amount/status '+m.currency,!detailText.includes('待付款') && displayPattern.test(detailText),{body:detailText});
   for(const width of [360,390,430]){
    await page.setViewportSize({width,height:844});
    check('order responsive width '+m.currency+' '+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),{width});
   }
   await page.screenshot({path:path.join(resultDir,'browser-'+m.currency+'-detail.png')});
   await page.goto(web+'/#/pages/shop/paySuccess?order_no=NO_SUCH_SYNTHETIC_ORDER&amount=1.00');await page.waitForSelector('.pay-success .van-empty');
   check('payment result refuses query-only success '+m.currency,!(await page.locator('body').innerText()).includes('支付成功'),{});
   check('shop browser no uncaught exceptions '+m.currency,errors.length===0,{errors});
   await context.close();
  }
  if(process.env.R13_PANORAMA==='1')await require('./r13-panorama.cjs')({browser,web,members,password,db,dir:resultDir,check});
  if(process.env.R13_ROOMS_BROWSER==='1')await require('./r13-room-browser.cjs')({browser,web,members,password,db,dir:resultDir,primary,request,check});
  if(process.env.R13_DRAW_BROWSER==='1')await require('./r13-draw-browser.cjs')({browser,web,members,password,db,dir:resultDir,check});
  if(process.env.R13_ADMIN_BROWSER==='1'){
   if(!adminUiState)throw Error('Admin cases required before admin UI');
   const fd=fs.openSync(path.join(resultDir,'admin-preview.log'),'w');logs.push(fd);
   const adminPreview=spawn(process.execPath,[path.join(root,'src/admin/node_modules/vite/bin/vite.js'),'preview','--host','127.0.0.1','--port',String(bootstrap.ports.admin),'--strictPort'],{cwd:path.join(root,'src/admin'),env:{...process.env,V6_PROFILE:bootstrap.profile,API_PROXY_TARGET:primary.base},stdio:['ignore',fd,fd],windowsHide:true});children.push(adminPreview);
   const adminWeb='http://127.0.0.1:'+bootstrap.ports.admin;
   await waitPreview(adminPreview,path.join(resultDir,'admin-preview.log'),adminWeb);
   await require('./r13-admin-browser.cjs')({browser,web:adminWeb,admins,password,state:adminUiState,db,dir:resultDir,check});
   if(process.env.R13_WITHDRAWAL_BROWSER==='1')await require('./r13-withdrawal-browser.cjs')({browser,web,adminWeb,members,admins,password,db,dir:resultDir,check});
  }

 }
 if(process.env.R13_LOGIN==='1')await require('./r13-login-cases.cjs')({primary,members,password,request,check});
 check('tested source and built artifacts unchanged during execution',same(sourceAtStart,sourceHashes()),{files:Object.keys(sourceAtStart).length});
 // Persist only synthetic identifiers; tokens/passwords stay in memory.
 fs.writeFileSync(path.join(resultDir,'shop-summary.json'),JSON.stringify({passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length,run_id:bootstrap.run_id,local_only:true},null,2));
 if(checks.some(c=>!c.pass))process.exitCode=1;
})().catch(e=>{
 let message=String(e.message).replaceAll(password,'[REDACTED]').replaceAll(secret,'[REDACTED]');
 for(const a of [...members,...admins])if(a.token)message=message.replaceAll(a.token,'[REDACTED]');
 check('integration harness completed',false,{message});console.error(message);process.exitCode=1;
}).finally(async()=>{
 if(browser)await browser.close();if(preview)await stop(preview);
 for(const c of children)await stop(c);
 for(const fd of logs)fs.closeSync(fd);
 if(db)db.close();
 fs.writeFileSync(path.join(resultDir,'shop-summary.json'),JSON.stringify({passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length,completed:process.exitCode!==1,run_id:bootstrap.run_id,local_only:true},null,2));
 fs.writeFileSync(path.join(resultDir,'shop-cleanup.json'),JSON.stringify({ownPids:children.map(c=>c.pid),previewPid:preview?.pid || null,
  allOwnProcessesStopped:children.every(c=>c.exitCode!==null || c.signalCode!==null) && (!preview || preview.exitCode!==null || preview.signalCode!==null),
  browserClosed:!browser || !browser.isConnected(),userProcessesTouched:false},null,2));
});
