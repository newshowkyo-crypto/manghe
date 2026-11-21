from pathlib import Path
import json,re,shutil,os
r=Path(__file__).resolve().parents[1]
active=json.loads((r/'docs/catpaw-r13-package/ACTIVE_RUN.json').read_text(encoding='utf-8'))
out=Path(active['evidence_dir'])
items=json.loads((r/'docs/evidence/r13-20261109-103231/write-test-inventory.json').read_text(encoding='utf-8'))
changed=[]
for item in items:
 p=r/item['file']
 if p.name.startswith('r13-') or p.name=='test-seed.js':continue
 text=p.read_text(encoding='utf-8')
 if 'const r13TestContext =' in text:continue
 backup=out/'source-before'/item['file'];backup.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,backup)
 api=bool(re.search(r"require\(['\"](?:node:)?http['\"]\)|\bfetch\(|\bAPI_(?:URL|BASE)\b",text))
 prefix="const r13TestContext = require('../lib/test-config').getWriteContext({api:"+str(api).lower()+"});\n"
 prefix+="const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());\nrequire('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});\n"
 if text.startswith('#!'):
  a=text.index('\n')+1;text=text[:a]+prefix+text[a:]
 else:text=prefix+text
 replacements={'DB_PATH':'r13TestContext.dbPath','RUN_ID':'r13TestContext.runId','EVIDENCE_DIR':'r13ScriptEvidenceDir','evidenceDir':'r13ScriptEvidenceDir'}
 if api:
  for name in ['API_BASE','API_URL','BASE_URL','API_BASE_URL']:replacements[name]='r13TestContext.apiUrl'
 for name,value in replacements.items():
  text=re.sub(r'\bconst\s+'+name+r'\s*=\s*[^;]+;',lambda m:f'const {name} = {value};',text)
 # Static report writers must not overwrite historical root evidence.
 for name in ['reportPath','REPORT_PATH']:
  pattern=r'\bconst\s+'+name+r'\s*=\s*([^;]+);'
  def report(m):
   ext='.md' if '.md' in m.group(1) else '.json'
   return f"const {name} = require('node:path').join(r13ScriptEvidenceDir,'{p.stem}{ext}');"
  text=re.sub(pattern,report,text)
 # Refactor the initial legacy normal login only; negative login cases are left intact.
 normal=re.search(r"const\s+login(?:Res|Response)?\s*=\s*await\s+request\([^\n]+?\{\s*account:\s*'[^']+',\s*password:\s*'[^']+'\s*\}",text)
 actors=False
 if normal:
  a,b=normal.span();fragment=normal.group(0)
  fragment=re.sub(r"\{\s*account:\s*'[^']+',\s*password:\s*'[^']+'\s*\}","{account:r13Actors.primary.account,password:r13Actors.primary.password}",fragment)
  text=text[:a]+fragment+text[b:];actors=True
 if p.name in ['r11-verify-admin-93.cjs','r12-verify-admin-93.cjs']:
  for name,index in [('admin',0),('editor',2),('viewer',3)]:
   text=re.sub(r"\{\s*username:\s*'"+name+r"',\s*password:\s*'[^']+'\s*\}",f'{{username:r13Actors.admins[{index}].username,password:r13Actors.admins[{index}].password}}',text)
  actors=True
 if actors:
  text=text.replace(prefix,prefix+"const r13Actors = require('../lib/fixture-actors').createActors();\n",1)
 p.write_text(text,encoding='utf-8')
 changed.append({'file':item['file'],'api_identity_preflight':api,'database_and_run_preflight':True,'artifact_output_isolated':True,'initial_normal_login_uses_fresh_actors':actors,'business_status':'NOT_EXECUTED_BY_THIS_REFACTOR'})
(out/'legacy-guard-refactor.json').write_text(json.dumps({'count':len(changed),'files':changed},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'guarded':len(changed),'fresh_login_refactors':sum(x['initial_normal_login_uses_fresh_actors'] for x in changed),'scope':'Configuration and identity protection, not business acceptance'}))
