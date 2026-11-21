"""Structure/immutable inputs/evidence gates only; never declares product correctness."""
from pathlib import Path
from collections import Counter
import argparse,hashlib,json,re
here=Path(__file__).resolve().parent;root=here.parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--completion',action='store_true');args=parser.parse_args()
read=lambda name:json.loads((here/name).read_text('utf-8-sig'))
baseline=read('PACKAGE_BASELINE.json');tasks=read('TASKS.json')['tasks'];lock=read('TASK_BASELINE_LOCK.json')
for name,expected in read('IMMUTABLE_INPUTS.json').items():assert hashlib.sha256((here/name).read_bytes()).hexdigest()==expected,'Frozen input changed: '+name
assert len(tasks)==49 and {t['id'] for t in tasks}==set(baseline['immutable'])==set(lock),'Original task IDs/count changed'
valid={'TODO','IN_PROGRESS','SELF_TEST_PASS','FAIL','BLOCKED','DEPENDENCY_REVIEW','CODEX_ONLY','STATIC_VERIFIED','PARTIAL'}
def evidence(obj):
 files=obj.get('evidence_current');assert isinstance(files,list) and files,'PASS missing evidence array: '+obj['id']
 for name in files:
  assert isinstance(name,str) and name.strip(),'Invalid evidence path'
  path=Path(name);path=path if path.is_absolute() else root/path
  assert path.is_file() and path.stat().st_size>0,'Missing evidence: '+name
 assert obj.get('command_current') and obj.get('actual_current') and obj.get('exit_code_current')==0,'PASS missing actual command/result: '+obj['id']
for task in tasks:
 for key in ['acceptance','trace','independent_status']:assert task.get(key)==baseline['immutable'][task['id']][key],f'{task["id"]} immutable {key} changed'
 assert task['self_status_current'] in valid
 if task['self_status_current']=='SELF_TEST_PASS':evidence(task)
 if task['self_status_current']=='BLOCKED':assert task['id'].startswith('X'),'Do not reclassify local unfinished work as external BLOCKED'
catalog=read('SCOPE_CATALOG.json')
for name,settings in catalog.items():
 rows=[line.split('|')[1:-1] for line in (here/name).read_text('utf8').splitlines() if line.startswith('| '+settings['prefix'])]
 actual=[[cell.strip() for cell in row[:settings['frozen_columns']]] for row in rows]
 assert actual==settings['original_rows'],'Original scope identity/denominator changed: '+name
conditions=read('CONDITIONS.json')['conditions'];original_conditions=read('CONDITION_IDS.json')
assert len({c['id'] for c in conditions})==len(conditions),'Duplicate child ID'
byid={c['id']:c for c in conditions}
for key,value in original_conditions.items():assert key in byid and byid[key]['parent']==value['parent'] and byid[key]['scope']==value['scope'],'Original child deleted/reclassified: '+key
for child in conditions:
 assert child['parent'] in baseline['immutable'] and child['scope'] in ['LOCAL','EXTERNAL','INDEPENDENT']
 if child['status']=='SELF_TEST_PASS':evidence(child)
 if child['scope']=='EXTERNAL':assert child['parent'].startswith('X') or child.get('external_group') in ['X01','X02','X03'],'Precise external group required'
for task in tasks:
 owned=[c for c in conditions if c['parent']==task['id']]
 assert owned,'Parent lost all conditions: '+task['id']
 if task['self_status_current']=='SELF_TEST_PASS':assert all(c['status']=='SELF_TEST_PASS' for c in owned),'Parent signed over incomplete children: '+task['id']
comparisons=read('PUBLIC_COMPARISON_SUBTASKS.json')['items'];assert len(comparisons)==12
for item in comparisons:
 if item['status']=='SCOPE_EXCLUDED_WITH_EVIDENCE':
  assert item.get('decision_reason') and item.get('decision_evidence'),'Scope exclusion needs source-backed reason: '+item['id']
  for name in item['decision_evidence']:
   target=root/name;assert target.is_file() and target.stat().st_size>0,'Scope decision evidence missing'
 elif item['status'] in ['SELF_TEST_PASS','LOCAL_COMPLETE_EXTERNAL_PENDING']:
  evidence(item)
  if item['status']=='LOCAL_COMPLETE_EXTERNAL_PENDING':assert item.get('external_group') in ['X01','X02','X03']
todo33=read('ORIGINAL_TODO33.json');assert len(todo33['items'])==33
assert {x['id'] for x in todo33['items']}=={t['id'] for t in tasks if t.get('submitted_self_test',{}).get('self_status_current')=='TODO'},'Original 33 TODO scope lost'
pending=[c['id'] for c in conditions if c['scope']=='LOCAL' and c['status']!='SELF_TEST_PASS']
scope_pending=[c['id'] for c in comparisons if c['status'] not in ['SELF_TEST_PASS','SCOPE_EXCLUDED_WITH_EVIDENCE','LOCAL_COMPLETE_EXTERNAL_PENDING']]
counts=dict(Counter(t['self_status_current'] for t in tasks))
result={'total':49,'counts':counts,'local_parent_count':45,'unclosed_local_parents':[t['id'] for t in tasks if t['id'] not in ['J04','X01','X02','X03'] and t['self_status_current']!='SELF_TEST_PASS'],'pending_local_children':len(pending),'public_comparison_pending':scope_pending,'scope':'Structure/evidence references only; not a product test or independent approval'}
(here/'SELF_STATUS_SUMMARY.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps(result,ensure_ascii=True))
if args.completion:
 assert not pending,'Unfinished local conditions: '+','.join(pending)
 assert not scope_pending,'Public comparison requires local completion or documented scope decisions'
 issues=read('AUDIT_CLOSURES.json')['issues'];expected=read('REVIEW_ISSUE_IDS.json')
 assert {x['id'] for x in issues}>=set(expected),'Independent counterexample removed'
 assert all(x['status']=='CLOSED' for x in issues),'Independent counterexamples remain open'
 for issue in issues:evidence(issue)
 assert (here/'FINAL_DELIVERY_REPORT.md').is_file(),'Final report missing'
