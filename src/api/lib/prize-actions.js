const { id:validId } = require('./validate');
function fail(code,msg){throw Object.assign(new Error(msg),{businessCode:code});}
function owned(db,memberId,prizeId){
 const n=Number(prizeId);
 if(!validId(n).valid)fail(400,'ID de premio no válido.');
 const p=db.prepare('SELECT * FROM prize_record WHERE id=? AND member_id=?').get(n,memberId);
 if(!p)fail(404,'El premio no existe.');return p;
}
function safe(db,id,body){return db.transaction(()=>{
 const p=owned(db,id,body.prize_id), target=body.in_safe_box;
 if(target!==0 && target!==1)fail(400,'Estado de bóveda no válido.');
 if(p.status!==0)fail(400,'El estado del premio no permite usar la bóveda.');
 if(p.in_safe_box===target)fail(400,'El premio ya está en el estado solicitado de la bóveda.');
 db.prepare("UPDATE prize_record SET in_safe_box=?,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=0").run(target,p.id,id);
 return {prize_id:p.id,in_safe_box:target};
}).immediate();}
function transfer(db,id,body){return db.transaction(()=>{
 const p=owned(db,id,body.prize_id), to=Number(body.to_uid);
 if(p.status!==0)fail(400,'El estado del premio no permite regalarlo.');
 if(!validId(to).valid || to===id)fail(400,'Destinatario no válido.');
 if(!db.prepare('SELECT id FROM member WHERE id=? AND status=1').get(to))fail(404,'El destinatario no existe o está desactivado.');
 if(body.note!==undefined && (typeof body.note!=='string' || body.note.length>1000))fail(400,'Nota del regalo no válida.');
 db.prepare("UPDATE prize_record SET member_id=?,from_give_id=?,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=0").run(to,id,p.id,id);
 db.prepare("INSERT INTO prize_give_log(from_uid,to_uid,prize_id,note,created_at) VALUES(?,?,?,?,datetime('now'))").run(id,to,p.id,body.note || '');
 return {prize_id:p.id,to_uid:to};
}).immediate();}
function deliver(db,id,body){return db.transaction(()=>{
 const p=owned(db,id,body.prize_id),address=Number(body.address_id);
 if(p.status!==0)fail(400,'El estado del premio no permite el envío.');
 if(!validId(address).valid || !db.prepare('SELECT id FROM member_address WHERE id=? AND member_id=?').get(address,id))fail(404,'La dirección no existe.');
 db.prepare("UPDATE prize_record SET status=2,address_id=?,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=0").run(address,p.id,id);
 return {prize_id:p.id,status:2,address_id:address};
}).immediate();}
function receipt(db,id,body){return db.transaction(()=>{
 const p=owned(db,id,body.prize_id);
 if(p.status!==2)fail(400,'El estado del premio no permite confirmar la recepción.');
 db.prepare("UPDATE prize_record SET status=4,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=2").run(p.id,id);
 return {prize_id:p.id,status:4};
}).immediate();}
function handler(getDB,action,extra){return(req,res)=>{
 try{return res.json({code:200,msg:'Operación exitosa.',data:action(getDB(),req.user.id,{...req.body,...extra})});}
 catch(e){if(!e.businessCode)console.error('[prize-action]',e.code || 'STORAGE_ERROR');return res.json({code:e.businessCode || 500,msg:e.businessCode?e.message:'Error en la operación. Intenta de nuevo.',data:null});}
};}
module.exports={safe,transfer,deliver,receipt,handler};
