const fs=require('fs'),path=require('path');const inv=require('./evidence/inventory.json');const root=path.resolve(__dirname,'../..'),source=fs.readFileSync(path.join(root,'src/api/index.js'),'utf8');
const mounts=[];for(const m of source.matchAll(/app\.use\(\s*(?:'([^']+)'\s*,\s*)?(?:authMiddleware,\s*)?require\('\.\/routes\/([^']+)'\)\s*\)/g))mounts.push({prefix:m[1]||'',file:'src/api/routes/'+m[2]+'.js'});mounts.push({prefix:'',file:'src/api/routes/callback-mx.js'});
const targets=[];for(const mount of mounts)for(const route of inv.apiRoutes.filter(r=>r.file===mount.file)){
 let endpoint=mount.prefix+route.path;endpoint=endpoint.replace(/:table/g,'member').replace(/:action/g,'list').replace(/:boxId|:box_id/g,'8001').replace(/:[a-zA-Z_]+/g,'audit-missing');
 if(/[()*?]/.test(endpoint)||!['POST','PUT','PATCH','DELETE'].includes(route.method))continue;
 targets.push({...route,endpoint});
}
async function main(){const out=[];for(const t of targets){try{const resp=await fetch('http://127.0.0.1:3101'+t.endpoint,{method:t.method,headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(6000)});const j=await resp.json().catch(()=>({}));out.push({...t,http:resp.status,code:j.code,msg:String(j.msg||'').slice(0,150)})}catch(e){out.push({...t,error:e.message})}}
 fs.writeFileSync(path.join(__dirname,'evidence/unauth-mutation-scan.json'),JSON.stringify(out,null,2));console.log(JSON.stringify({requests:out.length,unauth5xx:out.filter(r=>r.http>=500||r.code>=500),publicSuccess:out.filter(r=>[1,200].includes(r.code))},null,2));}
main();
