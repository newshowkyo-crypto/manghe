module.exports=async function({browser,web,members,password,db,dir,primary,request,check}){
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const owner=members[0],guest=members[1],errors=[],contexts=[];
 const paid=await request(primary.base,'/api/order/create',{box_id:92,buy_count:3,request_id:crypto.randomUUID()},owner.token);
 const draw=await request(primary.base,'/api/order/draw',{order_no:paid.data?.order_no},owner.token);
 if(draw.code!==200)throw Error('Browser welfare gifts not earned');
 const giftIds=draw.data.prizes.map(p=>p.id).sort((a,b)=>b-a).slice(0,2);
 async function login(member){
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',serviceWorkers:'block'});contexts.push(context);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===web?r.continue():r.abort());
  await page.goto(web+'/#/login');await page.locator('.login input').first().fill(member.mobile);await page.locator('.login input[type=password]').fill(password);
  await page.locator('.login .btn-group button').first().click();await page.waitForURL(u=>!u.hash.includes('/login'));return page;
 }
 try{
  const page=await login(owner);await page.goto(web+'/#/welfare');await page.locator('.room-controls button').first().click();
  await page.locator('.gift-section button').first().click();await page.waitForSelector('.welfare-choose .gift-item');
  await page.locator('.gift-item').nth(0).click();await page.locator('.gift-item').nth(1).click();await page.locator('.action-bar button').click();
  await page.waitForSelector('.welfare-create');
  check('browser gift picker returns actual earned prize selection',await page.locator('.selected-gift').count()===2 && (await page.locator('.gift-section').innerText()).includes('#'+giftIds[0]) && (await page.locator('.gift-section').innerText()).includes('#'+giftIds[1]),{giftIds});
  const title='R13 Browser '+crypto.randomUUID().slice(0,8);
  await page.locator('.van-field input').nth(0).fill(title);await page.locator('input[type=password]').fill('2468');
  const future=new Date(Date.now()+3600000);const local=new Date(future.getTime()-future.getTimezoneOffset()*60000).toISOString().slice(0,16);
  await page.locator('input[type=datetime-local]').fill(local);await page.locator('textarea').fill('R13 isolated browser welfare');
  let lost=false;
  await page.route('**/api/welfare_room/create*',async route=>{if(!lost){lost=true;await route.fetch();await route.abort('failed');}else await route.continue()});
  await page.locator('.submit-bar button').click();await page.waitForFunction(()=>{const b=document.querySelector('.submit-bar button');return b && !b.classList.contains('van-button--loading')});
  await page.screenshot({path:path.join(dir,'welfare-create-lost-response.png')});
  const persisted=await page.evaluate(()=>sessionStorage.getItem('v6-welfare-create-intent'));
  check('browser welfare retry persists intent without room password',lost && persisted && !persisted.includes('2468') && !JSON.parse(persisted).room_password,{intentPersisted:!!persisted,passwordPersisted:!!persisted?.includes('2468')});
  await page.locator('.submit-bar button').click();await page.waitForURL(u=>u.hash.includes('/gameplay/welfare/details/'));
  await page.waitForSelector('.welfare-detail .room-gift');
  const room=db.prepare('SELECT * FROM welfare_room WHERE name=? AND created_by=?').all(title,owner.id);
  const roomId=room[0]?.id;
  check('browser timed room create retries exactly once with real escrow',room.length===1 && giftIds.every(id=>db.prepare('SELECT status FROM prize_record WHERE id=?').get(id).status===5) && await page.locator('.room-gift').count()===2,{roomId,newRooms:room.length,giftIds});
  await page.screenshot({path:path.join(dir,'welfare-room-created.png')});
  const guestPage=await login(guest);await guestPage.goto(web+'/#/gameplay/welfare/details/'+roomId);await guestPage.waitForSelector('.welfare-detail input[type=password]');
  await guestPage.locator('input[type=password]').fill('bad');await guestPage.locator('.welfare-detail section button').last().click();
  await guestPage.waitForFunction(()=>{const b=document.querySelector('.welfare-detail section button');return b && !b.classList.contains('van-button--loading')});
  check('browser wrong room password leaves no participant',db.prepare('SELECT COUNT(*) n FROM welfare_room_participant WHERE room_id=?').get(roomId).n===0,{roomId});
  await guestPage.locator('input[type=password]').fill('2468');await guestPage.locator('.welfare-detail section button').last().click();
  await guestPage.waitForFunction(name=>document.querySelector('.welfare-detail')?.textContent.includes(name), 'R13 synthetic JPY');
  check('browser valid private join persists and displays actual member',db.prepare('SELECT COUNT(*) n FROM welfare_room_participant WHERE room_id=? AND member_id=?').get(roomId,guest.id).n===1,{roomId,member:guest.id});
  db.prepare('UPDATE welfare_room SET draw_at=? WHERE id=?').run(new Date(Date.now()-1000).toISOString(),roomId);
  await guestPage.reload();await guestPage.waitForSelector('.room-gift');
  const rows=db.prepare('SELECT * FROM welfare_room_gift WHERE room_id=?').all(roomId),text=await guestPage.locator('body').innerText();
  check('browser due result matches real winner and transferred warehouse assets',rows.length===2 && rows.every(r=>r.winner_id===guest.id) && giftIds.every(id=>{const p=db.prepare('SELECT member_id,status FROM prize_record WHERE id=?').get(id);return p.member_id===guest.id && p.status===0}) && text.includes('R13 synthetic JPY') && await guestPage.locator('input[type=password]').count()===0,{roomId,winners:rows.map(r=>({prize:r.prize_id,member:r.winner_id}))});
  await guestPage.screenshot({path:path.join(dir,'welfare-room-settled.png')});
  for(const width of [360,430,1024]){await guestPage.setViewportSize({width,height:844});check('welfare result responsive '+width,await guestPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),{width});}
  fs.writeFileSync(path.join(dir,'welfare-browser-evidence.json'),JSON.stringify({roomId,giftIds,syntheticMembers:[owner.id,guest.id],errors,scope:'Create/select/private join/timed gift settlement; original visual parity not asserted'},null,2));
  check('welfare actual browser workflow no uncaught exceptions',errors.length===0,{errors});
 }finally{for(const context of contexts)await context.close();}
};
