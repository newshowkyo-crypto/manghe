const path=require('path'),fs=require('fs');
const conf=JSON.parse(fs.readFileSync(path.join(__dirname,'evidence/local-runtime.json'),'utf8'));
Object.assign(process.env,{MX_DB_PATH:conf.dbPath,DB_PATH:conf.dbPath,JWT_SECRET:conf.secret,V6_ISOLATED_TEST:'1',NODE_ENV:'test',HOST:'127.0.0.1',PORT:'3101',V6_PROFILE:'audit',CORS_ALLOW_NO_ORIGIN:'true',CORS_ORIGIN:'http://localhost:5183,http://127.0.0.1:5183,http://localhost:5184,http://127.0.0.1:5184',MX_ROAS_HEARTBEAT:'off',MX_PSP_MOCK:'on',DLOCAL_MOCK:'on',TPL_MODE:'mock',PAYOUT_MODE:'mock'});
require('../../src/api/index.js');
