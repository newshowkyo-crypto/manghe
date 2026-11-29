// LOOP-Q Q28/Q29/Q30/Q31/Q32：fake/preprod、sandbox、G8/G9 安全编排器——行为测试。
// 未满足授权/凭证/readiness/金额/rollback/evidence 条件时只返回 blocked-external；
// fake/preprod 可执行并返回真实退出码；real_* 永不由此伪造成功。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const Database = require('better-sqlite3');
const API = path.resolve(__dirname, '..');
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'q28-guard-' + Date.now() + '.sqlite');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);
function makeDb(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'q28-'));const db=new Database(path.join(dir,'r.sqlite'));db.exec(fs.readFileSync(path.join(API,'..','..','database','schema.sql'),'utf8'));require('../lib/migrate').runAllMigrations(db,{appliedBy:'q28'});require('../lib/q-workflow').ensureWorkflowTables(db);return{db,dir,cleanup:()=>{db.close();fs.rmSync(dir,{recursive:true,force:true})}}}
const A={id:1,username:'root'};

test('Q28 fake/preprod：串行步骤执行真实退出码+日志摘要；任一步失败立即 blocked，证据不含 secret',async()=>{const {db,cleanup}=makeDb();try{const o=require('../lib/q-orchestrator');const plan=o.fakePlan(['readiness','build','e2e','wiring','backup','evidence']);const ok=await o.runFake(db,plan,{executor:async(step)=>({code:0,stdout:'ok-'+step,stderr:''}),actor:A});assert.strictEqual(ok.state,'verified');assert.ok(ok.steps.every(s=>s.exit_code===0));const bad=await o.runFake(db,plan,{executor:async(step)=>step==='e2e'?{code:1,stdout:'fail',stderr:'x'}:{code:0,stdout:'ok',stderr:''},actor:A});assert.strictEqual(bad.state,'blocked');assert.ok(bad.steps.find(s=>s.step==='e2e').exit_code===1);assert.ok(!JSON.stringify(bad).includes('c'.repeat(64)));}finally{cleanup()}});

test('Q29 sandbox：G1-G7 逐步任务，无凭证/证据安全阻断；条件通过后仍只记录 dry-run',async()=>{const {db,cleanup}=makeDb();try{const s=require('../lib/q-sandbox-orchestrator');const r=s.runGateSandbox(db,{gate:'G1',env:{},evidence:{},actor:A});assert.strictEqual(r.state,'blocked');assert.strictEqual(r.external_action,false);assert.ok(r.blocked_by.length>0);const r2=s.runGateSandbox(db,{gate:'G2',env:{TPL_MODE:'mock'},evidence:{},actor:A});assert.strictEqual(r2.state,'blocked');assert.ok(r2.rollback); }finally{cleanup()}});

test('Q30 G8：≤200 金额/授权/依赖/rollback/evidence 全满足才 READY；缺任何 → blocked-external',()=>{const {db,cleanup}=makeDb();try{const s=require('../lib/q-real-orchestrator');const r=s.preflightReal(db,{gate:'G8',amount_mxn:100,target:'sandbox-order-1',authorization:false,readiness:false,rollback:'refund+revert',evidence_required:true});assert.strictEqual(r.state,'blocked-external');assert.strictEqual(r.executed,false);assert.ok(r.blocked_by.includes('authorization'));assert.ok(r.plan && r.plan.amount_mxn===100);assert.ok(r.plan.rollback);const over=s.preflightReal(db,{gate:'G8',amount_mxn:201,target:'x',authorization:true,readiness:true,rollback:'r',evidence_required:true});assert.strictEqual(over.state,'blocked-external');assert.ok(over.blocked_by.includes('amount_limit'));}finally{cleanup()}});

test('Q31 G9：出金计划显示测试 CLABE/恒等式/追回回滚；未授权永不执行',()=>{const {db,cleanup}=makeDb();try{const s=require('../lib/q-real-orchestrator');const r=s.preflightReal(db,{gate:'G9',amount_mxn:200,target:'test-clabe',authorization:false,readiness:false,rollback:'freeze+recover',evidence_required:true,clabe:'002180000000000009'});assert.strictEqual(r.executed,false);assert.strictEqual(r.state,'blocked-external');assert.ok(r.plan.rollback.includes('freeze'));assert.ok(r.plan.invariants.includes('ledger'));}finally{cleanup()}});

test('Q32 Q6 收口：失败/回滚/evidence/金额三态归档；real_* blocked 不写 done',()=>{const {db,cleanup}=makeDb();try{const o=require('../lib/q6-closeout');const r=o.closeout(db,{scope:'Q6',actions:[{kind:'real_payment',state:'blocked-external'},{kind:'sandbox',state:'verified'}],actor:A});assert.strictEqual(r.state,'blocked-external');assert.ok(r.leftovers.includes('real_payment'));assert.strictEqual(r.real_completed,false);}finally{cleanup()}});
