from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1];out=r/'docs/evidence/r13-20261109-131855/source-before-withdrawal'
for name in ['src/api/routes/member-ext.js','src/api/routes/order-ext.js','src/api/scripts/r12-verify-b05-withdrawal-tx.cjs','src/h5/src/views/Withdraw.vue']:
 p=r/name;dest=out/name;dest.parent.mkdir(parents=True,exist_ok=True)
 if not dest.exists():shutil.copy2(p,dest)
p=r/'src/api/routes/member-ext.js';s=p.read_text('utf8');a=s.index("router.post('/withdrawal', (req, res) => {");b=s.index('\nmodule.exports = router;',a)
assert s[a:b].rstrip().endswith('});')
s=s[:a]+"const withdrawalService=require('../lib/withdrawal');\nwithdrawalService.ensureSchema(getDB());\nrouter.post('/withdrawal',withdrawalService.handler(getDB));\n\n"+s[b:];p.write_text(s,encoding='utf8')
p=r/'src/api/routes/order-ext.js';s=p.read_text('utf8');a=s.index("router.post('/withdraw', (req, res) => {");b=s.index("router.get('/list'",a)
s=s[:a]+"const withdrawalService=require('../lib/withdrawal');\nwithdrawalService.ensureSchema(getDB());\nrouter.post('/withdraw',withdrawalService.handler(getDB));\n\n"+s[b:];p.write_text(s,encoding='utf8')
