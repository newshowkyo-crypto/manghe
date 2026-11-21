// Read-only inventory; deliberately produces no automatic unit conversion.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {getDbPath}=require('../src/api/lib/test-config');
const file=getDbPath(),dir=path.dirname(file),run=process.env.RUN_ID;
const boot=JSON.parse(fs.readFileSync(path.join(dir,'bootstrap.json'),'utf8'));
if(run!==boot.run_id || fs.realpathSync(file)!==fs.realpathSync(boot.destination))throw Error('Unknown isolated fixture');
const Database=require('../src/api/node_modules/better-sqlite3');
const db=new Database(file,{readonly:true});
try{
 const rows=db.transaction(()=>db.prepare(`SELECT o.id,o.order_no,o.qty,o.price,o.total,o.currency,o.status,
   p.amount_version,p.settlement_currency,p.settlement_unit_minor,p.settlement_total_minor,
   (SELECT SUM(-m.amount) FROM money_log m WHERE m.member_id=o.member_id AND m.ref_no=o.order_no AND m.type='goods') AS logged_debit
   FROM goods_order o LEFT JOIN goods_order_payment p ON p.order_id=o.id ORDER BY o.id`).all())();
 const result=rows.map(o=>({order_id:o.id,currency:o.currency,qty:o.qty,stored_price:o.price,stored_total:o.total,status:o.status,
  known_contract:o.amount_version===2,logged_debit:o.logged_debit,
  disposition:o.amount_version===2?'KEEP_VERSIONED_MINOR_UNITS':'REVIEW_REQUIRED_NO_AUTOMATIC_CONVERSION',
  contract_consistent:o.amount_version===2?o.price===o.settlement_unit_minor && o.total===o.settlement_total_minor && o.currency===o.settlement_currency && o.logged_debit===o.total:null,
  required_mapping:o.amount_version===2?null:{original_values:{price:o.price,total:o.total,currency:o.currency},target_minor_values:null,provenance_evidence:[],reviewer:null,rollback_original_values:{price:o.price,total:o.total,currency:o.currency}}}));
 const report={run_id:run,mode:'READ_ONLY_PLAN',source:file,orders:result.length,legacy_review_required:result.filter(r=>!r.known_contract).length,
  known_contract_mismatches:result.filter(r=>r.known_contract && !r.contract_consistent).length,
  rules:['No unit inference by magnitude or current catalog price','No wallet/ledger mutation','Do not change original snapshots or hashes','A future migration must assert per-row before-values, explicit approved targets, and source provenance','Backup + dry-run + isolated rehearsal + reversible original-value map required before separate production review'],rows:result};
 const output=path.join(dir,'legacy-order-plan-'+Date.now()+'.json');fs.writeFileSync(output,JSON.stringify(report,null,2));
 console.log(JSON.stringify({file:path.relative(root,output),orders:report.orders,legacyReview:report.legacy_review_required,newContractMismatches:report.known_contract_mismatches,dbWrites:false}));
 if(report.known_contract_mismatches)process.exitCode=1;
}finally{db.close();}
