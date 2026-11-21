from pathlib import Path
import sqlite3,hashlib,json,socket,shutil,datetime

root=Path(__file__).resolve().parents[1]
run='r13-20261109-103231'
out=root/'docs/evidence'/run
out.mkdir(parents=True,exist_ok=False)
source=root/'docs/evidence/r12-2026-11-09T08-30-00Z/runtime.db'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
before=sha(source)
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as src:
    with sqlite3.connect(out/'runtime.db') as dst:src.backup(dst)
assert before==sha(source)
ports=root/'config/ports.json'
profiles=json.loads(ports.read_text(encoding='utf-8'))
profile={'api':3440,'h5':5513,'admin':5514}
assert 'r13' not in profiles
assert not set(profile.values())&{p for g in profiles.values() for p in g.values()}
handles=[]
try:
    for p in profile.values():
        s=socket.socket();s.bind(('127.0.0.1',p));handles.append(s)
finally:
    for s in handles:s.close()
shutil.copyfile(ports,out/'ports-before.json')
profiles['r13']=profile
ports.write_text(json.dumps(profiles,indent=2)+'\n',encoding='utf-8')
for n in ['TASKS.json','CHECKPOINT.md','TASK_MATRIX.md','TASK_BASELINE_LOCK.json']:
    shutil.copyfile(root/'docs/catpaw-r13-package'/n,out/('before-'+n))
files=['src/api/routes/pay.js','src/api/routes/order-ext.js','src/api/lib/db.js','src/api/index.js','src/api/scripts/r12-verify-b05-withdrawal-tx.cjs','src/h5/src/views/shop/ConfirmOrder.vue','src/h5/src/views/shop/PaySuccess.vue','src/h5/src/views/my/OrderDetails.vue','src/h5/src/views/MyOrders.vue']
hashes={}
for n in files:
    f=root/n;dest=out/'source-before'/n;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,dest);hashes[n]=sha(f)
info={'run_id':run,'created_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':str(source),'source_sha256_before':before,'source_sha256_after_backup':sha(source),'destination':str(out/'runtime.db'),'destination_sha256_initial':sha(out/'runtime.db'),'consistent_backup':True,'profile':'r13','ports':profile,'source_hashes':hashes,'writes':'New runtime.db and newly-created evidence only; source unchanged'}
(out/'bootstrap.json').write_text(json.dumps(info,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'run':run,'backup':True,'source_unchanged':True,'profile':profile}))
