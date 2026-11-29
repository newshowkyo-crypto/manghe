/** LOOP-Q Q29：官方 sandbox 编排器——字段/凭证/证据前置检查；本地只做 dry-run，
 * 无凭证/证据安全阻断，绝不生成真实成功。 */
'use strict';
const GATES=['G1','G2','G3','G4','G5','G6','G7'];
function runGateSandbox(db,{gate,env,evidence,actor}={}){
  const blocked=[];const e=env||{};const ev=evidence||{};
  if(!GATES.includes(gate))blocked.push('gate_unknown');
  if(gate==='G1' && !(e.DLOCAL_LOGIN||e.GENERIC_PSP_SECRET))blocked.push('credentials');
  if(gate==='G2' && (!e.TPL_MODE || e.TPL_MODE === 'mock'))blocked.push('TPL_MODE');
  if(gate==='G3' && !(ev.capi===true||e.TRACK_MOCK==='false'))blocked.push('capi_evidence');
  if(gate==='G4' && !e.SMS_PROVIDER)blocked.push('SMS_PROVIDER');
  if(gate==='G5' && !(e.FX_URL&&e.VAPID_PUBLIC_KEY))blocked.push('FX/VAPID');
  if(gate==='G6' && !(e.PUBLIC_BASE_URL&&e.CORS_ORIGIN&&ev.cert===true))blocked.push('domain_tls');
  if(gate==='G7' && !(ev.legal===true&&ev.aml===true))blocked.push('legal_aml');
  const ok=blocked.length===0;
  return {gate,state:ok?'verified':'blocked',external_action:false,mode:'sandbox-dry-run',blocked_by:blocked,rollback:'revert gate state to pending + preserve evidence',evidence_required:true};
}
module.exports={runGateSandbox,GATES};
