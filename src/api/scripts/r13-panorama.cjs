// Evidence collection only. A captured route is never treated as a functional/visual PASS.
module.exports=async({browser,web,members,password,db,dir,check})=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=path.resolve(__dirname,'../../..');
 const coverage=JSON.parse(fs.readFileSync(path.join(path.dirname(dir),'coverage-map.json'),'utf8'));
 const output=path.join(dir,'h5-panorama');fs.mkdirSync(output);
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,locale:'zh-CN',serviceWorkers:'block'});
 const page=await context.newPage();await page.route('**/*',r=>new URL(r.request().url()).origin===web?r.continue():r.abort());
 await page.goto(web+'/#/login');await page.locator('.login input').first().fill(members[0].mobile);await page.locator('.login input[type=password]').fill(password);
 await page.locator('.login .btn-group button').first().click();await page.waitForURL(u=>!u.hash.includes('/login'));
 const order=db.prepare('SELECT order_no FROM blind_box_order WHERE member_id=? ORDER BY id DESC LIMIT 1').get(members[0].id);
 const goodsOrder=db.prepare('SELECT id FROM goods_order WHERE member_id=? ORDER BY id DESC LIMIT 1').get(members[0].id);
 const goods=db.prepare('SELECT goods_id FROM goods_order WHERE member_id=? ORDER BY id DESC LIMIT 1').get(members[0].id);
 const address=db.prepare('SELECT id FROM member_address WHERE member_id=? ORDER BY id LIMIT 1').get(members[0].id);
 const records=[];let current,network=[];const pending=new Set(),requestOwners=new Map();
 page.on('pageerror',e=>current?.exceptions.push(e.message));
 page.on('request',request=>{if(current)requestOwners.set(request,current);});
 page.on('response',response=>{
  const url=new URL(response.url());if(url.origin!==web || !url.pathname.startsWith('/api/'))return;
  const owner=requestOwners.get(response.request());
  const task=(async()=>{try{const data=await response.json();owner?.network.push({path:url.pathname,method:response.request().method(),http:response.status(),code:data.code});}catch{}})();
  pending.add(task);task.finally(()=>pending.delete(task));
 });
 try{
  for(const row of coverage.h5){
   current={id:row.id,original:row.original,exceptions:[],network:[],state:'synthetic member; read-only page entry; not complete actions or visual acceptance'};network=[];
   const query=new URLSearchParams();
   if(row.slug.includes('boxDetails') || row.slug.includes('pt__details') || row.slug.includes('welfarePoolDetail'))query.set('id','92');
   if(row.slug.includes('openBox') && order)query.set('order_no',order.order_no);
   if(row.slug.includes('goodsDetails') || row.slug.includes('confirmOrder'))query.set('id',String(goods.goods_id));
   if(row.slug.includes('orderDetails') && goodsOrder)query.set('order_id',String(goodsOrder.id));
   if(row.slug.includes('address__form') && address)query.set('id',String(address.id));
   if(row.slug==='shop__paySuccess'){
    const o=db.prepare('SELECT order_no FROM goods_order WHERE member_id=? ORDER BY id DESC LIMIT 1').get(members[0].id);if(o)query.set('order_no',o.order_no);
   }
   try{
    await page.goto(web+'/#'+row.original+(query.size?'?'+query:''));
    await page.waitForTimeout(500);
    await Promise.allSettled([...pending]);
    current.actualRoute=page.url().split('#')[1];
    current.dom=await page.evaluate(()=>({text:document.body.innerText.slice(0,6000),width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
     lang:document.documentElement.lang,dir:document.documentElement.dir,
     title:document.title,buttons:[...document.querySelectorAll('button')].map(b=>({text:b.innerText,disabled:b.disabled})),
     images:[...document.images].map(i=>({path:i.getAttribute('src')?.split('?')[0],loaded:i.complete && i.naturalWidth>0})),
     bodyStyle:{background:getComputedStyle(document.body).backgroundColor,font:getComputedStyle(document.body).fontFamily}}));
    current.businessFailures=current.network.filter(r=>r.code!==undefined && ![1,200].includes(r.code));
    current.horizontalOverflow=current.dom.scrollWidth>current.dom.width;
    await page.screenshot({path:path.join(output,row.id+'.png')});
    current.screenshot=row.id+'.png';
    current.visual='NOT_ACCEPTED: original entity/login/overlay state not yet aligned; no similarity percentage computed';
   }catch(e){current.collectionError=e.message;}
   records.push(current);fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(records,null,2));
  }
  check('67 H5 routes actual screenshot/DOM/network collected',records.length===67 && records.every(r=>r.screenshot),{captured:records.filter(r=>r.screenshot).length,exceptions:records.filter(r=>r.exceptions.length).map(r=>r.id),overflow:records.filter(r=>r.horizontalOverflow).map(r=>r.id),businessFailurePages:records.filter(r=>r.businessFailures?.length).map(r=>r.id),scope:'Evidence collection only, not 67 functional PASS'});
 }finally{await context.close();}
};
