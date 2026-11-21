const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),{getWriteContext,MAIN_DB_PATH}=require('../src/api/lib/test-config');
const context=getWriteContext({api:false});
const inventoryPath=process.env.R13_GUARD_INVENTORY || path.join(root,'docs/evidence/r13-20261109-103231/write-test-inventory.json');
if(process.env.R13_GUARD_INVENTORY && path.dirname(fs.realpathSync(inventoryPath))!==context.evidenceDir)throw Error('Additional inventory must belong to current run');
const inventory=JSON.parse(fs.readFileSync(inventoryPath,'utf8'));
const syntax=[];
for(const item of inventory){const r=spawnSync(process.execPath,['--check',path.join(root,item.file)],{encoding:'utf8',windowsHide:true});syntax.push({file:item.file,pass:r.status===0});}
if(syntax.some(r=>!r.pass))throw Error('Syntax errors must be fixed before guard tests');
const results=[];
for(const item of inventory){
 for(const mode of ['missing_configuration','main_database','relative_database']){
  const env={...process.env,DB_PATH:'',TEST_API_URL:'',RUN_ID:'',FIXTURE_PROBE_SECRET:'',SRC_DB:'',DST_DB:''};
  let expected='DB_PATH environment variable is required';
  if(mode==='main_database'){env.DB_PATH=MAIN_DB_PATH;env.RUN_ID=context.runId;env.TEST_API_URL='http://127.0.0.1:3440';expected='Refusing to use main database';}
  if(mode==='relative_database'){env.DB_PATH=path.relative(root,context.dbPath);env.RUN_ID=context.runId;env.TEST_API_URL='http://127.0.0.1:3440';expected='absolute DB_PATH';}
  const result=spawnSync(process.execPath,[path.join(root,item.file)],{cwd:root,env,encoding:'utf8',timeout:5000,windowsHide:true});
  results.push({file:item.file,mode,pass:result.status!==0 && result.stderr?.includes(expected),exit:result.status,stdoutBytes:Buffer.byteLength(result.stdout || ''),error_sha256:crypto.createHash('sha256').update(result.stderr || '').digest('hex')});
 }
}
const report={run_id:context.runId,scope:'Fail-before-write safety only; does not validate legacy business assertions',scripts:inventory.length,passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,results};
const filename='legacy-negative-guards-'+Date.now()+'.json';
fs.writeFileSync(path.join(context.evidenceDir,filename),JSON.stringify(report,null,2));
fs.writeFileSync(path.join(context.evidenceDir,'legacy-negative-guards-latest.json'),JSON.stringify({file:filename,passed:report.passed,failed:report.failed},null,2));
console.log(JSON.stringify({scripts:report.scripts,passed:report.passed,failed:report.failed,failedCases:results.filter(r=>!r.pass).map(r=>({file:r.file,mode:r.mode,exit:r.exit}))}));
if(report.failed)process.exitCode=1;
