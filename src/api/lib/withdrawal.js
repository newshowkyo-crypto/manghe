const {currencyDecimals,toCents}=require('./money');
const {requestId:validRequestId}=require('./validate');
const {bodyHash,findExisting,saveResult}=require('./idempotency');
function fail(code,msg){throw Object.assign(new Error(msg),{businessCode:code});}
function ensureSchema(db){db.exec(`CREATE TABLE IF NOT EXISTS withdrawal_contract(
 withdrawal_id INTEGER PRIMARY KEY REFERENCES withdrawal(id),currency TEXT NOT NULL,
 amount_minor INTEGER NOT NULL,money_type TEXT NOT NULL,contract_version INTEGER NOT NULL DEFAULT 2);`);}
function apply(db,memberId,body){
 const type=body.money_type ?? 'balance';
 // The old code silently debited the wallet even for commission requests.
 if(type!=='balance')fail(400,'该入口仅支持余额提现，佣金须使用已确认的佣金结算流程');
 const amount=body.amount,bankId=body.bank_id,key=validRequestId(body.request_id);
 if(typeof amount!=='number' || !Number.isFinite(amount) || amount<=0 || amount>50000)fail(400,'提现金额不合法');
 if(!Number.isSafeInteger(bankId) || bankId<=0)fail(400,'请选择本人已绑定银行卡');
 if(!key.valid)fail(400,'request_id 不合法');
 // Preserve the established request fingerprint for existing balance withdrawals.
 const hash=bodyHash('withdrawal',{amount,bank_id:bankId});
 return db.transaction(()=>{
  const existing=findExisting(db,memberId,'withdrawal',key.value);
  if(existing){if(existing.body_hash!==hash)fail(409,'request_id 已存在但请求内容不同');return JSON.parse(existing.result_json);}
  const member=db.prepare('SELECT balance,freeze_balance,currency_code FROM member WHERE id=? AND status=1').get(memberId);
  if(!member)fail(404,'用户不存在或已禁用');
  if(!db.prepare('SELECT id FROM member_bank WHERE id=? AND member_id=?').get(bankId,memberId))fail(404,'银行卡不存在或不属于本人');
  const currency=(member.currency_code || 'CNY').trim().toUpperCase();
  if(!/^[A-Z]{3}$/.test(currency))fail(400,'账户币种配置不合法');
  const minor=toCents(amount,currency),factor=10**currencyDecimals(currency);
  if(!Number.isSafeInteger(minor) || minor<=0 || Math.abs(amount-minor/factor)>1e-9)fail(400,'提现金额超过币种允许的小数位');
  if(!Number.isSafeInteger(member.balance) || !Number.isSafeInteger(member.freeze_balance) || member.balance<0 || member.freeze_balance<0 || !Number.isSafeInteger(member.freeze_balance+minor))fail(400,'账户金额需核对');
  // balance is spendable money; freeze_balance is already reserved money.
  // Reserving moves value between these buckets once, conserving their sum.
  if(member.balance<minor)fail(400,'可提现余额不足');
  const changed=db.prepare('UPDATE member SET balance=balance-?,freeze_balance=freeze_balance+? WHERE id=? AND balance>=?').run(minor,minor,memberId,minor);
  if(changed.changes!==1)fail(400,'可提现余额不足');
  const id=Number(db.prepare("INSERT INTO withdrawal(member_id,amount,bank_id,money_type,status,applied_at) VALUES(?,?,?,'balance',0,datetime('now'))").run(memberId,minor,bankId).lastInsertRowid);
  db.prepare("INSERT INTO withdrawal_contract(withdrawal_id,currency,amount_minor,money_type) VALUES(?,?,?,'balance')").run(id,currency,minor);
  db.prepare("INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no) VALUES(?,'withdrawal',?,?,?,'提现申请',?)").run(memberId,-minor,member.balance,member.balance-minor,'WD'+id);
  const response={id,currency,amount_minor:minor,amount_unit:'minor',money_type:'balance',contract_version:2};
  saveResult(db,memberId,'withdrawal',key.value,hash,response);
  return response;
 }).immediate();
}
function handler(getDB){return(req,res)=>{try{return res.json({code:200,msg:'申请成功',data:apply(getDB(),req.user.id,req.body)});}catch(error){if(!error.businessCode)console.error('[withdrawal]',error.code || 'STORAGE_ERROR');return res.json({code:error.businessCode || 500,msg:error.businessCode?error.message:'提现失败',data:null});}};}
function review(db,admin,body){
 if(!Number.isSafeInteger(body.id) || body.id<=0 || !['approve','reject'].includes(body.decision) || typeof body.note!=='string' || !body.note.trim() || body.note.length>500)fail(400,'审核参数不合法');
 const target=body.decision==='approve'?3:2;
 return db.transaction(()=>{
  const row=db.prepare('SELECT w.*,c.currency,c.amount_minor,c.contract_version FROM withdrawal w LEFT JOIN withdrawal_contract c ON c.withdrawal_id=w.id WHERE w.id=?').get(body.id);
  if(!row)fail(404,'提现申请不存在');
  if(row.contract_version!==2 || row.money_type!=='balance' || row.amount!==row.amount_minor)fail(409,'历史提现金额来源需核对');
  if(row.status===target)return {id:row.id,status:target,external_payment_required:target===3};
  if(row.status!==0)fail(409,'提现申请已审核');
  if(target===2){
   const account=db.prepare('SELECT balance,freeze_balance,currency_code FROM member WHERE id=?').get(row.member_id);
   const currency=(account?.currency_code || 'CNY').trim().toUpperCase();
   if(!account || currency!==row.currency || !Number.isSafeInteger(account.balance+row.amount_minor) || !Number.isSafeInteger(account.freeze_balance) || account.freeze_balance<row.amount_minor)fail(409,'冻结金额或账户币种不一致');
   const updated=db.prepare('UPDATE member SET balance=balance+?,freeze_balance=freeze_balance-? WHERE id=? AND freeze_balance>=?').run(row.amount_minor,row.amount_minor,row.member_id,row.amount_minor);
   if(updated.changes!==1)fail(409,'冻结金额或账户币种不一致');
   const member=db.prepare('SELECT balance FROM member WHERE id=?').get(row.member_id);
   db.prepare("INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no) VALUES(?,'withdrawal_refund',?,?,?,'提现拒绝退回',?)").run(row.member_id,row.amount_minor,member.balance-row.amount_minor,member.balance,'WD'+row.id);
  }
  // Approval is waiting for an external payout, never falsely labelled paid.
  db.prepare("UPDATE withdrawal SET status=?,admin_note=?,handled_at=datetime('now') WHERE id=? AND status=0").run(target,body.note.trim(),row.id);
  db.prepare('INSERT INTO admin_audit_log(admin_id,admin_username,action,resource,resource_id,details) VALUES(?,?,?,?,?,?)').run(admin.id,admin.username,'withdrawal_review','withdrawal',String(row.id),JSON.stringify({decision:body.decision,status:target}));
  return {id:row.id,status:target,external_payment_required:target===3};
 }).immediate();
}
module.exports={ensureSchema,apply,handler,review};
