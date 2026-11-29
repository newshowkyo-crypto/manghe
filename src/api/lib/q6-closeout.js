/** LOOP-Q Q32：Q6 收口——real_* blocked-external 不可写成 done；fake/sandbox verified 可收口。 */
'use strict';
function closeout(db,{scope,actions,actor}={}){
  const real=(actions||[]).filter(a=>String(a.kind||'').startsWith('real_'));
  const leftovers=real.filter(a=>a.state!=='verified').map(a=>a.kind);
  return {scope,state:leftovers.length?'blocked-external':'verified',real_completed:real.length>0&&leftovers.length===0,leftovers,actions:actions||[]};
}
module.exports={closeout};
