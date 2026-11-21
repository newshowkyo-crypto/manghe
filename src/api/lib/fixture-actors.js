// Fresh synthetic actors only; no old account credentials are read or reused.
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {getWriteContext}=require('./test-config');
function createActors(){
 const context=getWriteContext({api:false}),Database=require('better-sqlite3'),bcrypt=require('bcryptjs');
 const db=new Database(context.dbPath),password=crypto.randomBytes(24).toString('hex'),hash=bcrypt.hashSync(password,10),tag=crypto.randomUUID();
 const members=[],admins=[];
 try{
  db.transaction(()=>{
   for(const currency of ['CNY','JPY']){
    let mobile;do{mobile='188'+String(crypto.randomInt(10000000,100000000));}while(db.prepare('SELECT id FROM member WHERE mobile=?').get(mobile));
    const account='r13_'+currency+'_'+tag+'@example.invalid';
    const id=Number(db.prepare('INSERT INTO member(mobile,email,username,password,nickname,balance,freeze_balance,integral,status,currency_code) VALUES(?,?,?,?,?,1000000,0,10000,1,?)').run(mobile,account,'r13_'+currency+'_'+tag,hash,'R13 '+currency+' fixture',currency).lastInsertRowid);
    members.push({id,mobile,account,currency,password});
   }
   for(const [role,rules] of [['superadmin',['*']],['admin',['goods.*','member.list']],['editor',['goods.list','goods.detail','goods.create','goods.update']],['viewer',['goods']]]){
    const group=Number(db.prepare('INSERT INTO auth_group(name,rules,status) VALUES(?,?,1)').run('R13 '+role+' '+tag,JSON.stringify(rules)).lastInsertRowid);
    const username='r13_'+role+'_'+tag;
    const id=Number(db.prepare('INSERT INTO admin(username,password,nickname,group_id,status) VALUES(?,?,?,?,1)').run(username,hash,'R13 '+role,group).lastInsertRowid);
    admins.push({id,username,group,role,password});
   }
   db.exec('CREATE TABLE IF NOT EXISTS r13_fixture_identity(run_id TEXT PRIMARY KEY,marker TEXT NOT NULL)');
   db.prepare('INSERT OR IGNORE INTO r13_fixture_identity VALUES(?,?)').run(context.runId,crypto.randomUUID());
  }).immediate();
  const safe={run_id:context.runId,tag,members:members.map(({password,...m})=>m),admins:admins.map(({password,...a})=>a),credential_policy:'random password in caller memory; only bcrypt hash stored in isolated DB'};
  fs.writeFileSync(path.join(context.evidenceDir,'actors-'+tag+'.json'),JSON.stringify(safe,null,2));
  return {primary:members[0],secondary:members[1],members,admins,superadmin:admins[0],context};
 }finally{db.close();}
}
module.exports={createActors};
