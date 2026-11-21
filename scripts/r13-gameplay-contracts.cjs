// Read only the named cached public-client chunks; never inspect session/credential files.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),active=JSON.parse(fs.readFileSync(path.join(root,'docs/catpaw-r13-package/ACTIVE_RUN.json'),'utf8'));
const chunks=path.resolve(root,'../github/v6max-probe/chunks');
const parser=require('../src/h5/node_modules/@babel/parser');
const traverse=require('../src/h5/node_modules/@babel/traverse').default;
function walk(node,fn){if(!node || typeof node!=='object')return;fn(node);for(const [key,value] of Object.entries(node)){if(['loc','start','end'].includes(key))continue;if(Array.isArray(value))for(const child of value)walk(child,fn);else if(value && typeof value==='object')walk(value,fn);}}
function apiExports(file){
 const source=fs.readFileSync(file,'utf8'),ast=parser.parse(source,{sourceType:'module'}),functions=new Map(),exports=new Map();
 walk(ast,n=>{if(n.type==='FunctionDeclaration'){const text=source.slice(n.start,n.end);const match=text.match(/url\s*:\s*["']([^"']+)["']/);if(match)functions.set(n.id.name,{endpoint:match[1],method:/method\s*:\s*["']post/i.test(text)?'POST':'GET'});}});
 walk(ast,n=>{if(n.type==='ExportNamedDeclaration')for(const spec of n.specifiers || [])if(functions.has(spec.local.name))exports.set(spec.exported.name,functions.get(spec.local.name));});return exports;
}
const names=fs.readdirSync(chunks).filter(n=>/^pages-(home-(boxDetails|openBox|yfs-|ddp-|lord-|luckyBag-|ring-|pt-|ranking-|welfarePool-)|tabbar-welfare\.|welfare-)/.test(n));
const output=[];
for(const name of names){
 const source=fs.readFileSync(path.join(chunks,name),'utf8'),ast=parser.parse(source,{sourceType:'module'}),bindings=new Map();
 for(const node of ast.program.body){if(node.type!=='ImportDeclaration')continue;const target=path.resolve(chunks,node.source.value);if(!fs.existsSync(target) || !/Api\./i.test(node.source.value))continue;
  const exp=apiExports(target);for(const spec of node.specifiers)if(spec.type==='ImportSpecifier' && exp.has(spec.imported.name))bindings.set(spec.local.name,{...exp.get(spec.imported.name),from:path.basename(target)});
 }
 const calls=[];traverse(ast,{CallExpression(p){const n=p.node;if(n.callee.type!=='Identifier' || !bindings.has(n.callee.name))return;const binding=p.scope.getBinding(n.callee.name);if(binding?.path.node.type!=='ImportSpecifier')return;
  const declarations=[];for(const arg of n.arguments){const id=arg.type==='Identifier'?arg:arg.type==='MemberExpression' && arg.object.type==='Identifier'?arg.object:null;if(!id)continue;const b=p.scope.getBinding(id.name);if(b?.path.node.type==='VariableDeclarator')declarations.push(source.slice(b.path.node.start,b.path.node.end));}
  calls.push({...bindings.get(n.callee.name),arguments:n.arguments.map(a=>source.slice(a.start,a.end)),argument_declarations:declarations,source_offset:n.start});}});
 output.push({file:name,sha256:crypto.createHash('sha256').update(source).digest('hex'),calls});
}
const out=path.join(root,'docs/evidence',active.run_id,'gameplay-public-call-contracts.json');fs.writeFileSync(out,JSON.stringify({local_cached_public_client_only:true,original_server_rules_not_proven:true,files:output},null,2));
console.log(JSON.stringify(output.map(f=>({file:f.file,calls:f.calls})),null,2));
