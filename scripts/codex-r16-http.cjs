const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),state=JSON.parse(fs.readFileSync(path.join(root,'docs/codex-audit-r16-context/CURRENT_RUN.json'),'utf8'));
Object.assign(process.env,{DB_PATH:state.database,RUN_ID:state.run_id,V6_PROFILE:state.profile});
const actors=require('../src/api/lib/fixture-actors').createActors(),Database=require('../src/api/node_modules/better-sqlite3'),db=new Database(state.database);
const log=path.join(state.evidence_dir,'independent-http-server.log'),fd=fs.openSync(log,'w'),base='http://127.0.0.1:'+state.ports.api;
const child=spawn(process.execPath,[path.join(root,'src/api/index.js')],{cwd:path.join(root,'src/api'),env:{...process.env,PORT:String(state.ports.api),HOST:'127.0.0.1',V6_ISOLATED_TEST:'1',NODE_ENV:'test',JWT_SECRET:crypto.randomBytes(32).toString('hex'),FIXTURE_PROBE_SECRET:crypto.randomBytes(32).toString('hex')},stdio:['ignore',fd,fd],windowsHide:true});
const results=[];async function req(url,body,token){const res=await fetch(base+url,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});const text=await res.text();let value;try{value=JSON.parse(text);}catch{value={non_json:true}}return {http:res.status,code:value.code,data:value.data};}
(async()=>{
 let identity;for(let n=0;n<200;n++){if(child.exitCode!==null)throw Error('Own API exited');const line=fs.readFileSync(log,'utf8').split('\n').find(l=>l.startsWith('RUNTIME_IDENTITY '));if(line){identity=JSON.parse(line.slice(17));break;}await new Promise(r=>setTimeout(r,100));}
 if(identity?.pid!==child.pid || identity?.db_path!==fs.realpathSync(state.database) || identity?.run_id!==state.run_id)throw Error('No owned identity');
 const tokens=[];for(const m of actors.members){const r=await req('/api/auth/login',{mobile:m.mobile,password:m.password});if(!r.data?.token)throw Error('Synthetic login failed');tokens.push(r.data.token);}
 const box=db.prepare("SELECT id FROM blind_box WHERE name='R13 synthetic atomic open' ORDER BY id DESC LIMIT 1").get().id;
 const locked=await req('/api/blind_box/lock_box',{blind_box_id:box,xiang_number:1},tokens[0]);
 const before=db.prepare('SELECT balance FROM member WHERE id=?').get(actors.members[1].id).balance;
 const buy=await req('/api/order/create',{box_id:box,buy_count:1,request_id:crypto.randomUUID(),xiang_number:1},tokens[1]);
 const after=db.prepare('SELECT balance FROM member WHERE id=?').get(actors.members[1].id).balance;
 results.push({name:'Locked yfs batch does not prevent another actor order purchase',lockCode:locked.code,purchaseCode:buy.code,walletDebited:before-after,box});
 const explicitBody={box_id:box,buy_count:1,request_id:crypto.randomUUID(),play_type:'yfs',xiang_number:1};
 const explicit=await req('/api/order/create',explicitBody,tokens[0]);const changed=await req('/api/order/create',{...explicitBody,xiang_number:2},tokens[0]);results.push({name:'same yfs request ID changed box-number parameter',first:explicit.code,changed:changed.code,sameOrder:explicit.data?.order_no===changed.data?.order_no});
 const original=await req('/api/blind_box/open_wish_card?blind_box_id='+box,null,tokens[0]);results.push({name:'Original client GET wish-card contract',http:original.http,code:original.code});
 const tower=await req('/api/order/create',{box_id:box,buy_count:1,play_type:'tower',request_id:crypto.randomUUID()},tokens[0]);results.push({name:'Current PtDetails calls this tower purchase path',http:tower.http,code:tower.code});
 fs.writeFileSync(path.join(state.evidence_dir,'independent-http-counterexamples.json'),JSON.stringify({identity,scope:'Independent actual local HTTP/synthetic actors; failures are product counterexamples',results},null,2));console.log(JSON.stringify(results));
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{if(child.exitCode===null)await new Promise(r=>{child.once('exit',r);child.kill()});db.close();fs.closeSync(fd);fs.writeFileSync(path.join(state.evidence_dir,'independent-http-cleanup.json'),JSON.stringify({ownedPid:child.pid,stopped:child.exitCode!==null || child.signalCode!==null,userProcessesTouched:false},null,2));});
