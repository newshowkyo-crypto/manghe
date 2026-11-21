"""Validate immutable scope, evidence references and completion gates. Never proves product correctness."""
from pathlib import Path
from collections import Counter
import argparse,json,hashlib,sys,re
here=Path(__file__).resolve().parent;root=here.parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--completion',action='store_true');args=parser.parse_args()
def read(p):return json.loads(p.read_text('utf-8-sig'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def require(ok,message):
 if not ok:raise ValueError(message)
def evidence(item):
 files=item.get('evidence_current');require(isinstance(files,list) and bool(files),'Missing evidence array: '+item['id'])
 for name in files:
  require(isinstance(name,str) and bool(name.strip()),'Invalid evidence path: '+item['id'])
  p=Path(name);p=p if p.is_absolute() else root/p
  require(p.is_file() and p.stat().st_size>0,'Missing evidence: '+str(p))
 require(bool(item.get('command_current')) and item.get('exit_code_current')==0 and bool(item.get('actual_current')),'Missing actual command/result: '+item['id'])
 command=item.get('command_current','').strip()
 require(not re.search(r'(^see\b|参见|见.{0,12}报告|verified as part)',command,re.I),'Summary reference is not an executed command: '+item['id'])
 require(not re.search(r'(verified as part|verification passed$)',item.get('actual_current',''),re.I),'Generic actual result is not evidence: '+item['id'])
 rows=item.get('assertions');require(isinstance(rows,list) and bool(rows),'Missing assertions: '+item['id'])
 for a in rows:
  require(isinstance(a,dict),'Invalid assertion')
  require(not re.fullmatch(r'(completion|r\d+ local verification|verification)',str(a.get('name','')).strip(),re.I),'Self-certifying assertion name: '+item['id'])
  for k in ['expected','actual']:
   value=a.get(k)
   require(not (isinstance(value,str) and value.strip().lower() in {'pass','passed','closed','satisfied','complete','completed','ok'}),'Self-certifying expected/actual: '+item['id'])
 require(all(isinstance(a,dict) and a.get('name') and 'expected' in a and 'actual' in a and a.get('passed') is True for a in rows),'Unpassed/incomplete assertion: '+item['id'])
def run():
 cfg=read(here/'PACKAGE.json');baseline=read(here/'VALIDATION_BASELINE.json')
 for name,h in read(here/'FROZEN_REFERENCE_HASHES.json').items():require(sha(here/name)==h,'Frozen original reference changed: '+name)
 live=root/cfg['live_package'];require(sha(live/'TASK_BASELINE_LOCK.json')==baseline['live_lock_sha256'],'Live original lock changed')
 require(sha(live/'PACKAGE_BASELINE.json')==baseline['live_baseline_sha256'],'Live original baseline changed')
 raw=read(live/'TASKS.json');tasks=raw if isinstance(raw,list) else raw['tasks'];live_by={t['id']:t for t in tasks}
 require(len(tasks)==49 and set(live_by)==set(baseline['parent_fields']),'Original49 IDs changed')
 for key,f in baseline['parent_fields'].items():
  for name,value in f.items():require(live_by[key].get(name)==value,'Original immutable field changed: '+key+'/'+name)
 live_conditions=read(live/'CONDITIONS.json')['conditions'];live_c={c['id']:c for c in live_conditions}
 require(len(live_c)==len(live_conditions),'Duplicate live condition ID')
 for key,fields in baseline['condition_fields'].items():
  require(key in live_c,'Original condition removed: '+key)
  for k,v in fields.items():require(live_c[key].get(k)==v,'Original condition changed: '+key+'/'+k)
 parents=read(here/'SCOPE_RECONCILIATION.json')['parents'];require(len(parents)==49 and {p['id'] for p in parents}==set(live_by),'Reconciliation must cover49 original parents')
 local_pending=[];parent_pending=[];seen=set()
 for p in parents:
  f=baseline['parent_fields'][p['id']];require(p['acceptance']==f['acceptance'] and p.get('trace')==f['trace'],'Reconciliation reduced original acceptance: '+p['id'])
  for c in p['conditions']:
   require(c['id'] not in seen,'Duplicate reconciliation condition');seen.add(c['id'])
   require(c['id'] in live_c,'Unknown condition: '+c['id'])
   require(c['parent']==p['id'],'Condition under wrong parent')
   for k in ['parent','scope','condition']:require(c[k]==live_c[c['id']][k],'Condition scope/meaning mismatch: '+c['id'])
   if c['scope']=='LOCAL':
    require(c['review_status'] in ['UNRECONCILED','UNRESOLVED','SATISFIED'],'Invalid local review status')
    if c['review_status']=='SATISFIED':evidence(c)
    else:local_pending.append(c['id'])
   elif c['scope']=='INDEPENDENT':require(c['review_status']=='CODEX_ONLY','J04 cannot be implementation PASS')
   elif c['scope']=='EXTERNAL':require(c['review_status']=='EXTERNAL_PENDING','Keep external groups separate')
  if p['id']=='J04':require(p['review_status']=='CODEX_ONLY','J04 parent cannot be implementation PASS')
  elif p['id'] in cfg['external_groups']:require(p['review_status']=='EXTERNAL_PENDING','External parent classification changed')
  else:
   require(p['review_status'] in ['UNRECONCILED','UNRESOLVED','LOCAL_COMPLETE','LOCAL_COMPLETE_EXTERNAL_PENDING'],'Invalid parent review status')
   own_pending=[c['id'] for c in p['conditions'] if c['scope']=='LOCAL' and c['review_status']!='SATISFIED']
   if p['review_status'].startswith('LOCAL_COMPLETE'):require(not own_pending,'Parent complete over unfinished conditions: '+p['id'])
   if not p['review_status'].startswith('LOCAL_COMPLETE'):parent_pending.append(p['id'])
 require(seen==set(live_c),'All original and newly appended live conditions must be reconciled')
 issues=read(here/'ISSUE_CLOSURES.json')['issues'];ib={i['id']:i for i in issues}
 require(len(ib)==len(issues) and set(ib)==set(baseline['issue_subconditions']),'Seven review issues removed/duplicated')
 issue_pending=[]
 for key,expected in baseline['issue_subconditions'].items():
  issue=ib[key];rows=issue['subconditions'];by={c['id']:c for c in rows};require(len(by)==len(rows) and set(by)>=set(expected),'Issue subconditions removed/duplicated: '+key)
  for cid,meaning in expected.items():require(by[cid]['condition']==meaning,'Issue acceptance reduced: '+cid)
  for c in rows:
   require(c['status'] in ['UNRECONCILED','UNRESOLVED','SATISFIED'],'Invalid subcondition status')
   if c['status']=='SATISFIED':evidence(c)
   else:issue_pending.append(c['id'])
  require(issue['status'] in ['OPEN','IN_PROGRESS','CLOSED'],'Invalid issue status')
  if issue['status']=='CLOSED':require(all(c['status']=='SATISFIED' for c in rows),'Issue closed over pending conditions: '+key)
  elif args.completion:raise ValueError('Review issue still open: '+key)
 comparison=read(here/'PUBLIC_COMPARISON_RECONCILIATION.json')['items'];require(len(comparison)==12 and {i['id'] for i in comparison}==set(baseline['public_ids']),'Original12 public comparisons changed')
 comparison_pending=[]
 for i in comparison:
  require(i['status'] in ['UNRECONCILED','UNRESOLVED','SATISFIED','LOCAL_COMPLETE_EXTERNAL_PENDING','SCOPE_EXCLUDED_WITH_EVIDENCE'],'Invalid public comparison status')
  if i['status'] in ['SATISFIED','LOCAL_COMPLETE_EXTERNAL_PENDING','SCOPE_EXCLUDED_WITH_EVIDENCE']:evidence(i)
  else:comparison_pending.append(i['id'])
  if i['status']=='LOCAL_COMPLETE_EXTERNAL_PENDING':require(i.get('external_group') in cfg['external_groups'],'Unknown external group')
  if i['status']=='SCOPE_EXCLUDED_WITH_EVIDENCE':require(bool(i.get('decision_reason')),'Scope exclusion needs reason')
 rows=read(here/'ROW_COVERAGE.json')['rows'];rb={x['id']:x for x in rows}
 require(len(rows)==170 and len(rb)==170 and set(rb)==set(baseline['row_identities']),'All original67/93/10 row identities must remain')
 row_pending=[];row_cases_pending=0
 for rid,identity in baseline['row_identities'].items():
  row=rb[rid]
  require(row['catalog']==identity['catalog'] and row['original_identity']==identity['original_identity'],'Original row identity changed: '+rid)
  cases=row['cases'];cb={c['case']:c for c in cases}
  require(len(cb)==len(cases) and set(cb)>=set(identity['cases']),'Required original row cases deleted: '+rid)
  require(row['review_status'] in ['UNRECONCILED','UNRESOLVED','SATISFIED'],'Invalid row status')
  pending=False
  for c in cases:
   require(c['id']==rid+'/'+c['case'],'Original row case ID changed')
   require(c['status'] in ['UNRECONCILED','UNRESOLVED','SATISFIED','NOT_APPLICABLE_WITH_EVIDENCE'],'Invalid row case status')
   if c['status'] in ['SATISFIED','NOT_APPLICABLE_WITH_EVIDENCE']:
    evidence(c)
    if c['status']=='NOT_APPLICABLE_WITH_EVIDENCE':
     require(c['case'] not in ['normal','normal_rules_source','browser_navigation','browser_api_asset_result'],'Normal/browser behavior cannot be NA: '+c['id'])
     require(bool(c.get('reason')),'NA needs concrete source-backed reason: '+c['id'])
   else:pending=True;row_cases_pending+=1
  if row['catalog']=='ADMIN_93.md':
   roles=row['roles'];require(len(roles)==4 and {a['role'] for a in roles}=={'superadmin','admin','editor','viewer'},'Four independent role categories required: '+rid)
   for a in roles:
    require(a['status'] in ['UNRECONCILED','UNRESOLVED','SATISFIED'],'Roles cannot be blanket NA')
    if a['status']=='SATISFIED':evidence({**a,'id':rid+'/'+a['role']})
    else:pending=True
  if row['review_status']=='SATISFIED':
   require(all(x in live_c for x in row.get('required_original_conditions',[])),'Unknown original condition link: '+rid)
   require(not pending and row.get('actual_view') and row.get('entity_fixture') and row.get('required_original_conditions'),'Row complete without actual entity/conditions/cases: '+rid)
  else:pending=True
  if pending:row_pending.append(rid)
 summary={'original_parents':49,'rows_pending':len(row_pending),'row_cases_pending':row_cases_pending,'local_parent_reviews_pending':len(parent_pending),'local_original_conditions_pending':len(local_pending),'additional_issue_subconditions_pending':len(issue_pending),'public_comparisons_pending':len(comparison_pending),'scope':'Structure/evidence references and closure gates only, NOT product/independent acceptance'}
 print(json.dumps(summary,ensure_ascii=False))
 if args.completion:
  require(not local_pending and not parent_pending and not issue_pending and not comparison_pending and not row_pending,'Local original/review/comparison conditions remain unfinished')
  active=read(live/'CURRENT_RUN.json');require(active['run_id'] not in cfg['existing_run_ids_at_package_creation'],'No new implementation run prepared; old evidence is read-only')
  require(active['status'] in ['PREPARED','RUNNING','REGRESSION_COMPLETED','REGRESSION_FAILED','FRESH_RUN_REQUIRED'],'Unknown run status')
  for name in ['FINAL_DELIVERY_REPORT.md','UI_COMPARISON_REPORT.md','UX_FLOW_REPORT.md','CODE_OPTIMIZATION_REPORT.md','I18N_COVERAGE_REPORT.md','ASSET_COLLECTION_REPORT.md','EVIDENCE_INDEX.json','KNOWN_DIFFERENCES.md','EXTERNAL_CONDITIONS.md','PROCESS_CLEANUP.json']:
   require((here/name).is_file() and (here/name).stat().st_size>0,'Missing final deliverable: '+name)
  cleanup=read(here/'PROCESS_CLEANUP.json');require(cleanup.get('run_id')==active['run_id'] and cleanup.get('unknown_processes_stopped') is False and cleanup.get('all_owned_processes_stopped') is True,'Final cleanup not verified for this run')
  for name in ['MATRIX_49_67_93_10.md','MATRIX_12_COMPARISONS.md']:
   require((here/name).is_file() and (here/name).stat().st_size>0,'Missing complete matrix: '+name)
  print('Completion structure gate passed; actual product correctness and independent audit still required.')
try:run()
except (ValueError,KeyError,OSError,TypeError) as e:
 print('FAIL: '+str(e),file=sys.stderr);sys.exit(1)
