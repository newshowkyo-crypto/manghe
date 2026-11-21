// Independent local review. Writes only its explicitly prepared private audit DB.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn,execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),state=JSON.parse(fs.readFileSync(path.join(root,'docs/codex-audit-r26-context/CURRENT_RUN.json'),'utf8'));
Object.assign(process.env,{DB_PATH:state.database,RUN_ID:state.run_id,V6_PROFILE:state.profile});
require('../src/api/lib/test-config').getWriteContext({api:false});
const actors=require('../src/api/lib/fixture-actors').createActors(),Database=require('../src/api/node_modules/better-sqlite3'),db=new Database(state.database);
const out=state.evidence_dir,children=[],fds=[],checks=[],observations=[];let browser;
const base='http://127.0.0.1:'+state.ports.api,web='http://127.0.0.1:'+state.ports.h5;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,passed,actual)=>{checks.push({name,passed:!!passed,actual});console.log((passed?'PASS ':'FAIL ')+name);};
async function request(p,body,token){const res=await fetch(base+p,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});let data;try{data=await res.json()}catch{data={}}return {http:res.status,...data};}
function start(args,cwd,env,label){const log=path.join(out,label+'.log'),fd=fs.openSync(log,'w');fds.push(fd);const child=spawn(process.execPath,args,{cwd,env:{...process.env,...env},stdio:['ignore',fd,fd],windowsHide:true});children.push({child,label});return {child,log};}
function ownedListener(port,pid){return execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024}).split(/\r?\n/).some(l=>{const x=l.trim().split(/\s+/);return x[1]==='127.0.0.1:'+port && x.at(-1)===String(pid) && l.includes('LISTENING')});}
function insert(table,row){const cols=Object.keys(row);return Number(db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`).run(...cols.map(k=>row[k])).lastInsertRowid);}
function syntheticYfs(){
 const {getActiveVersion}=require('../src/api/lib/probability');const original=db.prepare('SELECT * FROM blind_box WHERE id=92').get(),version=getActiveVersion(db,92);if(!original || !version)throw Error('No valid source version for new isolated synthetic fixture');
 delete original.id;const box=insert('blind_box',{...original,name:'Codex R17 synthetic yfs',box_type:'2',type:2,sales_count:0}),map=new Map();
 for(const row of db.prepare('SELECT * FROM blind_box_goods WHERE box_id=92').all()){const {id,...data}=row;map.set(id,insert('blind_box_goods',{...data,box_id:box,stock:1000}));}
 const snapshot={...version.snapshot,blind_box:{...version.snapshot.blind_box,id:box},candidate_pool:version.snapshot.candidate_pool.map(p=>({...p,goods_ids:p.goods_ids.map(id=>map.get(id)).filter(Boolean)}))};const raw=JSON.stringify(snapshot);
 insert('probability_version',{odds_group_id:version.odds_group_id,version_code:'codex-r17-'+crypto.randomUUID(),snapshot_data:raw,snapshot_hash:crypto.createHash('sha256').update(raw).digest('hex'),is_active:1,box_id:box});return box;
}
(async()=>{
 const api=start([path.join(root,'src/api/index.js')],path.join(root,'src/api'),{PORT:String(state.ports.api),HOST:'127.0.0.1',V6_ISOLATED_TEST:'1',NODE_ENV:'test',JWT_SECRET:crypto.randomBytes(32).toString('hex'),FIXTURE_PROBE_SECRET:crypto.randomBytes(32).toString('hex'),CORS_ALLOW_NO_ORIGIN:'true',UPLOAD_DIR:path.join(out,'uploads')},'target-api');
 let identity;for(let n=0;n<200;n++){if(api.child.exitCode!==null)throw Error('Own API exited');const line=fs.readFileSync(api.log,'utf8').split('\n').find(l=>l.startsWith('RUNTIME_IDENTITY '));if(line){identity=JSON.parse(line.slice(17));break;}await pause(100);}
 if(identity?.pid!==api.child.pid || identity?.db_path!==fs.realpathSync(state.database) || identity?.run_id!==state.run_id || !ownedListener(state.ports.api,api.child.pid))throw Error('Owned API identity mismatch');
 observations.push({name:'actual owned service identity',identity});
 const tokens=[];for(const m of actors.members){const login=await request('/api/auth/login',{mobile:m.mobile,password:m.password});if(!login.data?.token)throw Error('New actor normal login failed');tokens.push(login.data.token);}
 const box=syntheticYfs(),lock=await request('/api/blind_box/lock_box',{blind_box_id:box,xiang_number:1},tokens[0]);
 const before=db.prepare('SELECT balance FROM member WHERE id=?').get(actors.members[1].id).balance;
 const denied=await request('/api/order/create',{box_id:box,buy_count:1,request_id:crypto.randomUUID(),xiang_number:1},tokens[1]);
 const after=db.prepare('SELECT balance FROM member WHERE id=?').get(actors.members[1].id).balance;
 check('R16-01 omitted play_type cannot bypass lock',lock.code===200 && denied.code!==200 && before===after,{box,lockCode:lock.code,purchaseCode:denied.code,walletDelta:before-after});
 const rid=crypto.randomUUID(),body={box_id:box,buy_count:1,play_type:'yfs',xiang_number:1,request_id:rid};
 const bought=await request('/api/order/create',body,tokens[0]),replay=await request('/api/order/create',body,tokens[0]),changed=await request('/api/order/create',{...body,xiang_number:2},tokens[0]);
 check('R16-02 same request changed batch rejected',bought.code===200 && replay.code===200 && replay.data?.order_no===bought.data?.order_no && changed.code===409,{first:bought.code,sameReplay:replay.code,changed:changed.code});
 const tower=require('../src/api/lib/gameplay-tower'),pool=require('../src/api/lib/gameplay-welfare-pool');tower.ensureSchema(db);pool.ensureSchema(db);
 const towerBox=insert('blind_box',{name:'Codex R17 tower',price:100,status:1,box_type:'6',type:6,total_box_count:10});
 for(const n of [1,2])insert('tower_level',{box_id:towerBox,blind_box_id:towerBox,level_no:n,prob_up:100,prob_same:0,prob_down:0});
 const t1=await request('/api/common/tower_challenge',{box_id:towerBox,request_id:crypto.randomUUID()},tokens[0]),t2=await request('/api/common/tower_challenge',{box_id:towerBox,request_id:crypto.randomUUID()},tokens[0]);
 check('R16-03 tower does not exceed configured maximum through actual HTTP',t1.code===200 && t2.code===200 && t1.data?.to_level===2 && t2.data?.to_level===2,{first:t1.data,second:t2.data});
 const poolBox=insert('blind_box',{name:'Codex R17 pool',price:100,status:1,box_type:'6',type:6,total_box_count:10}),pid=insert('welfare_pool',{name:'Codex R17 empty pool',threshold:0,current_val:0,status:1,box_id:poolBox,daily_consumption:1});
 let rejected;try{pool.join(db,actors.primary.id,pid,1);rejected={accepted:true}}catch(e){rejected={code:e.businessCode || e.code || e.message}}
 const participation=db.prepare('SELECT COUNT(*) n FROM welfare_pool_participant WHERE pool_id=?').get(pid).n,current=db.prepare('SELECT current_val FROM welfare_pool WHERE id=?').get(pid).current_val;
 check('R16-04 empty pool rejects without participation or accumulated value',rejected.code===400 && participation===0 && current===0,{rejected,participation,current});
 const good=insert('blind_box_goods',{box_id:poolBox,goods_name:'Codex R17 stocked pool prize',rate:100,stock:3,status:1,prize_value:100});
 const granted=pool.join(db,actors.primary.id,pid,2),stock=db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(good).stock;
 check('Pool stocked positive control grants two prizes',granted.status===1 && granted.rewards.length===2 && stock===1,{rewardCount:granted.rewards.length,stock});
 const addressId=Number(db.prepare('INSERT INTO member_address(member_id,consignee,mobile,detail,is_default) VALUES(?,?,?,?,1)').run(actors.primary.id,'Codex synthetic recipient','00000000000','Local synthetic address').lastInsertRowid);
 const prizeIds=[];
 for(let i=0;i<21;i++)prizeIds.push(insert('prize_record',{order_no:'CODEX-'+crypto.randomUUID(),member_id:actors.primary.id,box_id:poolBox,goods_id:good,goods_name:'Codex selected pickup prize '+i,status:0,in_safe_box:0,prize_value:100}));
 const addresses=await request('/api/member/my_address',null,tokens[0]);
 observations.push({name:'Synthetic address precondition',http:addresses.http,code:addresses.code,dataIsArray:Array.isArray(addresses.data),count:Array.isArray(addresses.data)?addresses.data.length:null,fixtureAddressId:addressId});
 const h5=start([path.join(root,'src/h5/node_modules/vite/bin/vite.js'),'preview','--outDir',path.join(out,'h5-dist'),'--host','127.0.0.1','--port',String(state.ports.h5),'--strictPort'],path.join(root,'src/h5'),{API_PROXY_TARGET:base},'h5-preview');
 for(let n=0;n<200;n++){if(h5.child.exitCode!==null)throw Error('Own H5 exited');if(fs.readFileSync(h5.log,'utf8').includes(web+'/'))break;await pause(100);}
 if(!ownedListener(state.ports.h5,h5.child.pid))throw Error('Own H5 listener not proven');
 const {chromium}=require('../src/probe/node_modules/playwright-core');browser=await chromium.launch({headless:true,executablePath:'D:/dev-tools/playwright-browsers/chromium-1248/chrome-win64/chrome.exe'});
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,serviceWorkers:'block'});
 await ctx.route('**/*',route=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol) && ![web,base].includes(url.origin))return route.abort();return route.continue();});
 await ctx.addInitScript(({token})=>{localStorage.setItem('token',token);localStorage.setItem('v6_locale','zh-CN');}, {token:tokens[0]});
 const page=await ctx.newPage(),events=[],pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));page.on('console',m=>{if(m.type()==='error')pageErrors.push(m.text())});page.on('response',async res=>{if(res.url().startsWith(web) && new URL(res.url()).pathname.startsWith('/api/')){let v;try{v=await res.json()}catch{}events.push({url:new URL(res.url()).pathname,http:res.status(),code:v?.code});}});
 await page.goto(web+'/#/pages/warehouse/pickOrder?prize_id='+prizeIds[20],{waitUntil:'networkidle'});
 const initialBody=await page.locator('body').innerText();
 const submit=page.locator('.submit-btn button');let clicked=false;
 if(await submit.count()){await submit.click();clicked=true;await pause(800);}
 await page.screenshot({path:path.join(out,'pickup-current-build.png'),fullPage:true});
 const bodyText=await page.locator('body').innerText();
 observations.push({name:'Real browser pickup current build',clicked,bodyText,events,pageErrors});
 check('Current H5 pickup displays existing synthetic address',addresses.code===200 && Array.isArray(addresses.data) && addresses.data.some(x=>x.id===addressId) && initialBody.includes('Codex synthetic recipient'),{fixtureAddressId:addressId,clicked,bodyText,events});
 check('Current H5 pickup reaches actual submission after click',clicked && events.some(x=>x.url==='/api/order/apply_deliver'),{clicked,events,note:'No API error alone is insufficient; the real submission must occur.'});
 const newest=db.prepare('SELECT status FROM prize_record WHERE id=?').get(prizeIds[20]);
 check('Current pickup actually reserves selected prize',newest.status===2 && bodyText.includes('仓库'),{prizeId:prizeIds[20],status:newest.status,finalUrl:page.url(),bodyText});
 await page.goto(web+'/#/pages/warehouse/pickOrder?prize_id='+prizeIds[0],{waitUntil:'networkidle'});
 await page.screenshot({path:path.join(out,'pickup-older-than-first20.png'),fullPage:true});
 const oldBody=await page.locator('body').innerText();
 check('Pickup can load owned selected prize outside first20',oldBody.includes('Codex selected pickup prize 0'),{prizeId:prizeIds[0],body:oldBody});
 await ctx.close();
})().catch(e=>{check('Independent harness finished',false,{error:e.message});}).finally(async()=>{
 if(browser)await browser.close();
 for(const {child} of children.reverse()){if(child.exitCode===null && child.signalCode===null)await new Promise(r=>{child.once('exit',r);child.kill();});}
 db.close();for(const fd of fds)fs.closeSync(fd);
 const result={run_id:state.run_id,scope:'Fresh isolated synthetic HTTP/service tests and current H5 build browser; not all 49-parent acceptance',passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,checks,observations,cleanup:children.map(({child,label})=>({label,pid:child.pid,stopped:child.exitCode!==null || child.signalCode!==null}))};
 fs.writeFileSync(path.join(out,'independent-checks.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({passed:result.passed,failed:result.failed,cleanup:result.cleanup}));process.exitCode=result.failed?1:0;
});
