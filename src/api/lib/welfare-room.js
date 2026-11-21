const crypto=require('node:crypto'),bcrypt=require('bcryptjs');
const {bodyHash,findExisting,saveResult}=require('./idempotency');
function fail(code,msg){throw Object.assign(new Error(msg),{businessCode:code});}
function ensureSchema(db){
 const columns=new Set(db.prepare('PRAGMA table_info(welfare_room)').all().map(c=>c.name));
 for(const [name,type] of [['description','TEXT'],['draw_at','TEXT'],['settled_at','TEXT'],['settlement_policy','TEXT']])if(!columns.has(name))db.exec(`ALTER TABLE welfare_room ADD COLUMN ${name} ${type}`);
 db.exec(`CREATE TABLE IF NOT EXISTS welfare_room_gift(
  room_id INTEGER NOT NULL REFERENCES welfare_room(id),prize_id INTEGER NOT NULL REFERENCES prize_record(id),
  owner_id INTEGER NOT NULL REFERENCES member(id),winner_id INTEGER REFERENCES member(id),
  settled_at TEXT,PRIMARY KEY(room_id,prize_id));
 CREATE TABLE IF NOT EXISTS welfare_room_participant(
  room_id INTEGER NOT NULL REFERENCES welfare_room(id),member_id INTEGER NOT NULL REFERENCES member(id),
  joined_at TEXT NOT NULL DEFAULT(datetime('now')),PRIMARY KEY(room_id,member_id));
 CREATE INDEX IF NOT EXISTS idx_welfare_due ON welfare_room(status,draw_at);`);
}
function positive(value){return typeof value==='number' && Number.isSafeInteger(value) && value>0;}
function create(db,user,body){
 // The cached client proves timed gifts, not the original server's winner allocation.
 // This policy is explicit opt-in and stored per room; do not silently guess a production rule.
 const policy=process.env.WELFARE_SETTLEMENT_POLICY;
 if(policy!=='local_uniform_per_gift_v1')fail(501,'尚未配置已确认的福利房分配规则');
 const name=body.room_name ?? body.name,description=body.activity_intro ?? body.description ?? '';
 const password=body.room_password ?? body.password ?? '';
 const items=body.goods_list ?? body.prize_ids;
 const prizes=Array.isArray(items)?items.map(p=>typeof p==='object' && p!==null?p.id:p):[];
 if(typeof name!=='string' || !name.trim() || name.length>100 || typeof description!=='string' || description.length>1000)fail(400,'房间名称或说明不合法');
 if(typeof password!=='string' || (password && !/^.{4,6}$/u.test(password)))fail(400,'房间密码须为4至6位');
 if(!prizes.length || prizes.length>10 || prizes.some(p=>!positive(p)) || new Set(prizes).size!==prizes.length)fail(400,'须选择1至10个不同的本人仓库奖品');
 // An explicit timezone is required; never interpret a locale-dependent date silently.
 const raw=body.draw_at ?? body.lottery_condition;
 if(typeof raw!=='string' || !/(Z|[+-]\d{2}:\d{2})$/.test(raw) || !Number.isFinite(Date.parse(raw)))fail(400,'开奖时间须包含时区');
 const drawAt=new Date(raw).toISOString();
 if(Date.parse(drawAt)<=Date.now() || Date.parse(drawAt)>Date.now()+366*86400000)fail(400,'开奖时间须在未来一年内');
 const params={name:name.trim(),description,password,prizes:[...prizes].sort((a,b)=>a-b),draw_at:drawAt,settlement_policy:policy};
 const hash=bodyHash('welfare_create',params);
 const requestId=body.request_id===undefined?'legacy:'+hash:body.request_id;
 if(typeof requestId!=='string' || !requestId.trim() || requestId.length>128)fail(400,'request_id 不合法');
 return db.transaction(()=>{
  const existing=findExisting(db,user,'welfare_create',requestId);
  if(existing){if(existing.body_hash!==hash)fail(409,'request_id 已存在但内容不同');return JSON.parse(existing.result_json);}
  for(const id of prizes){const p=db.prepare('SELECT status,in_safe_box FROM prize_record WHERE id=? AND member_id=?').get(id,user);if(!p || p.status!==0 || p.in_safe_box)fail(400,'奖品不存在、不属于本人或当前不可赠送');}
  const roomId=Number(db.prepare(`INSERT INTO welfare_room(created_by,name,password,type,status,description,draw_at,settlement_policy) VALUES(?,?,?,2,1,?,?,?)`).run(user,params.name,password?bcrypt.hashSync(password,10):'',description,drawAt,policy).lastInsertRowid);
  for(const prize of prizes){
   const locked=db.prepare("UPDATE prize_record SET status=5,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=0 AND in_safe_box=0").run(prize,user);
   if(locked.changes!==1)fail(409,'奖品状态已变化');
   db.prepare('INSERT INTO welfare_room_gift(room_id,prize_id,owner_id) VALUES(?,?,?)').run(roomId,prize,user);
  }
  const result={id:roomId,room_id:roomId,draw_at:drawAt,prize_ids:prizes,settlement_policy:policy};
  saveResult(db,user,'welfare_create',requestId,hash,result);return result;
 }).immediate();
}
function join(db,user,body){return db.transaction(()=>{
 const id=Number(body.room_id);if(!positive(id))fail(400,'房间ID不合法');
 const room=db.prepare('SELECT * FROM welfare_room WHERE id=?').get(id);
 if(!room)fail(404,'房间不存在');
 if(room.status!==1 || !room.draw_at || Date.parse(room.draw_at)<=Date.now())fail(400,'房间未开放或报名已结束');
 if(room.created_by===user)fail(400,'发起人不能领取自己的福利');
 const existing=db.prepare('SELECT joined_at FROM welfare_room_participant WHERE room_id=? AND member_id=?').get(id,user);
 if(existing)return {room_id:id,joined:true,joined_at:existing.joined_at};
 const password=body.room_password ?? body.password ?? '';
 if(room.password && (typeof password!=='string' || !(room.password.startsWith('$2')?bcrypt.compareSync(password,room.password):room.password===password)))fail(400,'房间密码错误');
 const member=db.prepare('SELECT status FROM member WHERE id=?').get(user);if(!member || member.status!==1)fail(403,'会员不可参与');
 db.prepare('INSERT INTO welfare_room_participant(room_id,member_id) VALUES(?,?)').run(id,user);
 const row=db.prepare('SELECT joined_at FROM welfare_room_participant WHERE room_id=? AND member_id=?').get(id,user);
 return {room_id:id,joined:true,joined_at:row.joined_at};
}).immediate();}
function settle(db,id){return db.transaction(()=>{
 const room=db.prepare('SELECT * FROM welfare_room WHERE id=?').get(id);
 if(!room || room.status!==1 || !room.draw_at || Date.parse(room.draw_at)>Date.now())return false;
 if(room.settlement_policy!=='local_uniform_per_gift_v1')return false;
 const players=db.prepare('SELECT p.member_id FROM welfare_room_participant p JOIN member m ON m.id=p.member_id WHERE p.room_id=? AND m.status=1 ORDER BY p.member_id').all(id);
 const gifts=db.prepare('SELECT * FROM welfare_room_gift WHERE room_id=? ORDER BY prize_id').all(id);
 for(const gift of gifts){
  const winner=players.length?players[crypto.randomInt(players.length)].member_id:null;
  const changed=db.prepare("UPDATE prize_record SET member_id=?,status=0,from_give_id=?,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=5").run(winner || gift.owner_id,winner?gift.owner_id:null,gift.prize_id,gift.owner_id);
  if(changed.changes!==1)throw Error('WELFARE_RESERVED_PRIZE_CHANGED');
  if(winner)db.prepare("INSERT INTO prize_give_log(from_uid,to_uid,prize_id,note,created_at) VALUES(?,?,?,'welfare room settlement',datetime('now'))").run(gift.owner_id,winner,gift.prize_id);
  db.prepare("UPDATE welfare_room_gift SET winner_id=?,settled_at=datetime('now') WHERE room_id=? AND prize_id=?").run(winner,id,gift.prize_id);
 }
 db.prepare("UPDATE welfare_room SET status=2,settled_at=datetime('now') WHERE id=? AND status=1").run(id);return true;
}).immediate();}
function detail(db,id){
 settle(db,id);
 const room=db.prepare('SELECT * FROM welfare_room WHERE id=?').get(id);if(!room)fail(404,'房间不存在');
 const {password,...safe}=room;
 const players=db.prepare('SELECT m.id,m.nickname,m.avatar,p.joined_at FROM welfare_room_participant p JOIN member m ON m.id=p.member_id WHERE p.room_id=? ORDER BY p.joined_at,m.id').all(id);
 const gifts=db.prepare(`SELECT p.id,p.goods_name,p.goods_image,p.goods_level,p.prize_value,g.winner_id,m.nickname AS winner_nickname,g.settled_at
  FROM welfare_room_gift g JOIN prize_record p ON p.id=g.prize_id LEFT JOIN member m ON m.id=g.winner_id WHERE g.room_id=? ORDER BY p.id`).all(id);
 return {...safe,room_id:room.id,room_type:password?2:1,owner_id:room.created_by,have_password:!!password,players,player_count:players.length,goods:gifts,prizes:gifts,winners:gifts.filter(g=>g.winner_id!==null),legacy_unverified:!room.draw_at};
}
module.exports={ensureSchema,create,join,settle,detail};
