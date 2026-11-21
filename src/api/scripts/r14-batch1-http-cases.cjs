// R14 batch 1 HTTP cases: coupon/freight quote, purchase, cancel/ship/receipt,
// aftersale/refund, commission, migration dry-run via real API processes.
module.exports=async function({db,primary,secondary,members,request,check,callbackSecret}){
 const crypto=require('node:crypto'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const actor=members[0],jpy=members[1];
 // Fixture: synthetic goods, coupon, freight, address with country.
 const goodsId=Number(db.prepare('INSERT INTO goods(name,price,stock,status,cover) VALUES(?,199,500,1,?)').run('R14 HTTP synthetic merchandise','/assets/placeholders/goods.svg').lastInsertRowid);
 const templateId=Number(db.prepare("INSERT INTO coupon_template(name,type,value,min_amount,scope,total,per_limit,valid_days,status) VALUES('R14 HTTP coupon','cash',50,100,'goods',100,1,30,1)").run().lastInsertRowid);
 const couponId=Number(db.prepare("INSERT INTO member_coupon(member_id,template_id,status,obtained_at,expired_at) VALUES(?,?,1,datetime('now'),datetime('now','+30 days'))").run(actor.id,templateId).lastInsertRowid);
 db.prepare("DELETE FROM config_freight WHERE region='US'").run();
 db.prepare("INSERT INTO config_freight(region,price) VALUES('US',990)").run();
 // Use a dedicated address so the shared browser pipeline address is untouched.
 const addressId=Number(db.prepare("INSERT INTO member_address(member_id,consignee,mobile,province,city,district,detail,country,is_default) VALUES(?,'R14 HTTP','13800000000','US','US','US','R14 synthetic','US',0)").run(actor.id).lastInsertRowid);
 db.prepare("UPDATE currency_rate SET rate=20 WHERE from_code='CNY' AND to_code='JPY'").run();
 const q=await request(primary.base,'/api/pay/quote_goods',{goods_id:goodsId,count:2,address_id:addressId,coupon_id:couponId},actor.token);
 check('HTTP quote includes freight and coupon',q.code===200 && q.data.shipping_minor===990 && q.data.discount_minor===5000 && q.data.total===35790,{code:q.code,quote:q.data});
 const purchasePayload={goods_id:goodsId,count:2,address_id:addressId,coupon_id:couponId,request_id:crypto.randomUUID(),quote_hash:q.data.quote_hash};
 const before=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const buy=await request(primary.base,'/api/pay/buy_goods_to_warehouse',purchasePayload,actor.token);
 const after=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('HTTP purchase settles goods+freight-coupon',buy.code===200 && before-after===35790 && buy.data.total===35790,{code:buy.code,delta:before-after,buy:buy.data});
 const replay=await request(secondary.base,'/api/pay/buy_goods_to_warehouse',purchasePayload,actor.token);
 check('HTTP purchase cross-process replay',replay.code===200 && same(replay.data,buy.data),{code:replay.code});
 const couponRow=db.prepare('SELECT status FROM member_coupon WHERE id=?').get(couponId);
 check('HTTP coupon consumed once',couponRow.status===0,{couponRow});
 // Cancel paid order.
 const cancelState={balance:db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance,stock:db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock};
 const cancel=await request(primary.base,'/api/order/cancel/'+buy.data.order_no,{reason:'HTTP cancel'},actor.token);
 const cancelAfter={balance:db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance,stock:db.prepare('SELECT stock FROM goods WHERE id=?').get(goodsId).stock};
 check('HTTP cancel refunds and restores stock',cancel.code===200 && cancelAfter.balance-cancelState.balance===35790 && cancelAfter.stock-cancelState.stock===2,{code:cancel.code,cancel,delta:cancelAfter.balance-cancelState.balance});
 const cancelAgain=await request(primary.base,'/api/order/cancel/'+buy.data.order_no,{reason:'again'},actor.token);
 check('HTTP cancel is not repeatable',cancelAgain.code===400,{code:cancelAgain.code});
 // New paid order for ship/receipt.
 const q2=await request(primary.base,'/api/pay/quote_goods',{goods_id:goodsId,count:1,address_id:addressId},actor.token);
 const buy2=await request(primary.base,'/api/pay/buy_goods_to_warehouse',{goods_id:goodsId,count:1,address_id:addressId,request_id:crypto.randomUUID(),quote_hash:q2.data.quote_hash},actor.token);
 const ship=await request(primary.base,'/api/order/ship/'+buy2.data.order_no,{tracking_no:'SF123456'},actor.token);
 check('HTTP ship paid order',ship.code===200 && ship.data.status===2,{code:ship.code,ship});
 const receipt=await request(primary.base,'/api/order/confirm_receipt',{order_no:buy2.data.order_no},actor.token);
 check('HTTP confirm receipt',receipt.code===200 && receipt.data.status===3,{code:receipt.code,receipt});
 // Aftersale + admin review.
 const q3=await request(primary.base,'/api/pay/quote_goods',{goods_id:goodsId,count:1,address_id:addressId},actor.token);
 const buy3=await request(primary.base,'/api/pay/buy_goods_to_warehouse',{goods_id:goodsId,count:1,address_id:addressId,request_id:crypto.randomUUID(),quote_hash:q3.data.quote_hash},actor.token);
 const apply=await request(primary.base,'/api/order/aftersale/apply',{order_no:buy3.data.order_no,type:'refund',reason:'HTTP aftersale',images:''},actor.token);
 check('HTTP aftersale apply',apply.code===200 && apply.data.status===0,{code:apply.code,apply});
 const reviewBalance=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const review=await request(primary.base,'/api/order/aftersale/review',{aftersale_id:apply.data.aftersale_id,approve:true,note:'ok'},actor.token);
 const reviewAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('HTTP aftersale approve refunds',review.code===200 && reviewAfter-reviewBalance===buy3.data.total,{code:review.code,review,delta:reviewAfter-reviewBalance});
 // Refund callback.
 // R15 H1: 回调必须携带签名。测试通过 callback-handler.signPayload 生成合法签名。
 const callbackHandler=require('../lib/callback-handler');
 const cbSecret=callbackSecret||callbackHandler.DEFAULT_CALLBACK_SECRET||process.env.CALLBACK_SECRET;
 const sign=(payload)=>callbackHandler.signPayload(payload,cbSecret);
 const paymentNo='PAY-R14-HTTP-'+crypto.randomUUID(),refundNo='REF-R14-HTTP-'+crypto.randomUUID(),eventId=crypto.randomUUID();
 db.prepare("INSERT INTO payment_log(payment_no,member_id,order_no,amount,amount_cents,payment_method,payment_status) VALUES(?,?,NULL,10,1000,'stripe','paid')").run(paymentNo,actor.id);
 const cbBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 const cbPayload={payment_no:paymentNo,refund_no:refundNo,amount_minor:1000,event_id:eventId};
 const cb1=await request(primary.base,'/api/order/refund/callback',{payload:cbPayload,signature:sign(cbPayload)},actor.token);
 const cb2=await request(secondary.base,'/api/order/refund/callback',{payload:cbPayload,signature:sign(cbPayload)},actor.token);
 const cbAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(actor.id).balance;
 check('HTTP refund callback idempotent',cb1.code===200 && cb2.code===200 && same(cb1.data,cb2.data) && cbAfter-cbBefore===1000,{codes:[cb1.code,cb2.code],delta:cbAfter-cbBefore});
 const cbConflictPayload={payment_no:paymentNo,refund_no:'REF-CONFLICT-'+crypto.randomUUID(),amount_minor:1000,event_id:eventId};
 const cbConflict=await request(primary.base,'/api/order/refund/callback',{payload:cbConflictPayload,signature:sign(cbConflictPayload)},actor.token);
 check('HTTP refund callback conflict rejected',cbConflict.code===409,{code:cbConflict.code});
 // Commission.
 const commBefore=db.prepare('SELECT balance FROM member WHERE id=?').get(jpy.id).balance;
 const accrue=await request(primary.base,'/api/order/commission/accrue',{source_type:'order',source_id:'R14-HTTP-ORDER-1',currency:'JPY',amount_minor:5000},jpy.token);
 const accrueDup=await request(primary.base,'/api/order/commission/accrue',{source_type:'order',source_id:'R14-HTTP-ORDER-1',currency:'JPY',amount_minor:5000},jpy.token);
 const commAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(jpy.id).balance;
 check('HTTP commission accrual does not touch wallet',accrue.code===200 && accrueDup.data.duplicate===true && commAfter===commBefore,{codes:[accrue.code,accrueDup.code],delta:commAfter-commBefore});
 const settle=await request(primary.base,'/api/order/commission/settle',{amount_minor:5000,request_id:crypto.randomUUID()},jpy.token);
 const settleAfter=db.prepare('SELECT balance FROM member WHERE id=?').get(jpy.id).balance;
 check('HTTP commission settle credits once',settle.code===200 && settleAfter-commBefore===5000,{code:settle.code,settle,delta:settleAfter-commBefore});
 const settleOver=await request(primary.base,'/api/order/commission/settle',{amount_minor:999999,request_id:crypto.randomUUID()},jpy.token);
 check('HTTP commission settle over-limit rejected',settleOver.code===400,{code:settleOver.code});
 // Goods order list includes new statuses.
 const list=await request(primary.base,'/api/order/get_goods_order?status=3',null,actor.token);
 check('HTTP goods order list filters received status',list.code===200 && list.data.list.some(o=>o.order_no===buy2.data.order_no),{code:list.code,total:list.data?.total});
 // Foreign ownership.
 const foreignCancel=await request(primary.base,'/api/order/cancel/'+buy2.data.order_no,{reason:'foreign'},jpy.token);
 check('HTTP foreign cancel rejected',foreignCancel.code===404,{code:foreignCancel.code});
 // Blind-box guard still holds.
 const boxOrder=db.prepare('SELECT order_no FROM blind_box_order WHERE member_id=? LIMIT 1').get(actor.id);
 if(boxOrder){
  const boxCancel=await request(primary.base,'/api/order/cancel/'+boxOrder.order_no,{},actor.token);
  check('HTTP blind-box cancel still refused',boxCancel.code===400,{code:boxCancel.code});
 }
 return {goodsId,couponId,templateId,orderNos:[buy.data.order_no,buy2.data.order_no,buy3.data.order_no]};
};
