"""Create a fresh consistent local run and register a complete free port group. Never starts/stops services."""
from pathlib import Path
import argparse,datetime,hashlib,json,os,socket,sqlite3,uuid
here=Path(__file__).resolve().parent;root=here.parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--preflight-only',action='store_true');parser.add_argument('--source',type=Path);args=parser.parse_args()
reference=json.loads((here/'SOURCE_REFERENCE.json').read_text('utf8'))
source=(args.source or Path(reference['database'])).resolve(strict=True)
evidence=(root/'docs/evidence').resolve();main=(root/'database/v6max.db').resolve()
if source==main or not source.is_relative_to(evidence) or source.name!='runtime.db' or source.stat().st_nlink!=1:raise SystemExit('Source must be a private, existing evidence runtime; main/aliases/hardlinks refused.')
boot=json.loads((source.parent/'bootstrap.json').read_text('utf8'))
if not boot.get('consistent_backup') or Path(boot['destination']).resolve()!=source:raise SystemExit('Unknown source provenance')
sha=lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
before=sha(source)
if not args.source and before!=reference['sha256']:raise SystemExit('Frozen source changed; investigate before selecting a new documented source.')
cfg=root/'config/ports.json';cfg_bytes=cfg.read_bytes();profiles=json.loads(cfg_bytes.decode('utf-8-sig'))
sockets=[];profile=None;ports=None;conflicts=[]
try:
 for index in range(40):
  name='r14' if index==0 else 'r14g'+str(index+1)
  group={'api':3450+index*10,'h5':5523+index*10,'admin':5524+index*10}
  if name in profiles and profiles[name]!=group:continue
  reserved={value for key,entry in profiles.items() if key!=name for value in entry.values()}
  if reserved.intersection(group.values()):continue
  try:
   for port in group.values():
    sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM);sockets.append(sock)
    if hasattr(socket,'SO_EXCLUSIVEADDRUSE'):sock.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
    sock.bind(('127.0.0.1',port));sock.listen(1)
   profile=name;ports=group;break
  except OSError as error:
   conflicts.append({'profile':name,'ports':group,'error_code':error.errno})
   for sock in sockets:sock.close()
   sockets=[]
 if profile is None:raise SystemExit('No complete free registered candidate group; inspect port inventory without stopping unknown processes.')
 if args.preflight_only:
  print(json.dumps({'mode':'READ_ONLY_PREFLIGHT','source':str(source),'source_hash_matches':True,'profile':profile,'ports':ports,'conflicts':conflicts,'no_database_or_config_written':True}));raise SystemExit(0)
 current=here/'CURRENT_RUN.json'
 if current.exists() and json.loads(current.read_text('utf-8-sig')).get('status')=='RUNNING':raise SystemExit('Prior owned run is marked RUNNING; inspect/clean only its verified owned PIDs before creating another run.')
 run_id='r14-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:6]
 out=evidence/run_id;out.mkdir();target=out/'runtime.db'
 if target.exists():raise SystemExit('Fresh destination already exists')
 with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as src,sqlite3.connect(target) as dst:
  src.backup(dst)
  integrity=dst.execute('PRAGMA integrity_check').fetchone()[0]
  if integrity!='ok':raise RuntimeError('New backup integrity failed')
 after=sha(source)
 if before!=after:raise RuntimeError('Source changed during preparation; preserve evidence and investigate, do not use this run')
 if cfg.read_bytes()!=cfg_bytes:raise RuntimeError('Port registry changed concurrently; no config overwritten')
 profiles[profile]=ports
 temporary=cfg.with_name('ports.r14-'+uuid.uuid4().hex+'.tmp')
 temporary.write_text(json.dumps(profiles,indent=2)+'\n',encoding='utf8');os.replace(temporary,cfg)
 bootstrap={'run_id':run_id,'source':str(source),'source_sha256_before':before,'source_sha256_after_backup':after,'destination':str(target),'destination_sha256_initial':sha(target),'consistent_backup':True,'integrity':integrity,'profile':profile,'ports':ports,'created_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'continuation_of':boot['run_id'],'created_by':'catpaw-r14-package/prepare_run.py','port_conflicts':conflicts}
 (out/'bootstrap.json').write_text(json.dumps(bootstrap,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
 for name in ['TASKS.json','TASK_BASELINE_LOCK.json','CONDITIONS.json','CHECKPOINT.md']:(out/('before-'+name)).write_bytes((here/name).read_bytes())
 if current.exists():(out/'previous-CURRENT_RUN.json').write_bytes(current.read_bytes())
 state={'status':'PREPARED','run_id':run_id,'evidence_dir':str(out),'database':str(target),'profile':profile,'ports':ports,'created_by':bootstrap['created_by']}
 current.write_text(json.dumps(state,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
 allocation=root/'docs/PORT_ALLOCATION.md'
 with allocation.open('a',encoding='utf8') as stream:stream.write(f"\nR14 run {run_id}: profile `{profile}`, API/H5/Admin={ports['api']}/{ports['h5']}/{ports['admin']}, 127.0.0.1 only; complete group checked and registered by prepare_run.py.\n")
 print(json.dumps(state,ensure_ascii=True))
finally:
 for sock in sockets:sock.close()
