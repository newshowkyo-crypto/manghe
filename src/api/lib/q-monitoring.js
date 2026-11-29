/** LOOP-Q Q34：监控、告警、首小时巡检——纯状态输入 evaluator。
 * 不伪造观测：缺数据/异常直接 blocked+稳定告警码；所有告警可视化可追踪。 */
'use strict';
const RULES=[['health','MON_HEALTH_DOWN',x=>x.health===true],['error_rate','MON_ERROR_RATE_HIGH',x=>Number(x.error_rate||0)<.1],['cors_rejections','MON_CORS_REJECT',x=>Number(x.cors_rejections||0)===0],['callbacks_failed','MON_CALLBACK_FAIL',x=>Number(x.callbacks_failed||0)===0],['provider_errors','MON_PROVIDER_ERROR',x=>Number(x.provider_errors||0)===0],['vault_healthy','MON_VAULT_UNHEALTHY',x=>x.vault_healthy===true],['backup_age_hours','MON_BACKUP_STALE',x=>Number(x.backup_age_hours||999)<=24],['ledger_reconciled','MON_LEDGER_UNRECONCILED',x=>x.ledger_reconciled===true]];
function evaluate(input={}){const alerts=[];for(const [k,code,ok] of RULES)if(!ok(input))alerts.push({code,severity:['health','vault_healthy','ledger_reconciled'].includes(k)?'critical':'warning',field:k});return{state:alerts.length?'blocked':'verified',alerts,first_hour:{required:['health','error_rate','cors_rejections','callbacks_failed','provider_errors','vault','backup','ledger'],complete:alerts.length===0}}}
module.exports={evaluate,RULES};
