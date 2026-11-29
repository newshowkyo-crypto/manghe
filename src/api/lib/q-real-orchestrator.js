/** LOOP-Q Q30/Q31：真实小额动作 preflight——只显示计划，未授权/未 readiness/无证据/金额超限
 * 立即 blocked-external；真实执行不在此模块。*/
'use strict';
function preflightReal(db,{gate,amount_mxn,target,authorization,readiness,rollback,evidence_required,clabe}={}){
  const blocked_by=[];
  if(!['G8','G9'].includes(gate))blocked_by.push('gate');
  if(!Number.isFinite(Number(amount_mxn))||Number(amount_mxn)>200||Number(amount_mxn)<=0)blocked_by.push('amount_limit');
  if(!authorization)blocked_by.push('authorization');
  if(!readiness)blocked_by.push('readiness');
  if(!rollback)blocked_by.push('rollback');
  if(!evidence_required)blocked_by.push('evidence');
  if(gate==='G9'&&!clabe)blocked_by.push('test_clabe');
  const plan={gate,amount_mxn:Number(amount_mxn),target:String(target||''),rollback:String(rollback||''),invariants:gate==='G9'?['ledger','wallet equality','provider status']:['paid callback','refund','wallet ledger'],authorization_required:true};
  return {state:blocked_by.length?'blocked-external':'READY',executed:false,external_action:false,blocked_by,plan};
}
module.exports={preflightReal};
