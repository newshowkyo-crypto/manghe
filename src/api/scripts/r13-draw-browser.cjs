module.exports=async function({browser,web,members,password,db,dir,check}){
 const fs=require('node:fs'),path=require('node:path'),contexts=[],errors=[];
 const version=require('../lib/probability').getActiveVersion(db,92);
 const price=db.prepare('SELECT price FROM blind_box WHERE id=92').get().price;
 for(const member of members.slice(0,2)){
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',serviceWorkers:'block'});contexts.push(context);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>new URL(route.request().url()).origin===web?route.continue():route.abort());
  try{
   await page.goto(web+'/#/login');await page.locator('.login input').first().fill(member.mobile);await page.locator('.login input[type=password]').fill(password);await page.locator('.login .btn-group button').first().click();await page.waitForURL(u=>!u.hash.includes('/login'));
   await page.goto(web+'/#/box/92');await page.waitForSelector('.box-detail .detail-content');await page.locator('.snapshot-section button').click();await page.waitForSelector('.van-dialog');
   check('ordinary box browser snapshot uses real scoped hash '+member.currency,(await page.locator('.van-dialog').innerText()).includes(version.snapshot_hash),{expectedVersion:version.id});
   await page.locator('.van-dialog__confirm').click();await page.locator('.van-stepper__input').fill('2');await page.locator('.van-stepper__input').press('Tab');
   const before=db.prepare('SELECT balance FROM member WHERE id=?').get(member.id).balance;
   const orderCount=db.prepare('SELECT COUNT(*) n FROM blind_box_order WHERE member_id=?').get(member.id).n;
   let createLost=false,drawLost=false;
   await page.route('**/api/order/create?*',async route=>{if(!createLost){createLost=true;await route.fetch();await route.abort('failed')}else await route.continue()});
   await page.route('**/api/order/draw?*',async route=>{if(!drawLost){drawLost=true;await route.fetch();await route.abort('failed')}else await route.continue()});
   await page.locator('.buy-bar button.van-button').click();await page.waitForFunction(()=>{const button=document.querySelector('.buy-bar button.van-button');return button && !button.classList.contains('van-button--loading')});
   await page.reload();await page.waitForSelector('.box-detail .detail-content');
   check('ordinary box browser purchase intent survives reload '+member.currency,await page.locator('.van-stepper__input').inputValue()==='2' && await page.locator('.van-stepper__input').isDisabled(),{createResponseLost:createLost});
   await page.locator('.buy-bar button.van-button').click();await page.waitForURL(u=>u.hash.includes('/openBox/'));await page.locator('.open-box .van-empty button').waitFor();
   const orderNo=decodeURIComponent(page.url().split('/openBox/')[1]);
   check('ordinary paid draw lost response keeps same order retry page '+member.currency,drawLost && db.prepare('SELECT status FROM blind_box_order WHERE order_no=?').get(orderNo).status===2,{orderNo,drawResponseLost:drawLost});
   await page.locator('.open-box .van-empty button').click();await page.waitForSelector('.prize-card');
   const rows=db.prepare('SELECT * FROM prize_record WHERE order_no=? ORDER BY id').all(orderNo),order=db.prepare('SELECT * FROM blind_box_order WHERE order_no=?').get(orderNo),delta=before-db.prepare('SELECT balance FROM member WHERE id=?').get(member.id).balance;
   check('ordinary box actual browser purchase draw and replay assets '+member.currency,rows.length===2 && await page.locator('.prize-card').count()===2 && delta===(member.currency==='JPY'?Math.round(price/100*20)*2:price*2) && order.status===2 && db.prepare('SELECT COUNT(*) n FROM blind_box_order WHERE member_id=?').get(member.id).n===orderCount+1,{orderNo,delta,prizeIds:rows.map(r=>r.id)});
   await page.reload();await page.waitForSelector('.prize-card');
   check('ordinary box result reload does not redraw '+member.currency,db.prepare('SELECT COUNT(*) n FROM prize_record WHERE order_no=?').get(orderNo).n===2,{orderNo});
   await page.screenshot({path:path.join(dir,'ordinary-draw-'+member.currency+'.png')});
  }catch(error){await page.screenshot({path:path.join(dir,'ordinary-draw-failure-'+member.currency+'.png')}).catch(()=>{});throw error;}
 }
 check('ordinary draw browser no uncaught exceptions',errors.length===0,{errors});
 for(const context of contexts)await context.close();
};
