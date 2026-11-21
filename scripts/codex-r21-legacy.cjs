const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),s=JSON.parse(fs.readFileSync(path.join(root,'docs/codex-audit-r21-context/CURRENT_RUN.json'),'utf8'));
Object.assign(process.env,{DB_PATH:s.database,RUN_ID:s.run_id,V6_PROFILE:s.profile});require('../src/api/lib/test-config').getWriteContext({api:false});
const actors=require('../src/api/lib/fixture-actors').createActors(),Database=require('../src/api/node_modules/better-sqlite3'),db=new Database(s.database),tower=require('../src/api/lib/gameplay-tower');tower.ensureSchema(db);
const box=Number(db.prepare("INSERT INTO blind_box(name,price,status,box_type,type,total_box_count) VALUES('Codex R19 quantity',100,1,'6',6,10)").run().lastInsertRowid);
const goods=Number(db.prepare("INSERT INTO blind_box_goods(box_id,goods_name,rate,stock,status,prize_value) VALUES(?,'Codex quantity prize',100,5,1,100)").run(box).lastInsertRowid);
for(const level of [1,2])db.prepare("INSERT INTO tower_level(box_id,blind_box_id,level_no,prob_up,prob_same,prob_down,reward_type,reward_id,reward_qty,consecutive_up_threshold) VALUES(?,?,?,100,0,0,'consecutive_up_bonus',?,3,1)").run(box,box,level,goods);
let result,error;try{result=tower.challenge(db,actors.primary.id,box,{request_id:crypto.randomUUID()})}catch(e){error=e.businessCode||e.code||e.message}
const stock=db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goods).stock;
const prizes=db.prepare('SELECT COUNT(*) n FROM prize_record WHERE member_id=? AND box_id=?').get(actors.primary.id,box).n;
const progress=db.prepare('SELECT * FROM tower_member_progress WHERE member_id=? AND box_id=?').get(actors.primary.id,box);
const report={run_id:s.run_id,scope:'Private independent DB invalid/legacy config rejection',error:error||null,result:result||null,stockBefore:5,stockAfter:stock,prizes,progress:progress||null,passed:!!error&&stock===5&&prizes===0&&!progress};
fs.writeFileSync(path.join(s.evidence_dir,'tower-legacy-type-rejection.json'),JSON.stringify(report,null,2));db.close();console.log(JSON.stringify(report));process.exitCode=report.passed?0:1;
