module.exports=async function({browser,web,adminWeb,members,admins,password,db,dir,check}){
 const fs=require('node:fs'),path=require('node:path'),member=members[1],contexts=[],errors=[];
 async function pageAt(origin){const context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',serviceWorkers:'block'});contexts.push(context);const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());return page;}
 try{
  const page=await pageAt(web);await page.goto(web+'/#/login');await page.locator('.login input').first().fill(member.mobile);await page.locator('.login input[type=password]').fill(password);await page.locator('.login .btn-group button').first().click();await page.waitForURL(u=>!u.hash.includes('/login'));
  await page.goto(web+'/#/invite/withdraw');await page.waitForSelector('.withdraw-page .van-radio');
  const before=db.prepare('SELECT balance,freeze_balance FROM member WHERE id=?').get(member.id),beforeCount=db.prepare('SELECT COUNT(*) n FROM withdrawal WHERE member_id=?').get(member.id).n;
  await page.locator('.withdraw-page input.van-field__control').fill('100');
  let lost=false;await page.route('**/api/member/withdrawal?*',async route=>{if(!lost){lost=true;await route.fetch();await route.abort('failed');}else await route.continue()});
  const submit=page.locator('.withdraw-page button').last();await submit.click();await page.waitForFunction(()=>{const b=document.querySelector('.withdraw-page button:last-child');return b && !b.classList.contains('van-button--loading')});
  await submit.click();await page.waitForFunction(()=>document.querySelector('.withdraw-page input.van-field__control')?.value==='');
  const after=db.prepare('SELECT balance,freeze_balance FROM member WHERE id=?').get(member.id),latest=db.prepare('SELECT w.*,c.currency FROM withdrawal w JOIN withdrawal_contract c ON c.withdrawal_id=w.id WHERE member_id=? ORDER BY w.id DESC LIMIT 1').get(member.id);
  check('browser JPY wallet withdrawal uncertain response retries same intent once',lost && before.balance-after.balance===100 && after.freeze_balance-before.freeze_balance===100 && latest.amount===100 && latest.currency==='JPY' && latest.money_type==='balance' && db.prepare('SELECT COUNT(*) n FROM withdrawal WHERE member_id=?').get(member.id).n===beforeCount+1,{withdrawal:latest.id,delta:before.balance-after.balance,reserved:after.freeze_balance-before.freeze_balance});
  check('browser withdrawal amount uses actual wallet currency',!(await page.locator('.amount').innerText()).includes('.00') && !(await page.locator('.balance-info .label').innerText()).includes('佣金'),{display:await page.locator('.amount').innerText()});
  await page.screenshot({path:path.join(dir,'withdrawal-JPY-wallet.png')});
  const admin=await pageAt(adminWeb);await admin.setViewportSize({width:1365,height:900});await admin.goto(adminWeb+'/login');
  await admin.locator('input').first().fill(admins[0].username);await admin.locator('input[type=password]').fill(password);await admin.locator('.login-box button').click();await admin.waitForURL(u=>u.pathname!=='/login');
  await admin.goto(adminWeb+'/member/withdrawal');
  const row=admin.locator('.el-table__body tbody tr').filter({has:admin.locator('td').first().filter({hasText:new RegExp('^\\s*'+latest.id+'\\s*$')})});
  await row.waitFor();
  check('admin actual withdrawal UI shows JPY record contract',!(await row.innerText()).includes('历史金额待核') && !(await row.innerText()).includes('1.00'),{id:latest.id,row:await row.innerText()});
  await row.getByRole('button',{name:'拒绝并退回'}).click();await admin.locator('.el-message-box input').fill('R13 isolated browser rejection');await admin.locator('.el-message-box').getByRole('button',{name:/确定|OK/}).click();
  await admin.locator('.el-message-box').waitFor({state:'hidden'});
  await row.getByText('已拒绝',{exact:true}).waitFor();
  const restored=db.prepare('SELECT balance,freeze_balance FROM member WHERE id=?').get(member.id);
  check('admin actual reject workflow refunds reserve once',restored.balance===before.balance && restored.freeze_balance===before.freeze_balance && db.prepare('SELECT status FROM withdrawal WHERE id=?').get(latest.id).status===2,{withdrawal:latest.id,available:restored.balance,reserved:restored.freeze_balance});
  await admin.screenshot({path:path.join(dir,'withdrawal-admin-rejected.png')});
  fs.writeFileSync(path.join(dir,'withdrawal-browser-evidence.json'),JSON.stringify({withdrawal:latest.id,member:member.id,errors,no_external_payout:true},null,2));
  check('withdrawal H5 and admin browser no uncaught exceptions',errors.length===0,{errors});
 }catch(error){
  for(const [i,context] of contexts.entries())for(const [j,page] of context.pages().entries()){
   await page.screenshot({path:path.join(dir,`withdrawal-failure-${i}-${j}.png`)}).catch(()=>{});
   fs.writeFileSync(path.join(dir,`withdrawal-failure-${i}-${j}.json`),JSON.stringify({url:page.url(),body:await page.locator('body').innerText().catch(()=>''),error:String(error.message)},null,2));
  }
  throw error;
 }finally{for(const context of contexts)await context.close();}
};
