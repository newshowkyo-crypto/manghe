from pathlib import Path
import json,sqlite3,subprocess,os,hashlib
root=Path(__file__).resolve().parents[1];state=json.loads((root/'docs/codex-audit-r26-context/CURRENT_RUN.json').read_text('utf8'));out=Path(state['evidence_dir'])
boot=json.loads((out/'bootstrap.json').read_text('utf8'));source=root/'docs/evidence/codex-r24-20261111T061742Z/migration-synthetic.db'
fixture=out/'migration-synthetic.db';assert not fixture.exists(),'Do not overwrite previous evidence'
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True) as src:sql=src.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='payment_log'").fetchone()[0]
with sqlite3.connect(fixture) as db:
 db.execute('CREATE TABLE member(id INTEGER PRIMARY KEY,currency_code TEXT)');db.execute("INSERT INTO member VALUES(1,'JPY')")
 db.execute(sql)
 db.execute("INSERT INTO payment_log(payment_no,member_id,amount,amount_cents,payment_method,payment_status,third_party_response) VALUES('CODEX-JPY-SOURCE',1,100,100,'synthetic','pending',?)",(json.dumps({'synthetic_provenance':True,'currency':'JPY'}),))
 db.execute("INSERT INTO payment_log(payment_no,member_id,amount,amount_cents,payment_method,payment_status,third_party_response) VALUES('CODEX-HISTORICAL-CNY',1,10,1000,'synthetic','pending',?)",(json.dumps({'synthetic_provenance':True,'currency':'CNY'}),))
 db.execute("INSERT INTO payment_log(payment_no,member_id,amount,amount_cents,payment_method,payment_status) VALUES('CODEX-UNKNOWN',1,10,1000,'synthetic','pending')")
 db.execute('CREATE INDEX codex_payment_member_guard ON payment_log(member_id)')
 db.execute("CREATE TRIGGER codex_payment_no_guard BEFORE INSERT ON payment_log WHEN NEW.payment_no='' BEGIN SELECT RAISE(ABORT,'SYNTHETIC_EMPTY_NUMBER'); END")
def sha():return hashlib.sha256(fixture.read_bytes()).hexdigest()
def snap():
 with sqlite3.connect(fixture) as db:
  return {'schema':db.execute("SELECT type,name FROM sqlite_master ORDER BY type,name").fetchall(),'columns':db.execute('PRAGMA table_info(payment_log)').fetchall(),'guard_index':db.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name='codex_payment_member_guard'").fetchone()[0],'guard_trigger':db.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='codex_payment_no_guard'").fetchone()[0]}
def run(mode):
 result=subprocess.run(['C:/Users/Administrator/AppData/Local/hermes/node/node.exe',str(root/'src/api/migrate-v2.js'),mode,'--target='+str(fixture)],cwd=root,env={**os.environ,'DB_PATH':str(fixture)},capture_output=True,text=True,encoding='utf8',errors='replace')
 (out/('migration-'+mode[2:]+'.log')).write_text(result.stdout+result.stderr,encoding='utf8');return result.returncode
before=snap();h=sha();dry_exit=run('--dry-run');after_dry=snap()
checks=[{'name':'Migration dry-run does not write','pass':dry_exit==0 and sha()==h,'actual':{'exit':dry_exit,'hashChanged':sha()!=h,'schemaBefore':before['schema'],'schemaAfter':after_dry['schema']}}]
execute_exit=run('--execute')
with sqlite3.connect(fixture) as db:currency=db.execute('SELECT currency FROM payment_log WHERE payment_no=?',('CODEX-JPY-SOURCE',)).fetchone()[0];version=db.execute('SELECT version FROM schema_version WHERE id=1').fetchone()[0]
checks.append({'name':'Migration applies requested schema version','pass':execute_exit==0 and version=='2.0.0','actual':{'exit':execute_exit,'version':version}})
checks.append({'name':'Known historical JPY source is not silently labeled CNY','pass':currency=='JPY','actual':{'sourceCurrency':'JPY','storedCurrency':currency,'syntheticThirdPartyResponseContainsCurrency':True}})
with sqlite3.connect(fixture) as db:
 historical=db.execute("SELECT currency FROM payment_log WHERE payment_no='CODEX-HISTORICAL-CNY'").fetchone()[0]
 unknown=db.execute("SELECT currency FROM payment_log WHERE payment_no='CODEX-UNKNOWN'").fetchone()[0]
checks.append({'name':'Historical source overrides current wallet currency','pass':historical=='CNY','actual':{'historicalCurrency':'CNY','currentWalletCurrency':'JPY','storedCurrency':historical}})
checks.append({'name':'Unknown historical currency stays isolated','pass':unknown=='legacy_unverified','actual':{'noHistoricalCurrencyEvidence':True,'currentWalletCurrency':'JPY','storedCurrency':unknown}})
missing=out/'dry-run-must-not-create.db';assert not missing.exists()
r=subprocess.run(['C:/Users/Administrator/AppData/Local/hermes/node/node.exe',str(root/'src/api/migrate-v2.js'),'--dry-run','--target='+str(missing)],cwd=root,capture_output=True,text=True,encoding='utf8',errors='replace')
(out/'migration-dry-run-missing.log').write_text(r.stdout+r.stderr,encoding='utf8')
checks.append({'name':'Dry-run missing target does not create a database','pass':not missing.exists(),'actual':{'exit':r.returncode,'createdFile':missing.exists()}})
rollback_exit=run('--rollback');after=snap()
checks.append({'name':'Rollback preserves preexisting payment indexes/triggers','pass':rollback_exit==0 and after['guard_index']==before['guard_index'] and after['guard_trigger']==before['guard_trigger'],'actual':{'exit':rollback_exit,'before':before,'after':after}})
report={'run_id':state['run_id'],'scope':'Separate new synthetic migration fixture only; source schema read-only; no main DB or original evidence migration','fixture':str(fixture),'checks':checks,'passed':sum(c['pass'] for c in checks),'failed':sum(not c['pass'] for c in checks)}
(out/'migration-independent-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print(json.dumps({'passed':report['passed'],'failed':report['failed'],'checks':checks},ensure_ascii=True));raise SystemExit(1 if report['failed'] else 0)
