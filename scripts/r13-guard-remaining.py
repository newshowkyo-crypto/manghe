from pathlib import Path
import json,re,shutil
r=Path(__file__).resolve().parents[1];active=json.loads((r/'docs/catpaw-r13-package/ACTIVE_RUN.json').read_text('utf8'));out=r/'docs/evidence'/active['run_id']
names=['idempotency-fault-test.js','probability-audit.js','probability-distribution.js','fix-image-paths.js','fix-image-paths-v2.js','ensure-columns.js','upsert-odds-all.js','seed-empty-tables.js','evaluate-mysql-migration.cjs']
updated=[]
for name in names:
 p=r/'src/api/scripts'/name;s=p.read_text('utf8')
 if 'const r13TestContext =' in s:continue
 dest=out/'source-before-more-guards'/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest)
 # These historical .js files mixed ESM imports with CommonJS/__dirname.
 for module,variable in [('fs','fs'),('path','path'),('better-sqlite3','Database')]:
  s=re.sub(r"import "+variable+r" from ['\"]"+re.escape(module)+r"['\"];",f"const {variable}=require('{module}');",s)
 s=re.sub(r"import \{ createRequire \} from ['\"]module['\"];\s*",'',s)
 s=re.sub(r"import \{ pathToFileURL \} from ['\"]url['\"];\s*",'',s)
 s=re.sub(r"const require = createRequire\([^;]+;\s*",'',s)
 api=name in ['idempotency-fault-test.js','probability-audit.js']
 prefix="const r13TestContext = require('../lib/test-config').getWriteContext({api:"+str(api).lower()+"});\n"
 prefix+="const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());\nrequire('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});\n"
 if s.startswith('#!'):
  k=s.index('\n')+1;s=s[:k]+prefix+s[k:]
 else:s=prefix+s
 for variable in ['DB_PATH','dbPath','DB']:
  s=re.sub(r'\bconst\s+'+variable+r'\s*=\s*[^;]+;',f'const {variable}=r13TestContext.dbPath;',s)
 s=s.replace('new Database(process.env.DB_PATH || getTestDbPath())','new Database(r13TestContext.dbPath)')
 for variable in ['BASE_URL','API_URL','API_BASE']:
  s=re.sub(r'\bconst\s+'+variable+r'\s*=\s*[^;]+;',f'const {variable}=r13TestContext.apiUrl;',s)
 s=re.sub(r'\bconst OUTPUT_DIR\s*=\s*[^;]+;', 'const OUTPUT_DIR=r13ScriptEvidenceDir;',s)
 if name=='seed-empty-tables.js':
  s=s.replace('const dbPath=r13TestContext.dbPath;',"if(dbArgIdx>=0 && require('node:path').resolve(args[dbArgIdx+1])!==r13TestContext.dbPath)throw Error('Explicit --db does not match DB_PATH');\nconst dbPath=r13TestContext.dbPath;")
 p.write_text(s,encoding='utf8');updated.append({'file':p.relative_to(r).as_posix(),'api_identity_preflight':api,'business_acceptance':'NOT_EXECUTED; old assertions/actors still require review'})
(out/'additional-legacy-guards.json').write_text(json.dumps(updated,indent=2)+'\n',encoding='utf8')
# Preserve old runners as source evidence; use the current owned harness instead of copying/cleaning fixed DBs.
runner='''const {spawn}=require('node:child_process');
require('../lib/test-config').getWriteContext({api:false});
require('../lib/test-config').getApiUrl(true);
const child=spawn(process.execPath,[require('node:path').join(__dirname,'r13-verify-shop.cjs')],{cwd:require('node:path').resolve(__dirname,'../../..'),env:{...process.env,R13_WITHDRAWAL:'1'},stdio:'inherit',windowsHide:true});
child.on('exit',(code)=>{process.exitCode=code===0?0:1;});
child.on('error',()=>{process.exitCode=1;});
'''
p=r/'src/api/scripts/run-tests-isolated.js';dest=out/'source-before-more-guards'/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
p.write_text(runner,encoding='utf8')
p=r/'scripts/r13-local-suite.cjs';dest=out/'source-before-more-guards'/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
p.write_text("// Owned harness handles port/DB/fixture identity before any write.\nif(process.argv[2]!=='r12-verify-b05-withdrawal-tx.cjs')throw Error('Script not reviewed for this runner');\nrequire('../src/api/lib/test-config').getWriteContext({api:false});\nprocess.env.R13_WITHDRAWAL='1';\nrequire('../src/api/scripts/r13-verify-shop.cjs');\n",encoding='utf8')
# Freeze the old progress implementation: no future invocation may overwrite run-1 evidence.
p=r/'scripts/r13-progress.py';dest=out/'source-before-more-guards'/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
p.write_text("from pathlib import Path\nimport runpy\nrunpy.run_path(str(Path(__file__).with_name('r13-update-progress.py')),run_name='__main__')\n",encoding='utf8')
print(json.dumps({'new_guards':len(updated),'runners_updated':2,'old_progress_frozen':True}))
