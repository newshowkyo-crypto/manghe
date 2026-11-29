/** LOOP-Q Q28：fake/preprod 串行编排器——步骤退出码真实回传，任何失败阻断后续；
 * 输出只含日志摘要/码/步骤状态，不含 secret。 */
'use strict';
const crypto = require('crypto');
const STEPS = ['readiness','build','e2e','wiring','backup','evidence'];
function fakePlan(steps = STEPS) { return { scope:'fake-preprod', steps:[...steps], plan_hash:crypto.createHash('sha256').update(JSON.stringify(steps)).digest('hex') }; }
async function runFake(db, plan, { executor, actor } = {}) {
  const steps=[]; let state='verified';
  for (const step of plan.steps) { const r=await executor(step); const row={step,exit_code:Number(r.code)||0,stdout_digest:crypto.createHash('sha256').update(String(r.stdout||'')).digest('hex'),stderr_digest:crypto.createHash('sha256').update(String(r.stderr||'')).digest('hex')}; steps.push(row); if(row.exit_code!==0){state='blocked';break;} }
  return {scope:plan.scope,state,steps,real_action:false,plan_hash:plan.plan_hash};
}
module.exports={fakePlan,runFake,STEPS};
