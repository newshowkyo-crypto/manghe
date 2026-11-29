/** LOOP-Q Q33：生产部署计划——release manifest/readiness/build/migrations/TLS/agent/backup 前置汇总。
 * 真实 agent 缺失只 blocked，不伪造 deployed。 */
'use strict';
function productionPlan(input={}){const b=[];const x=input||{};if(!x.release_manifest||!x.release_manifest.head)b.push('release_manifest');if(!x.release_manifest||!x.release_manifest.builds||!x.release_manifest.builds.h5||!x.release_manifest.builds.admin)b.push('builds');if(!x.readiness||x.readiness.summary!=='ok')b.push('readiness');if(!x.tls||!x.tls.ok)b.push('tls');if(!x.agent||!x.agent.configured)b.push('agent');if(!x.backup||!x.backup.ok)b.push('backup');return{state:b.length?'blocked':'verified',executed:false,blocked_by:b,plan:{target:x.release_manifest&&x.release_manifest.head||null,rollback:'release rollback point required'}}}
function closeout(x={}){const b=['deployment','monitoring','backup','traffic_gate'].filter(k=>x[k]!=='verified'&&x[k]!=='authorized');return{state:b.length?'blocked':'verified',blocked_by:b,real_state:x.real_state||'AWAITING-USER-GATES'}}
module.exports={productionPlan,closeout};
