const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'../..');
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).filter(e=>!['node_modules','fixtures','dist'].includes(e.name)).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const psrc=fs.readFileSync(path.join(root,'src/admin/src/registry/pages.js'),'utf8');
const pages=new Function(psrc.replace(/export (?=(const|function))/g,'').replace(/export default PAGES;?/,'')+';return PAGES')();
const src=fs.readFileSync(path.join(root,'src/h5/src/router/index.js'),'utf8');
const h5=[...src.matchAll(/\{\s*path:\s*'([^']*)',\s*name:\s*'([^']*)',\s*component:\s*\(\)\s*=>\s*import\('([^']+)'\)/g)].map(m=>({path:m[1]?m[1].startsWith('/')?m[1]:'/'+m[1]:'/',name:m[2],component:m[3]}));
const files=walk(path.join(root,'src/api')).filter(f=>!f.includes('node_modules')&&!f.includes('fixtures')&&f.endsWith('.js'));
const apiRoutes=files.filter(f=>f.includes(path.sep+'routes'+path.sep)).flatMap(f=>{const text=fs.readFileSync(f,'utf8');return [...text.matchAll(/router\.(get|post|put|patch|delete|all)\s*\(\s*(['"`])([^'"`]+)\2/g)].map(m=>({file:path.relative(root,f).replace(/\\/g,'/'),line:text.slice(0,m.index).split('\n').length,method:m[1].toUpperCase(),path:m[3]}))});
const locales=['es-MX','es-419','en-US'];const flatten=(o,p='')=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==='object'?flatten(v,p+k+'.'):[[p+k,v]]);
const localeData={};for(const l of locales){const json=JSON.parse(fs.readFileSync(path.join(root,'src/h5/src/locales/'+l+'.json'),'utf8'));localeData[l]=Object.fromEntries(flatten(json));}
const keys=new Set(Object.values(localeData).flatMap(Object.keys));const localIssues=[];
for(const l of locales)for(const k of keys){const v=localeData[l][k];if(v===undefined||v===''||/[\u4e00-\u9fff]/.test(String(v)))localIssues.push({locale:l,key:k,kind:v===undefined?'missing':v===''?'empty':'chinese',value:v})}
const result={adminPages:pages,h5Pages:h5,apiRoutes,apiRouteDeclarations:apiRoutes.length,h5Vue:walk(path.join(root,'src/h5/src')).filter(f=>f.endsWith('.vue')).length,adminVue:walk(path.join(root,'src/admin/src')).filter(f=>f.endsWith('.vue')).length,testFiles:walk(path.join(root,'src/api/tests')).filter(f=>f.endsWith('.test.js')).length,localeIssues:localIssues};
fs.writeFileSync(path.join(__dirname,'evidence/inventory.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({admin:pages.length,h5:h5.length,apiDeclarations:apiRoutes.length,h5Vue:result.h5Vue,adminVue:result.adminVue,testFiles:result.testFiles,localeIssues:localIssues.length}));
