const fs=require('fs'),path=require('path');
const {chromium}=require('D:/dev-tools/npm-global/node_modules/playwright');
const inv=require('./evidence/inventory.json'),conf=require('./evidence/local-runtime.json');
const out=path.join(__dirname,'evidence'),shot=path.join(out,'screenshots');fs.mkdirSync(shot,{recursive:true});
const results=[];let counter=0;
const fixtureRoute=p=>p.replace(/:id\?/g,'').replace(/:boxId/g,'8001').replace(/:box_id/g,'8001').replace(/:roomId/g,'audit-missing-room').replace(/:id/g,/\/box\//.test(p)?'8001':/protocol/.test(p)?'1':'1').replace(/\/$/,'')||'/';
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'D:/dev-tools/playwright-browsers/chromium-1255/chrome-win64/chrome.exe'});
 const tasks=[];
 for(const width of [390,320,430])for(const p of inv.h5Pages)tasks.push({...p,path:fixtureRoute(p.path),kind:'h5',auth:true,width,height:844,shot:width===390});
 for(const p of inv.h5Pages)tasks.push({...p,path:fixtureRoute(p.path),kind:'h5',auth:false,width:390,height:844,shot:true});
 for(const width of [1440,1280])for(const p of inv.adminPages)tasks.push({...p,kind:'admin',auth:true,width,height:900,shot:width===1440});
 async function worker(){
  for(;;){const index=counter++;const t=tasks[index];if(!t)return;const errors=[],responses=[],failed=[];
   const ctx=await browser.newContext({viewport:{width:t.width,height:t.height},locale:'es-MX',deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'});
   await ctx.addInitScript(({auth,kind,tokens})=>{localStorage.setItem('v6_locale','es-MX');localStorage.setItem('v6_geo_country','MX');localStorage.setItem('fo_muted','1');if(auth){if(kind==='admin'){localStorage.setItem('admin_token',tokens.admin);localStorage.setItem('admin_user',JSON.stringify({username:'audit_admin',id:1}));}else localStorage.setItem('token',tokens.member)}}, {auth:t.auth,kind:t.kind,tokens:conf.tokens});
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,250))});
   page.on('requestfailed',r=>failed.push({url:r.url().replace(/^http:\/\/127.0.0.1:\d+/,''),error:r.failure()?.errorText}));
   const pending=[];page.on('response',r=>{const u=r.url();if(/\/(api|admin)\//.test(u))pending.push((async()=>{try{const j=await r.json();if(r.status()>=400||(j.code&&!([0,1,200].includes(j.code))))responses.push({url:u.replace(/^http:\/\/127.0.0.1:\d+/,''),status:r.status(),code:j.code,msg:String(j.msg).slice(0,180)});}catch{if(r.status()>=400)responses.push({url:u,status:r.status()})}})());else if(r.status()>=400)responses.push({url:u.replace(/^http:\/\/127.0.0.1:\d+/,''),status:r.status()})});
   const url=(t.kind==='admin'?'http://127.0.0.1:5184':'http://127.0.0.1:5183/#')+t.path;
   const rec={...t,index,url};
   try{await page.goto(url,{waitUntil:'networkidle',timeout:18000});await page.waitForTimeout(550);await Promise.allSettled(pending);
    Object.assign(rec,await page.evaluate(()=>{
      const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};
      const selector=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+([...(e.classList||[])].slice(0,3).map(c=>'.'+c).join(''));
      const body=document.body.innerText;const overflow=[...document.querySelectorAll('body *')].filter(visible).filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2||r.left< -2}).slice(0,30).map(e=>({selector:selector(e),text:e.innerText?.slice(0,100),rect:{x:Math.round(e.getBoundingClientRect().x),width:Math.round(e.getBoundingClientRect().width)},cssOverflow:getComputedStyle(e).overflowX}));
      const clipped=[...document.querySelectorAll('button,label,.van-cell__title,.el-form-item__label,.el-menu-item')].filter(visible).filter(e=>e.scrollWidth>e.clientWidth+3&&getComputedStyle(e).overflowX!=='visible').slice(0,20).map(e=>({selector:selector(e),text:e.innerText?.slice(0,100)}));
      const images=[...document.images].filter(visible);const brokenImages=images.filter(e=>e.complete&&e.naturalWidth===0).map(e=>e.src).slice(0,20);
      const targets=[...document.querySelectorAll('button,a,[role="button"],input,select')].filter(visible);const smallTargets=targets.filter(e=>{const r=e.getBoundingClientRect();return r.width<24||r.height<24}).map(e=>({selector:selector(e),text:(e.innerText||e.getAttribute('aria-label')||'').slice(0,70)})).slice(0,30);
      const unlabeledInputs=[...document.querySelectorAll('input:not([type="hidden"]),textarea,select')].filter(visible).filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')).map(e=>({selector:selector(e),placeholder:e.getAttribute('placeholder')})).slice(0,20);
      const chinese=body.split('\n').filter(x=>/[\u4e00-\u9fff]/.test(x)).slice(0,30);
      return {actualUrl:location.href,lang:document.documentElement.lang,body:body.slice(0,14000),bodyLength:body.length,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,overflow,clipped,brokenImages,smallTargets,unlabeledInputs,chinese};
    }));
    if(t.shot){const filename=`${String(index).padStart(3,'0')}-${t.kind}-${t.auth?'auth':'guest'}-${t.width}-${t.path.replace(/[^\w]/g,'_')||'home'}.png`;await page.screenshot({path:path.join(shot,filename),fullPage:true,timeout:10000});rec.screenshot='screenshots/'+filename;}
   }catch(e){rec.scanError=e.message.slice(0,400)}
   rec.errors=[...new Set(errors)];rec.responses=responses;rec.failed=failed;results.push(rec);await ctx.close();
   if(results.length%20===0){fs.writeFileSync(path.join(out,'browser-progress.json'),JSON.stringify(results,null,2));console.log(`Scanned ${results.length}/${tasks.length}`)}
  }
 }
 await Promise.all([worker(),worker()]);await browser.close();results.sort((a,b)=>a.index-b.index);fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify({scanned:results.length,errors:results.filter(r=>r.errors?.length).length,apiErrors:results.filter(r=>r.responses?.length).length,chinese:results.filter(r=>r.chinese?.length).length,overflow:results.filter(r=>r.documentWidth>r.viewport+2).length,scanErrors:results.filter(r=>r.scanError).length}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
