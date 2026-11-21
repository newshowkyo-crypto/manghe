from pathlib import Path
import sqlite3,json,hashlib,datetime,shutil
r=Path(__file__).resolve().parents[1]
now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
run='r13-'+now.strftime('%Y%m%d-%H%M%S')
source=r/'docs/evidence/r13-20261109-103231/runtime.db'
out=r/'docs/evidence'/run;out.mkdir(exist_ok=False)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
before=sha(source)
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as src:
 with sqlite3.connect(out/'runtime.db') as dst:src.backup(dst)
assert sha(source)==before
for n in ['TASKS.json','TASK_BASELINE_LOCK.json','CHECKPOINT.md','TASK_MATRIX.md']:
 shutil.copyfile(r/'docs/catpaw-r13-package'/n,out/('before-'+n))
for n in ['CATPAW_LOOP_PROMPT.md','CATPAW_LOOP_PROMPT.txt']:
 shutil.copyfile(r/'docs'/n,out/('before-entry-'+n))
boot={'run_id':run,'source':str(source),'source_sha256_before':before,'source_sha256_after_backup':sha(source),'destination':str(out/'runtime.db'),'destination_sha256_initial':sha(out/'runtime.db'),'consistent_backup':True,'profile':'r13','ports':json.loads((r/'config/ports.json').read_text(encoding='utf-8'))['r13'],'created_utc':now.astimezone(datetime.timezone.utc).isoformat(),'continuation_of':'r13-20261109-103231'}
(out/'bootstrap.json').write_text(json.dumps(boot,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
(r/'docs/catpaw-r13-package/ACTIVE_RUN.json').write_text(json.dumps({'run_id':run,'evidence_dir':str(out),'database':str(out/'runtime.db')},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'run_id':run,'consistent_backup':True,'source_unchanged':True,'ports':boot['ports']},ensure_ascii=True))
