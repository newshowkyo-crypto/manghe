// R14 batch 1: goods-order lifecycle (coupon/freight/cancel/ship/receipt/aftersale/refund),
// commission ledger isolation, and legacy migration dry-run.
// Invoked by the owned harness; never a standalone write script.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Database=require('better-sqlite3');
const {getWriteContext}=require('../lib/test-config');
const shop=require('../lib/shop');
const lifecycle=require('../lib/goods-order-lifecycle');
const commission=require('../lib/commission');
const migrate=require('../lib/legacy-migration');
const context=getWriteContext({api:false});
const file=context.dbPath;
const resultDir=path.join(context.evidenceDir,'batch1-'+Date.now());
fs.mkdirSync(resultDir,{recursive:true});
const checks=[];
function check(name,ok,actual){checks.push({name,pass:!!ok,actual});fs.writeFileSync(path.join(resultDir,'results.json'),JSON.stringify(checks,null,2));console.log(`${ok?'PASS':'FAIL'} ${name}`);}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
(async()=>{
 const db=new Database(file);db.pragma('foreign_keys=ON');db.pragma('busy_timeout=10000');
 shop.ensureShopTables(db);lifecycle.ensureLifecycleTables(db);commission.ensureSchema(db);
 const password='r14batch1'+crypto.randomBytes(8).toString('hex');
 const hash=require('bcryptjs').hashSync(password,10);
 const members=[];
 for(const c of ['CNY','JPY']){
  const mobile='188'+String(crypto.randomInt(10000000,100000000));
  const id=Number(db.prepare('INSERT INTO member(mobile,password,nickname,balance,status,currency_code) VALUES(?,?,?,10000000,1,?)').run(mobile,hash,'R14 B1 '+c,c).lastInsertRowid);
  db.prepare('INSERT INTO member_address(member_id,consignee,mobile,detail,country,is_default) VALUES(?,?,?,?,?,1)').run(id,'R14 recipient','00000000000','Local fixture address','US');
  members.push({id,mobile,currency:c,password});
 }
 db.prepare("DELETE FROM currency_rate WHERE from_code='CNY' AND to_code='JPY'").run();
 db.prepare("INSERT INTO currency_rate(from_code,to_code,rate) VALUES('CNY','JPY',20)").run();
 const goodsId=Number(db.prepare('INSERT INTO goods(name,price,stock,status,cover) VALUES(?,199,500,1,?)').run('R14 synthetic merchandise','/assets/placeholders/goods.svg').lastInsertRowid);
 // Coupon: 50 CNY off, min 100 CNY.
 const templateId=Number(db.prepare("INSERT INTO coupon_template(name,type,value,min_amount,scope,total,per_limit,valid_days,status) VALUES('R14 coupon','cash',50,100,'goods',100,1,30,1)").run().lastInsertRowid);
 const couponId=Number(db.prepare("INSERT INTO member_coupon(member_id,template_id,status,obtained_at,expired_at) VALUES(?,?,1,datetime('now'),datetime('now','+30 days'))").run(members[0].id,templateId).lastInsertRowid);
 // Freight US = 990 minor (already fen).
 db.prepare("DELETE FROM config_freight WHERE region='US'").run();
 db.prepare("INSERT INTO config_freight(region,price) VALUES('US',990)").run();
 const address=db.prepare('SELECT id FROM member_address WHERE member_id=?').get(members[0].id);
 const q=shop.quote(db,members[0].id,{goodsId,count:2,addressId:address.id,couponId});
 const expectedTotal=q.result.goods_total+q.result.shipping_minor-q.result.discount_minor;
 check('quote includes freight and coupon in settlement currency',q.result.shipping_minor===990 && q.result.discount_minor===5000 && expectedTotal===39800+990-5000,{quote:q.result});
 const before=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 const requestId=crypto.randomUUID();
 const purchase=shop.purchase(db,members[0].id,{goods_id:goodsId,count:2,address_id:address.id,coupon_id:couponId,request_id:requestId,quote_hash:q.result.quote_hash});
 const after=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 check('purchase settles goods+freight-coupon and consumes coupon',before-after===expectedTotal && purchase.total===expectedTotal,{before,after,expected:expectedTotal,purchase});
 const couponRow=db.prepare('SELECT status,used_at FROM member_coupon WHERE id=?').get(couponId);
 const couponSnap=db.prepare('SELECT * FROM goods_order_coupon WHERE order_id=?').get(purchase.order_id);
 const freightSnap=db.prepare('SELECT * FROM goods_order_freight WHERE order_id=?').get(purchase.order_id);
 check('coupon redeemed once with versioned snapshot',couponRow.status===0 && couponRow.used_at && couponSnap.discount_minor===5000 && couponSnap.contract_version===2,{couponRow,couponSnap});
 check('freight snapshot persisted',freightSnap.region==='US' && freightSnap.freight_minor===990 && freightSnap.contract_version===2,{freightSnap});
const replay=(()=>{try{shop.purchase(db,members[0].id,{goods_id:goodsId,count:2,address_id:address.id,coupon_id:couponId,request_id:crypto.randomUUID(),quote_hash:q.result.quote_hash});return null;}catch(e){return {code:e.businessCode,msg:e.message};}})();
check('coupon cannot be reused after redemption',replay?.code===400 && replay.msg==='优惠券不可用',{replay});
 // Replay original request returns immutable result (same request_id and quote_hash).
 const replayOriginal=shop.purchase(db,members[0].id,{goods_id:goodsId,count:2,address_id:address.id,coupon_id:couponId,request_id:requestId,quote_hash:q.result.quote_hash});
 check('original request replay is immutable',replayOriginal.order_no===purchase.order_no,{replayOriginal});
 // Cancel paid unshipped order: refund to balance, restore stock.
 const stockBefore=db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock;
 const balanceBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 const cancel=lifecycle.cancel(db,purchase.order_no,members[0].id,'batch1 cancel');
 const balanceAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 const stockAfter=db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock;
 const refundRow=db.prepare('SELECT * FROM goods_order_refund WHERE refund_no=?').get(cancel.refund_no);
 const eventRows=db.prepare('SELECT * FROM goods_order_event WHERE order_no=? ORDER BY id').all(purchase.order_no);
 check('cancel refunds paid total to balance and restores stock',balanceAfter-balanceBefore===expectedTotal && stockAfter-stockBefore===2 && refundRow.refund_minor===expectedTotal,{balanceDelta:balanceAfter-balanceBefore,stockDelta:stockAfter-stockBefore,refund:refundRow});
 check('cancel writes audit event',eventRows.some(e=>e.event_type==='cancel'&&e.from_status===1&&e.to_status===6),{events:eventRows.map(e=>e.event_type)});
 // New paid order for ship/receipt.
 const q2=shop.quote(db,members[0].id,{goodsId,count:1,addressId:address.id});
 const paid2=shop.purchase(db,members[0].id,{goods_id:goodsId,count:1,address_id:address.id,request_id:crypto.randomUUID(),quote_hash:q2.result.quote_hash});
 const ship=lifecycle.ship(db,paid2.order_no,members[0].id,'SF123456');
 check('ship paid order with tracking',ship.status===2 && ship.tracking_no==='SF123456',{ship});
 const receipt=lifecycle.confirmReceipt(db,paid2.order_no,members[0].id);
 check('confirm receipt shipped order',receipt.status===3,{receipt});
const wrongReceipt=(()=>{try{lifecycle.confirmReceipt(db,paid2.order_no,members[0].id);return null;}catch(e){return {code:e.businessCode,msg:e.message};}})();
check('receipt is not repeatable',wrongReceipt?.code===400,{wrongReceipt});
 // Aftersale on paid order -> admin approve refund.
 const q3=shop.quote(db,members[0].id,{goodsId,count:1,addressId:address.id});
 const paid3=shop.purchase(db,members[0].id,{goods_id:goodsId,count:1,address_id:address.id,request_id:crypto.randomUUID(),quote_hash:q3.result.quote_hash});
 const aftersale=lifecycle.applyAftersale(db,paid3.order_no,members[0].id,'refund','batch1 aftersale','');
 const balanceBeforeReview=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 const stockBeforeReview=db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock;
 const review=lifecycle.reviewAftersale(db,aftersale.aftersale_id,true,'approved');
 const balanceAfterReview=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 const stockAfterReview=db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock;
 check('aftersale approve refunds and restores stock',review.status===1 && balanceAfterReview-balanceBeforeReview===paid3.total && stockAfterReview-stockBeforeReview===1,{review,balanceDelta:balanceAfterReview-balanceBeforeReview,stockDelta:stockAfterReview-stockBeforeReview});
const reject=(()=>{try{lifecycle.reviewAftersale(db,aftersale.aftersale_id,false,'reject again');return null;}catch(e){return {code:e.businessCode,msg:e.message};}})();
check('aftersale cannot be reviewed twice',reject?.code===409,{reject});
 // Refund callback idempotency.
 const callback={payment_no:'PAY-R14-'+crypto.randomUUID(),refund_no:'REF-R14-'+crypto.randomUUID(),amount_minor:1000,event_id:crypto.randomUUID(),status:'succeeded'};
 const paymentId=Number(db.prepare("INSERT INTO payment_log(payment_no,member_id,order_no,amount,amount_cents,payment_method,payment_status) VALUES(?,?,NULL,10,1000,'stripe','paid')").run(callback.payment_no,members[0].id).lastInsertRowid);
 const cbBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 // H1: 签名验证（与支付回调一致）
 const callbackSecret='r15-isolated-test-secret';
 const callbackSig=crypto.createHmac('sha256',callbackSecret).update(JSON.stringify(callback,Object.keys(callback).sort())).digest('hex');
 const cb1=lifecycle.handleRefundCallback(db,callback,callbackSig,callbackSecret);
 const cb2=lifecycle.handleRefundCallback(db,callback,callbackSig,callbackSecret);
 const cbAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(members[0].id).balance;
 check('refund callback applied once and idempotent',cbAfter-cbBefore===1000 && same(cb1,cb2),{cb1,cb2,delta:cbAfter-cbBefore});
const cbConflictPayload={...callback,amount_minor:2000,event_id:callback.event_id};
const cbConflictSig=crypto.createHmac('sha256',callbackSecret).update(JSON.stringify(cbConflictPayload,Object.keys(cbConflictPayload).sort())).digest('hex');
const cbConflict=(()=>{try{lifecycle.handleRefundCallback(db,cbConflictPayload,cbConflictSig,callbackSecret);return null;}catch(e){return {code:e.businessCode,msg:e.message};}})();
check('refund callback same event different body rejected',[400,409].includes(cbConflict?.code),{cbConflict});
 // Commission ledger: accrue, settle, never debit wallet.
 const commissionBalanceBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(members[1].id).balance;
 const accrue=commission.accrue(db,members[1].id,'order','R14-ORDER-1','JPY',5000);
 const accrueDup=commission.accrue(db,members[1].id,'order','R14-ORDER-1','JPY',5000);
 const commissionBalanceAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(members[1].id).balance;
 check('commission accrual does not touch wallet balance',accrue.duplicate===false && accrueDup.duplicate===true && commissionBalanceAfter===commissionBalanceBefore,{accrue,accrueDup,balanceDelta:commissionBalanceAfter-commissionBalanceBefore});
 const settle=commission.settle(db,members[1].id,5000,crypto.randomUUID());
 const settleReplay=commission.settle(db,members[1].id,5000,settle.request_id);
 const settleAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(members[1].id).balance;
 check('commission settle credits once and replays identically',settleAfter-commissionBalanceBefore===5000 && same(settle,settleReplay),{settle,settleReplay,delta:settleAfter-commissionBalanceBefore});
const settleOver=(()=>{try{commission.settle(db,members[1].id,999999,crypto.randomUUID());return null;}catch(e){return {code:e.businessCode,msg:e.message};}})();
check('commission settle rejects over-limit',settleOver?.code===400,{settleOver});
 // Legacy migration dry-run.
 const migration=migrate.dryRun(db);
 check('legacy migration dry-run marks ambiguous historical orders only',migration.scanned>0 && migration.marked>=0 && migration.marked<=migration.scanned,{migration});
 const migrationAgain=migrate.dryRun(db);
 check('legacy migration dry-run is repeatable',same(migration.marked,migrationAgain.marked),{first:migration.marked,second:migrationAgain.marked});
 // Snapshot evidence.
 fs.writeFileSync(path.join(resultDir,'summary.json'),JSON.stringify({passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length,run_id:context.runId,members:members.map(m=>m.id),goodsId,couponId,templateId},null,2));
 fs.writeFileSync(path.join(resultDir,'state.json'),JSON.stringify({orders:db.prepare('SELECT order_no,status,total,currency FROM goods_order WHERE member_id IN (?,?) ORDER BY id').all(members[0].id,members[1].id),refunds:db.prepare('SELECT * FROM goods_order_refund ORDER BY rowid').all(),aftersales:db.prepare('SELECT * FROM goods_order_aftersale ORDER BY id').all(),commission:db.prepare('SELECT * FROM commission_ledger ORDER BY id').all(),events:db.prepare('SELECT * FROM goods_order_event ORDER BY id').all()},null,2));
 db.close();
 if(checks.some(c=>!c.pass))process.exitCode=1;
})().catch(e=>{check('batch1 harness completed',false,{message:e.message});process.exitCode=1;});
