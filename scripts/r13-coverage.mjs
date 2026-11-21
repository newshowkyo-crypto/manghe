import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import crypto from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const run=process.env.RUN_ID;if(!run || !/^[\w-]+$/.test(run))throw Error('Explicit RUN_ID required');
const out=path.join(root,'docs/evidence',run);if(!fs.existsSync(path.join(out,'bootstrap.json')))throw Error('Unknown run');
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
function rows(n,prefix){return read(n).split('\n').filter(l=>l.startsWith('| '+prefix)).map(l=>l.split('|').slice(1,-1).map(v=>v.trim()));}
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const router=read('src/h5/src/router/index.js'),routes=[];
for(const line of router.split('\n')){
 const route=line.match(/path:\s*'([^']*)'/),view=line.match(/import\('\.\.\/views\/([^']+)'\)/),name=line.match(/name:\s*'([^']+)'/),redirect=line.match(/redirect:\s*'([^']+)'/),named=line.match(/legacyDetail\('([^']+)'/);
 if(route)routes.push({path:route[1].startsWith('/')?route[1]:'/'+route[1],view:view?.[1],name:name?.[1],redirect:redirect?.[1],named:named?.[1],kind:line.includes('legacyOpenBox')?'openBox':line.includes('legacyAddress')?'addressEdit':null});
}
function resolve(original){
 const r=routes.find(r=>r.path===original && r.view) || routes.find(r=>r.path===original);if(!r)return null;
 if(r.view)return r;
 if(r.redirect)return resolve(r.redirect);
 if(r.named || r.kind)return routes.find(n=>n.name===(r.named || r.kind)) || null;
 return null;
}
function calls(view){if(!view)return [];const code=read('src/h5/src/views/'+view);return [...code.matchAll(/(?:originalApi|api)\.(get|post|put|delete|patch)\s*\(\s*(['"`])([^'"`\n]+)\2/g)].map(m=>({method:m[1].toUpperCase(),path:m[3],dynamic:m[3].includes('${')}));}
function leaf(o){return Object.values(o).reduce((s,v)=>s+(v && typeof v==='object'?leaf(v):1),0);}
const h5=rows('docs/catpaw-r13-package/H5_67.md','H5-').map(row=>{
 const [id,slug,original]=row,matched=resolve(original),dir=path.join(root,'src/probe/out/h5',slug);
 return {id,slug,original,route:matched?.path || null,view:matched?.view || null,calls:calls(matched?.view),
  source:{directory:path.relative(root,dir).replaceAll('\\','/'),files:fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>/^(shot|dom|tokens|viewport)\./.test(f)):[]},
  mapping_status:matched?.view?'MAPPED_STATIC':'UNRESOLVED',function_status:'TODO',visual_status:'TODO',ux_status:'TODO',locale_status:'TODO'};
});
const {PAGES}=await import(pathToFileURL(path.join(root,'src/admin/src/registry/pages.js')));
const admin=rows('docs/catpaw-r13-package/ADMIN_93.md','ADM-').map(row=>{
 const [id,group,name,original,candidate]=row,p=PAGES.find(p=>p.path===candidate) || PAGES.find(p=>p.name===name) || (id==='ADM-001'?PAGES.find(p=>p.path==='/dashboard'):null);
 return {id,group,name,original,route:p?.path || null,type:p?.type || null,table:p?.table || null,
  view:p?.component?'src/admin/src/views/'+p.component+'.vue':'src/admin/src/components/CrudEngine.vue',
  fields:p?.fields || null,mapping_status:p?'MAPPED_STATIC':'UNRESOLVED',function_status:'TODO',role_status:'TODO',visual_status:'EXTERNAL_PENDING_OR_SAVED_SAMPLE'};
});
const mounts=[...read('src/api/index.js').matchAll(/app\.use\('([^']+)'[^\n]+require\('\.\/routes\/([^']+)'\)/g)].map(m=>({base:m[1],module:m[2]}));
const api=[];
for(const f of files(path.join(root,'src/api/routes')).filter(f=>f.endsWith('.js'))){const module=path.basename(f,'.js');const code=fs.readFileSync(f,'utf8');for(const m of code.matchAll(/router\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/g)){
 const bases=mounts.filter(p=>p.module===module).map(p=>p.base);for(const base of bases)api.push({method:m[1].toUpperCase(),path:base+m[2],file:path.relative(root,f).replaceAll('\\','/'),runtime_status:'NOT_EXECUTED_BY_MAPPING'});
}}
const active=['zh-CN','zh-TW','en-US','es-419','ja-JP','es-ES','pt-BR','ko-KR','ar-AE'];
const locales=active.map(code=>({code,file:'src/h5/src/locales/'+code+'.json',leaves:leaf(JSON.parse(read('src/h5/src/locales/'+code+'.json'))),loaded_by:'src/h5/src/utils/i18n.js',semantic_status:'TODO'}));
const views=files(path.join(root,'src/h5/src/views')).filter(f=>f.endsWith('.vue')).map(f=>path.relative(path.join(root,'src/h5/src/views'),f).replaceAll('\\','/'));
const mapped=new Set(h5.map(p=>p.view).filter(Boolean));
const tasks=JSON.parse(read('docs/catpaw-r13-package/TASKS.json')).tasks;
const lock=JSON.parse(read('docs/catpaw-r13-package/TASK_BASELINE_LOCK.json'));
if(tasks.length!==49 || h5.length!==67 || admin.length!==93)throw Error('Scope denominator changed');
for(const t of tasks)if(t.acceptance!==lock[t.id]?.acceptance || t.independent_status!==lock[t.id]?.independent_status)throw Error('Immutable acceptance/review changed');
const report={run_id:run,kind:'STATIC_COVERAGE_NOT_FUNCTIONAL_ACCEPTANCE',scope:{tasks:49,h5:67,admin:93,gameplay:10,implementedViews:views.length},h5,admin,additionalViews:views.filter(v=>!mapped.has(v)),api,locales,
 game:rows('docs/catpaw-r13-package/GAMEPLAY_10.md','GAME-').map(r=>({id:r[0],name:r[1],original:r[2],function_status:'TODO'})),
 source_hashes:{router:crypto.createHash('sha256').update(router).digest('hex'),registry:crypto.createHash('sha256').update(read('src/admin/src/registry/pages.js')).digest('hex')}};
fs.writeFileSync(path.join(out,'coverage-map.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({scope:report.scope,h5Mapped:h5.filter(p=>p.view).length,adminMapped:admin.filter(p=>p.route).length,apiRoutes:api.length,localeCount:locales.length}));
