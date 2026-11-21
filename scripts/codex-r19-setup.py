from pathlib import Path
import json,datetime,sqlite3,hashlib,socket
r=Path(__file__).resolve().parents[1]; package=r/'docs/catpaw-r15-package'
submitted=json.loads((r/'docs/catpaw-r18-package/CURRENT_RUN.json').read_text('utf-8-sig'))
source=Path(submitted['database']);run='codex-r19-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
out=r/'docs/evidence'/run;out.mkdir();context=r/'docs/codex-audit-r19-context';context.mkdir(exist_ok=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
pointer=r/'docs/CURRENT_EXECUTION_PACKAGE.json';(out/'before-package-pointer.json').write_bytes(pointer.read_bytes())
before=sha(source);target=out/'runtime.db'
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as a,sqlite3.connect(target) as b:
 a.backup(b);assert b.execute('pragma integrity_check').fetchone()[0]=='ok'
assert before==sha(source)
cfg=r/'config/ports.json';cfg_bytes=cfg.read_bytes();profiles=json.loads(cfg_bytes);sockets=[]
for n in range(25):
 ports={'api':4050+n*10,'h5':6123+n*10,'admin':6124+n*10}
 if set(ports.values()) & {v for profile in profiles.values() for v in profile.values()}:continue
 try:
  for port in ports.values():
   s=socket.socket();sockets.append(s);s.bind(('127.0.0.1',port));s.listen()
  break
 except OSError:
  for s in sockets:s.close()
  sockets=[]
else:raise RuntimeError('No free full port group')
assert cfg.read_bytes()==cfg_bytes
profiles['codex_r19']=ports;cfg.write_text(json.dumps(profiles,indent=2)+'\n',encoding='utf8')
for s in sockets:s.close()
boot={'run_id':run,'source':str(source),'source_sha256_before':before,'source_sha256_after_backup':sha(source),'destination':str(target),'destination_sha256_initial':sha(target),'consistent_backup':True,'profile':'codex_r19','ports':ports,'integrity':'ok'}
(out/'bootstrap.json').write_text(json.dumps(boot,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
state={'status':'PREPARED','run_id':run,'database':str(target),'evidence_dir':str(out),'profile':'codex_r19','ports':ports}
(context/'CURRENT_RUN.json').write_text(json.dumps(state,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
pointer.write_text(json.dumps({'package_dir':'docs/codex-audit-r19-context','enforce_fresh_test_run':True})+'\n',encoding='utf8')
for name in ['TASKS.json','CONDITIONS.json','AUDIT_CLOSURES.json','TASK_BASELINE_LOCK.json','PACKAGE_BASELINE.json']:
 (out/('submitted-'+name)).write_bytes((package/name).read_bytes())
print(json.dumps(state,ensure_ascii=True))
