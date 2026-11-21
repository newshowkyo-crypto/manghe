module.exports=async({browser,web,admins,password,state,db,dir,check})=>{
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const contexts=[];
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 async function until(fn){for(let i=0;i<100;i++){if(await fn())return;await sleep(50);}throw Error('Admin UI state not reached');}
 async function login(account,pwd){
  const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});contexts.push(context);
  const page=await context.newPage();await page.route('**/*',r=>new URL(r.request().url()).origin===web?r.continue():r.abort());
  try{
   await page.goto(web+'/login');await page.locator('input').first().fill(account.username);await page.locator('input[type=password]').fill(pwd);
   await page.locator('.login-box button').click();await page.waitForURL(u=>u.pathname!=='/login');
  }catch{throw Error('Synthetic admin form login failed');}
  return page;
 }
 try{
  const page=await login(admins[0],password),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(web+'/goods/index');await page.getByRole('button',{name:'新增',exact:true}).waitFor();
  const name='R13 browser merchandise '+crypto.randomUUID();
  await page.getByRole('button',{name:'新增',exact:true}).click();const dialog=page.locator('.el-dialog:visible');
  await dialog.locator('.el-form-item').filter({hasText:'商品名'}).locator('input').fill(name);
  await dialog.locator('.el-form-item').filter({hasText:'价格'}).locator('input').fill('1.99');
  await dialog.locator('.el-form-item').filter({hasText:'库存'}).locator('input').fill('3');
  const image=await require('sharp')({create:{width:4,height:4,channels:3,background:'#FFA933'}}).png().toBuffer();
  await dialog.locator('input[type=file]').setInputFiles({name:'synthetic-cover.png',mimeType:'image/png',buffer:image});
  await dialog.locator('.el-upload img').waitFor();
  await dialog.getByRole('button',{name:'确定',exact:true}).click();await dialog.waitFor({state:'hidden'});
  await until(()=>db.prepare('SELECT id FROM goods WHERE name=?').get(name));
  const row=db.prepare('SELECT id,price,stock,cover FROM goods WHERE name=?').get(name);
  const served=await page.request.get(web+row.cover);
  check('admin browser create with actual image upload and served cover',row.price===1.99 && row.stock===3 && row.cover.startsWith('/uploads/') && served.ok() && served.headers()['content-type']?.startsWith('image/png'),{id:row.id,price:row.price,stock:row.stock,cover:row.cover,served:served.status()});
  const record=page.locator('.el-table__body-wrapper tr').filter({hasText:name});await record.getByRole('button',{name:'编辑',exact:true}).click();
  await dialog.locator('.el-form-item').filter({hasText:'价格'}).locator('input').fill('2.99');await dialog.getByRole('button',{name:'确定',exact:true}).click();await dialog.waitFor({state:'hidden'});
  await until(()=>db.prepare('SELECT price FROM goods WHERE id=?').get(row.id)?.price===2.99);
  check('admin browser edit persists exact DB value',db.prepare('SELECT price FROM goods WHERE id=?').get(row.id).price===2.99,{id:row.id});
  const filter=page.locator('.filter-card .el-form-item').filter({hasText:'商品名'}).locator('input');
  await filter.fill(state.exportLabel);await page.getByRole('button',{name:'搜索',exact:true}).click();
  await until(async()=>/共\s*105\s*条/.test(await page.locator('.toolbar-right').innerText()));
  const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'导出',exact:true}).click();const download=await downloadEvent;
  const file=path.join(dir,'admin-export-105.csv');await download.saveAs(file);const csv=fs.readFileSync(file,'utf8');
  check('admin browser download contains all 105 filtered rows',csv.split('\n').length===106 && csv.includes(state.exportLabel),{rows:csv.split('\n').length-1,file:'admin-export-105.csv'});
  await page.screenshot({path:path.join(dir,'admin-goods-filtered.png')});
  const routeResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/admin/goods_menu/list');
  await page.goto(web+'/goods/menu');await routeResponse;
  check('changing admin route resets shared engine to actual new resource',!(await page.locator('.crud-engine').innerText()).includes(state.exportLabel),{route:'/goods/menu',api:'/admin/goods_menu/list'});
  await page.goto(web+'/goods/index');await page.getByRole('button',{name:'新增',exact:true}).waitFor();
  const filterAgain=page.locator('.filter-card .el-form-item').filter({hasText:'商品名'}).locator('input');await filterAgain.fill(name);await page.getByRole('button',{name:'搜索',exact:true}).click();
  const created=page.locator('.el-table__body-wrapper tr').filter({hasText:name});await created.getByRole('button',{name:'删除',exact:true}).click();
  await page.locator('.el-message-box__btns button.el-button--primary').click();await until(()=>!db.prepare('SELECT id FROM goods WHERE id=?').get(row.id));
  check('admin browser delete actually removes created row',!db.prepare('SELECT id FROM goods WHERE id=?').get(row.id),{id:row.id});
  const viewer=await login(admins[3],state.viewerPassword);await viewer.goto(web+'/goods/index');await viewer.locator('.el-table__body-wrapper tr').first().waitFor();
  await until(async()=>!(await viewer.locator('.el-table').getAttribute('aria-busy')));
  const buttons=await viewer.locator('.crud-engine button').allTextContents();
  check('viewer UI hides create/edit/delete/export actions',!buttons.some(text=>/新增|编辑|删除|导出/.test(text)),{buttons:buttons.map(s=>s.trim()).filter(Boolean)});
  await viewer.screenshot({path:path.join(dir,'admin-viewer-goods.png')});
  check('admin CRUD UI has no uncaught exceptions',errors.length===0,{errors});
 }finally{for(const context of contexts)await context.close();}
};
