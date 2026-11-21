from pathlib import Path
import json,datetime,sqlite3,hashlib,socket
r=Path(__file__).resolve().parents[1];run='codex-r16-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ');out=r/'docs/evidence'/run;out.mkdir()
p=r/'docs/codex-audit-r16-context';p.mkdir(exist_ok=True)
pointer=r/'docs/CURRENT_EXECUTION_PACKAGE.json';(out/'before-package-pointer.json').write_bytes(pointer.read_bytes())
source=r/'docs/evidence/r15-20261110T035105Z-20a60b/runtime.db';target=out/'runtime.db';sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
before=sha(source)
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as a,sqlite3.connect(target) as b:a.backup(b);assert b.execute('pragma integrity_check').fetchone()[0]=='ok'
cfg=r/'config/ports.json';profiles=json.loads(cfg.read_text('utf8'));sockets=[]
for n in range(20):
 ports={'api':3750+n*10,'h5':5823+n*10,'admin':5824+n*10}
 if set(ports.values()) & {x for v in profiles.values() for x in v.values()}:continue
 try:
  for port in ports.values():s=socket.socket();sockets.append(s);s.bind(('127.0.0.1',port));s.listen()
  break
 except OSError:
  for s in sockets:s.close()
  sockets=[]
else:raise RuntimeError('No free group')
profiles['codex_r16']=ports;cfg.write_text(json.dumps(profiles,indent=2)+'\n',encoding='utf8')
for s in sockets:s.close()
boot={'run_id':run,'source':str(source),'source_sha256_before':before,'source_sha256_after_backup':sha(source),'destination':str(target),'destination_sha256_initial':sha(target),'consistent_backup':True,'profile':'codex_r16','ports':ports,'purpose':'Independent read-only source backup; no source service stopped'}
(out/'bootstrap.json').write_text(json.dumps(boot,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
state={'status':'PREPARED','run_id':run,'database':str(target),'evidence_dir':str(out),'profile':'codex_r16','ports':ports}
(p/'CURRENT_RUN.json').write_text(json.dumps(state,ensure_ascii=False,indent=2)+'\n',encoding='utf8');pointer.write_text(json.dumps({'package_dir':'docs/codex-audit-r16-context','enforce_fresh_test_run':True})+'\n',encoding='utf8')
for name in ['TASKS.json','CONDITIONS.json','AUDIT_CLOSURES.json']:(out/('submitted-'+name)).write_bytes((r/'docs/catpaw-r15-package'/name).read_bytes())
print(json.dumps(state,ensure_ascii=True))
