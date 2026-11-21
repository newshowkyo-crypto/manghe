"""Verify this handoff's tooling and honest incomplete gate, not the application's completion."""
from pathlib import Path
import datetime,hashlib,json,os,subprocess
here=Path(__file__).resolve().parent;root=here.parents[1]
python='D:/dev-tools/Python311/python.exe';node='C:/Users/Administrator/AppData/Local/hermes/node/node.exe'
def call(command,env=None):return subprocess.run(command,cwd=root,env=env,text=True,encoding='utf-8',errors='replace',capture_output=True)
checks=[]
structure=call([python,str(here/'validate_package.py')]);checks.append({'name':'49/33/67/93/10, immutable baselines and evidence structure','pass':structure.returncode==0,'exit':structure.returncode})
completion=call([python,str(here/'validate_package.py'),'--completion']);checks.append({'name':'Unfinished local conditions cannot claim completion','pass':completion.returncode!=0 and 'Unfinished local conditions' in completion.stderr,'exit':completion.returncode,'expected_exit_nonzero':True})
preflight=call([python,str(here/'prepare_run.py'),'--preflight-only']);checks.append({'name':'Read-only backup/port preparation preflight','pass':preflight.returncode==0,'exit':preflight.returncode})
for file in here.glob('*.py'):
 try:compile(file.read_text('utf8'),str(file),'exec');ok=True
 except SyntaxError:ok=False
 checks.append({'name':'Python syntax '+file.name,'pass':ok})
reference=json.loads((here/'SOURCE_REFERENCE.json').read_text('utf8'));current=json.loads((here/'CURRENT_RUN.json').read_text('utf-8-sig'))
for name,target in [('frozen backup source',reference['database']),('completed R15 tool-check fixture',current['database'])]:
 env={**os.environ,'DB_PATH':target,'RUN_ID':Path(target).parent.name}
 r=call([node,'-e',"require('./src/api/lib/test-config').getWriteContext({api:false})"],env)
 checks.append({'name':name+' is refused for new test writes','pass':r.returncode!=0 and 'read-only' in r.stderr,'exit':r.returncode})
hash_ok=hashlib.sha256(Path(reference['database']).read_bytes()).hexdigest()==reference['sha256']
checks.append({'name':'Frozen source DB hash unchanged after preparation and tool checks','pass':hash_ok})
attempt=sorted(Path(current['evidence_dir']).glob('shop-attempt-*'))[-1]
result=json.loads((attempt/'shop-summary.json').read_text('utf8'));cleanup=json.loads((attempt/'shop-cleanup.json').read_text('utf8'))
checks.append({'name':'Actual new profile/core integration and owned-process cleanup','pass':result['failed']==0 and cleanup['allOwnProcessesStopped'] and cleanup['browserClosed'] and not cleanup['userProcessesTouched'],'checks':result['passed'],'evidence':(attempt/'shop-summary.json').relative_to(root).as_posix()})
report={'created_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Tooling correctness and truthful unfinished gate; NOT full product or independent acceptance','passed':sum(c['pass'] for c in checks),'failed':sum(not c['pass'] for c in checks),'checks':checks}
(here/'PACKAGE_SELF_CHECK.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps({'passed':report['passed'],'failed':report['failed'],'product_completion_claimed':False}));raise SystemExit(1 if report['failed'] else 0)
