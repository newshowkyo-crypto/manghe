module.exports=async({db,file,dir,primary,probeSecret,start,stop,freePort,request,check})=>{
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
 const root=path.resolve(__dirname,'../../..');
 const env={...process.env,DB_PATH:file,TEST_API_URL:primary.base,RUN_ID:path.basename(path.dirname(file)),FIXTURE_PROBE_SECRET:probeSecret,TEST_API_PID:String(primary.child.pid)};
 const code="const c=require('./src/api/lib/test-config').getWriteContext();process.stdout.write(JSON.stringify({pid:c.identity.pid,run_id:c.runId,db_path:c.dbPath}));";
 function probe(overrides={}){return spawnSync(process.execPath,['-e',code],{cwd:root,env:{...env,...overrides},encoding:'utf8',timeout:7000,windowsHide:true});}
 const positive=probe();let actual;try{actual=JSON.parse(positive.stdout);}catch{}
 check('write preflight binds actual owned service PID/run/DB',positive.status===0 && actual?.pid===primary.child.pid && actual?.db_path===fs.realpathSync(file),{exit:positive.status,identity:actual});
 const hashes=()=>Object.fromEntries(['','-wal'].map(suffix=>[suffix,fs.existsSync(file+suffix)?crypto.createHash('sha256').update(fs.readFileSync(file+suffix)).digest('hex'):null]));
 const before=hashes(),versionBefore=db.pragma('data_version',{simple:true});
 const wrongSecret=probe({FIXTURE_PROBE_SECRET:'deliberately-invalid-local-fixture-proof'});
 const wrongPid=probe({TEST_API_PID:'1'});
 const wrongRun=probe({RUN_ID:'another-run'});
 const wrongProfile=probe({V6_PROFILE:'different-profile'});
 check('write preflight refuses wrong proof/PID/run',wrongSecret.status!==0 && wrongPid.status!==0 && wrongRun.status!==0 && wrongProfile.status!==0,{exits:[wrongSecret.status,wrongPid.status,wrongRun.status,wrongProfile.status]});
 const hard=path.join(dir,'guard-hard-link.db');
 try{
  fs.linkSync(file,hard);const linked=probe({DB_PATH:hard});
  check('write preflight refuses shared hard-linked DB',linked.status!==0 && linked.stderr.includes('hard link'),{exit:linked.status});
 }finally{if(fs.existsSync(hard))fs.unlinkSync(hard);}
 const alias=path.join(dir,'guard-main-alias.db');
 try{
  const fakeMain=path.join(dir,'v6max.db');fs.writeFileSync(fakeMain,'fake'); // 负样本：同名假文件（拒绝判据是路径比对，不需要真库）
  fs.symlinkSync(fakeMain,alias,'file');const linked=probe({DB_PATH:alias});
  check('write preflight refuses main database symlink without opening it',linked.status!==0 && linked.stderr.includes('resolves to main'),{exit:linked.status});
 }finally{if(fs.existsSync(alias))fs.unlinkSync(alias);}
 const occupied=spawnSync(process.execPath,[path.join(root,'src/api/scripts/r13-verify-shop.cjs')],{cwd:root,env:{...env,R13_HARNESS_DIAGNOSTIC:'1'},encoding:'utf8',timeout:7000,windowsHide:true});
 const versionAfter=db.pragma('data_version',{simple:true});
 check('occupied API port fails before fixture DB writes or API requests',occupied.status!==0 && occupied.stderr.includes('EADDRINUSE') && versionBefore===versionAfter,{exit:occupied.status,dataVersionBefore:versionBefore,dataVersionAfter:versionAfter,dbFileAndWalHashUnchanged:JSON.stringify(before)===JSON.stringify(hashes())});
 const prod=await start(await freePort(),'production-guard',{nodeEnv:'production'});
 const identity=await fetch(prod.base+'/__fixture/identity',{headers:{'X-Fixture-Probe':probeSecret}});
 const debug=await request(prod.base,'/debug/routes');
 check('fixture identity and debug metadata absent in production',identity.status===404 && debug.http===404,{identityHttp:identity.status,debugHttp:debug.http});
 await stop(prod.child);
};
