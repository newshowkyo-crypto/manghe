/** LOOP-Q Q35：开流量硬闸——readiness/G1-G9/法务/AML/TLS/backup/admin password/small tests/monitoring 一项都不能缺。
 * authorized 仅表示本地前置+用户输入状态齐；真实流量仍可保持 AWAITING-USER-GATES。 */
'use strict';
function evaluate(x={}){const b=[];if(x.readiness!==true)b.push('readiness');for(let i=1;i<=9;i++)if(!x.gates||x.gates['G'+i]!==true)b.push('G'+i);for(const k of ['legal','aml','tls','backup','admin_password_changed','small_payment','small_payout','monitoring'])if(x[k]!==true)b.push(k);return{state:b.length?'blocked':'authorized',blocked_by:b,real_traffic:'AWAITING-USER-GATES',executed:false}}
module.exports={evaluate};
