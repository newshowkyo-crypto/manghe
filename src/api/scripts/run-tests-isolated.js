const {spawn}=require('node:child_process');
require('../lib/test-config').getWriteContext({api:false});
require('../lib/test-config').getApiUrl(true);
const child=spawn(process.execPath,[require('node:path').join(__dirname,'r13-verify-shop.cjs')],{cwd:require('node:path').resolve(__dirname,'../../..'),env:{...process.env,R13_WITHDRAWAL:'1'},stdio:'inherit',windowsHide:true});
child.on('exit',(code)=>{process.exitCode=code===0?0:1;});
child.on('error',()=>{process.exitCode=1;});
