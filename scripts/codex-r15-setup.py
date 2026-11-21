from pathlib import Path
import json,zipfile,datetime,uuid,hashlib,sqlite3,socket
r=Path(__file__).resolve().parents[1];p=r/'docs/catpaw-r15-package'
assert not p.exists(),'Do not overwrite existing R15'
with zipfile.ZipFile(r/'docs/catpaw-r14-package.zip') as z:
 for item in z.namelist():
  name=Path(item).relative_to('catpaw-r14-package');target=p/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(z.read(item))
submitted=r/'docs/catpaw-r14-package'
for name in ['TASKS.json','CONDITIONS.json','PUBLIC_COMPARISON_SUBTASKS.json','FINAL_DELIVERY_REPORT.md']:(p/('submitted-R14-'+name)).write_bytes((submitted/name).read_bytes())
run='codex-r15-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
out=r/'docs/evidence'/run;out.mkdir()
source=r/'docs/evidence/r14-20261109T105936Z-c3defa/runtime.db';target=out/'runtime.db';sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
before=sha(source)
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as a,sqlite3.connect(target) as b:a.backup(b);assert b.execute('pragma integrity_check').fetchone()[0]=='ok'
assert before==sha(source)
cfg=r/'config/ports.json';profiles=json.loads(cfg.read_text('utf8'));sockets=[]
for n in range(20):
 group={'api':3550+n*10,'h5':5623+n*10,'admin':5624+n*10}
 if set(group.values()) & {x for entry in profiles.values() for x in entry.values()}:continue
 try:
  for port in group.values():s=socket.socket();sockets.append(s);s.bind(('127.0.0.1',port));s.listen()
  break
 except OSError:
  for s in sockets:s.close()
  sockets=[]
else:raise RuntimeError('No free group')
profiles['codex_r15']=group;cfg.write_text(json.dumps(profiles,indent=2)+'\n',encoding='utf8')
for s in sockets:s.close()
boot={'run_id':run,'source':str(source),'source_sha256_before':before,'source_sha256_after_backup':sha(source),'destination':str(target),'destination_sha256_initial':sha(target),'consistent_backup':True,'profile':'codex_r15','ports':group,'purpose':'Independent Codex local-only audit'}
(out/'bootstrap.json').write_text(json.dumps(boot,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
state={'status':'PREPARED','run_id':run,'database':str(target),'evidence_dir':str(out),'profile':'codex_r15','ports':group,'created_by':'Codex independent audit'}
(p/'CURRENT_RUN.json').write_text(json.dumps(state,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
(r/'docs/CURRENT_EXECUTION_PACKAGE.json').write_text(json.dumps({'package_dir':'docs/catpaw-r15-package','enforce_fresh_test_run':True},indent=2)+'\n',encoding='utf8')
(out/'submitted-conditions.json').write_bytes((submitted/'CONDITIONS.json').read_bytes())
print(json.dumps(state,ensure_ascii=True))
