// Consistent seed copy inside the explicitly owned run; never deletes an old DB.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Database=require('better-sqlite3');
const context=require('../lib/test-config').getWriteContext({api:false});
const tag=crypto.randomUUID();
const dst=process.env.DST_DB || path.join(context.evidenceDir,'seed-copy-'+tag+'.db');
if(process.env.SRC_DB && fs.realpathSync(process.env.SRC_DB)!==context.dbPath)throw Error('SRC_DB must be the configured isolated source');
if(!path.isAbsolute(dst) || fs.existsSync(dst))throw Error('DST_DB must be a new absolute path');
const parent=fs.realpathSync(path.dirname(dst));
if(parent!==context.evidenceDir)throw Error('Seed destination must stay within this run');
const db=new Database(context.dbPath,{readonly:true});
db.backup(dst).then(()=>{
 db.close();const copy=new Database(dst,{readonly:true});
 const integrity=copy.pragma('integrity_check',{simple:true});copy.close();
 const report={source:context.dbPath,destination:dst,consistent_backup:true,integrity,sha256:crypto.createHash('sha256').update(fs.readFileSync(dst)).digest('hex'),oldFilesDeleted:false};
 fs.writeFileSync(path.join(context.evidenceDir,'seed-copy-'+tag+'.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({consistentBackup:true,integrity,oldFilesDeleted:false}));
 if(integrity!=='ok')process.exitCode=1;
}).catch(e=>{try{db.close();}catch{}console.error(e.code || 'Seed backup failed');process.exitCode=1;});
