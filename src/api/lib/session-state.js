const crypto=require('node:crypto');
function fingerprint(kind,record,secret){
 return crypto.createHmac('sha256',secret).update(`${kind}:${record.id}:${record.password || ''}:${record.session_version || 0}`).digest('hex');
}
function valid(kind,record,secret,state){
 if(typeof state!=='string' || !/^[a-f0-9]{64}$/.test(state))return false;
 return crypto.timingSafeEqual(Buffer.from(fingerprint(kind,record,secret),'hex'),Buffer.from(state,'hex'));
}
function ensureSchema(db){
 db.transaction(()=>{
  if(!db.prepare('PRAGMA table_info(admin)').all().some(c=>c.name==='session_version'))db.exec('ALTER TABLE admin ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0');
 }).immediate();
}
module.exports={fingerprint,valid,ensureSchema};
