module.exports=async({db,primary,secondary,admins,members,password,request,check})=>{
 const crypto=require('node:crypto'),bcrypt=require('bcryptjs');
 for(const [i,a] of admins.entries()){
  const r=await request(i<2?primary.base:secondary.base,'/admin/login',{username:a.username,password});
  a.token=r.data?.token;
  const role=a.token?JSON.parse(Buffer.from(a.token.split('.')[1],'base64url')).role:null;
  check('normal admin login role '+a.role,r.code===200 && role===a.role,{code:r.code,role});
  if(!a.token)throw Error('Synthetic admin login failed');
 }
 const [superadmin,admin,editor,viewer]=admins;
 for(const a of admins){
  const before=db.prepare('SELECT COUNT(*) n FROM goods').get().n;
  const r=await request(primary.base,'/admin/goods/create',{name:'R13 API CRUD '+a.role,price:1,stock:1,status:1},a.token);
  if(a.role==='viewer')check('viewer create denied with no data write',r.code===403 && db.prepare('SELECT COUNT(*) n FROM goods').get().n===before,{code:r.code});
  else{
   const id=r.data?.id,row=id?db.prepare('SELECT name,price FROM goods WHERE id=?').get(id):null;
   check(a.role+' real create and DB value',r.code===200 && row?.price===1,{code:r.code,id});
   const u=await request(primary.base,'/admin/goods/update',{id,price:2},a.token);
   check(a.role+' real update and DB value',u.code===200 && db.prepare('SELECT price FROM goods WHERE id=?').get(id)?.price===2,{code:u.code});
   const d=await request(primary.base,'/admin/goods/delete',{id},a.token);
   check(a.role+' delete policy and DB result',a.role==='editor'?d.code===403 && !!db.prepare('SELECT id FROM goods WHERE id=?').get(id):d.code===200 && !db.prepare('SELECT id FROM goods WHERE id=?').get(id),{code:d.code});
  }
 }
 const caps=await request(primary.base,'/admin/goods/capabilities',null,viewer.token);
 check('viewer capabilities only reads',caps.code===200 && !caps.data.operations.some(x=>['create','update','delete','export'].includes(x)),{operations:caps.data?.operations});
 const readonly=await request(primary.base,'/admin/money_log/create',{member_id:members[0].id,amount:1},superadmin.token);
 check('superadmin cannot mutate read-only fund ledger',readonly.code===403,{code:readonly.code});
 const denied=await request(primary.base,'/admin/system_bank/list',null,admin.token);
 check('resource-action pairing does not grant other tables',denied.code===403,{code:denied.code});
 const groupRulesBefore=db.prepare('SELECT rules FROM auth_group WHERE id=?').get(editor.group).rules;
 const specialWrite=await request(primary.base,'/admin/auth/permissions',{role_id:editor.group,permissions:[]},viewer.token);
 const maintenance=await request(primary.base,'/admin/data_clean/execute',{key:'risk_alert'},viewer.token);
 const complaint=await request(primary.base,'/admin/complaint/process',{id:2147483647,status:1},viewer.token);
 const stats=await request(primary.base,'/admin/statistics/user_game_summary',null,viewer.token);
 check('dedicated permissions/maintenance/complaint/statistics enforce current scope',specialWrite.code===403 && maintenance.code===403 && complaint.code===403 && stats.code===403 && db.prepare('SELECT rules FROM auth_group WHERE id=?').get(editor.group).rules===groupRulesBefore,{codes:[specialWrite.code,maintenance.code,complaint.code,stats.code]});
 const permitted=await request(primary.base,'/admin/auth/permissions',{role_id:editor.group,permissions:JSON.parse(groupRulesBefore)},superadmin.token);
 check('authorized specialized permission save persists exact rules',permitted.code===200 && db.prepare('SELECT rules FROM auth_group WHERE id=?').get(editor.group).rules===groupRulesBefore,{code:permitted.code});
 const label='R13 sortable export '+crypto.randomUUID(),expected=[];
 for(let i=0;i<105;i++)expected.push(Number(db.prepare('INSERT INTO goods(name,price,stock,status) VALUES(?,?,1,1)').run(label,i+1).lastInsertRowid));
 const params='?name='+encodeURIComponent(label)+'&limit=50&order_by=price&sort_order=ASC';
 const ids=[];
 for(let p=1;p<=3;p++){
  const r=await request(primary.base,'/admin/goods/list'+params+'&page='+p,null,superadmin.token);
  if(r.code!==0 || r.count!==105)throw Error('Controlled filtered pagination failed');ids.push(...r.data.map(row=>row.id));
 }
 check('admin filtered ascending pagination 105 exact identities',JSON.stringify(ids)===JSON.stringify(expected),{expected:105,actual:ids.length});
 const descending=await request(primary.base,'/admin/goods/list?name='+encodeURIComponent(label)+'&limit=100&order_by=price&sort_order=DESC',null,superadmin.token);
 check('admin sorting validates actual record order',descending.code===0 && descending.data[0]?.price===105 && descending.data[99]?.price===6,{first:descending.data?.[0]?.price,last:descending.data?.[99]?.price});
 const exported=[];
 for(let p=1;p<=2;p++){
  const r=await request(primary.base,'/admin/goods/export?name='+encodeURIComponent(label)+'&limit=100&page='+p+'&order_by=price&sort_order=ASC',null,superadmin.token);
  if(r.code!==0 || r.count!==105)throw Error('Controlled export failed');exported.push(...r.data.map(row=>row.id));
 }
 check('export beyond 100 rows no truncation or duplicates',JSON.stringify(exported)===JSON.stringify(expected),{expected:105,actual:exported.length});
 const forbiddenExport=await request(primary.base,'/admin/goods/export',null,viewer.token);
 const wrongSort=await request(primary.base,'/admin/goods/list?order_by=not_a_column',null,superadmin.token);
 const wrongPage=await request(primary.base,'/admin/goods/list?page=-1',null,superadmin.token);
 check('export and invalid sort/page refused',forbiddenExport.code===403 && wrongSort.code===400 && wrongPage.code===400,{codes:[forbiddenExport.code,wrongSort.code,wrongPage.code]});
 const noRow=await request(primary.base,'/admin/goods/update',{id:2147483647,price:1},superadmin.token);
 const noRowAudit=db.prepare("SELECT details FROM admin_audit_log WHERE admin_id=? AND action='update' AND resource='goods' AND resource_id='2147483647' ORDER BY id DESC LIMIT 1").get(superadmin.id)?.details;
 check('HTTP200 business rejection audited as failure',noRow.code===404 && noRowAudit && JSON.parse(noRowAudit).outcome==='failure',{businessCode:noRow.code});
 const original=db.prepare('SELECT rules FROM auth_group WHERE id=?').get(editor.group).rules;
 await request(primary.base,'/admin/auth_group/update',{id:editor.group,rules:'["goods"]'},superadmin.token);
 const downgraded=await request(primary.base,'/admin/goods/create',{name:'R13 must not create',price:1},editor.token);
 check('same session rule downgrade effective immediately',downgraded.code===403,{code:downgraded.code});
 await request(primary.base,'/admin/auth_group/update',{id:editor.group,rules:original},superadmin.token);
 await request(primary.base,'/admin/admin/update',{id:editor.id,group_id:viewer.group},superadmin.token);
 const moved=await request(primary.base,'/admin/goods/list',null,editor.token);
 await request(primary.base,'/admin/admin/update',{id:editor.id,group_id:editor.group},superadmin.token);
 const restored=await request(primary.base,'/admin/goods/list',null,editor.token);
 check('group change revokes old session even after restoration',[401,403].includes(moved.code) && [401,403].includes(restored.code),{codes:[moved.code,restored.code]});
 await request(primary.base,'/admin/admin/update',{id:viewer.id,status:0},superadmin.token);
 const disabled=await request(primary.base,'/admin/goods/list',null,viewer.token);
 await request(primary.base,'/admin/admin/update',{id:viewer.id,status:1},superadmin.token);
 const reenabled=await request(primary.base,'/admin/goods/list',null,viewer.token);
 check('disable/re-enable does not resurrect old admin session',disabled.code===403 && reenabled.code===401,{codes:[disabled.code,reenabled.code]});
 const fresh=await request(primary.base,'/admin/login',{username:viewer.username,password});viewer.token=fresh.data?.token;
 const newPassword=crypto.randomBytes(20).toString('hex');
 const changed=await request(primary.base,'/admin/admin/update',{id:viewer.id,password:newPassword},superadmin.token);
 const oldSession=await request(primary.base,'/admin/goods/list',null,viewer.token);
 const relogged=await request(secondary.base,'/admin/login',{username:viewer.username,password:newPassword});
 check('admin password change hashed and prior session revoked',changed.code===200 && oldSession.code===401 && relogged.code===200 && bcrypt.compareSync(newPassword,db.prepare('SELECT password FROM admin WHERE id=?').get(viewer.id).password),{codes:[changed.code,oldSession.code,relogged.code]});
 viewer.token=relogged.data?.token;
 const details=db.prepare("SELECT details FROM admin_audit_log WHERE admin_id=? AND action='update' AND resource='admin' AND resource_id=? ORDER BY id DESC LIMIT 1").get(superadmin.id,String(viewer.id))?.details;
 check('new password audit detail is redacted',details && JSON.parse(details).body?.password==='[REDACTED]' && !details.includes(newPassword),{redacted:true});
 const groupBefore=db.prepare('SELECT group_id FROM admin WHERE id=?').get(admin.id).group_id;
 await request(primary.base,'/admin/auth_group/update',{id:groupBefore,status:0},superadmin.token);
 const groupDisabled=await request(primary.base,'/admin/goods/list',null,admin.token);
 await request(primary.base,'/admin/auth_group/update',{id:groupBefore,status:1},superadmin.token);
 const groupRestored=await request(primary.base,'/admin/goods/list',null,admin.token);
 check('disabled group and re-enable revoke prior sessions',[401,403].includes(groupDisabled.code) && groupRestored.code===401,{codes:[groupDisabled.code,groupRestored.code]});
 const member=members[members.length-1],nextPassword=crypto.randomBytes(18).toString('hex');
 const memberChanged=await request(primary.base,'/api/member/change_password',{old_password:password,new_password:nextPassword},member.token);
 const memberRevoked=await request(primary.base,'/api/member/balance',null,member.token);
 const profileRevoked=await request(primary.base,'/api/auth/profile',null,member.token);
 const newLogin=await request(primary.base,'/api/auth/login',{mobile:member.mobile,password:nextPassword});
 check('member password change revokes both private and profile routes',memberChanged.code===200 && memberRevoked.code===401 && profileRevoked.code===401 && newLogin.code===200,{codes:[memberChanged.code,memberRevoked.code,profileRevoked.code,newLogin.code]});
 const image=await require('sharp')({create:{width:4,height:4,channels:3,background:'#FFA933'}}).png().toBuffer();
 async function upload(token,bytes,name){const form=new FormData();form.append('file',new Blob([bytes],{type:'image/png'}),name);return fetch(primary.base+'/admin/upload/image',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{},body:form}).then(r=>r.json());}
 const beforeUploads=db.prepare('SELECT COUNT(*) n FROM upload_file').get().n;
 const allowedUpload=await upload(superadmin.token,image,'fixture.png');
 const uploadRow=allowedUpload.data?.id?db.prepare('SELECT uploader_id,upload_type FROM upload_file WHERE id=?').get(allowedUpload.data.id):null;
 const served=allowedUpload.data?.url?await fetch(primary.base+allowedUpload.data.url):null;
 check('admin image upload decoded, recorded and served',allowedUpload.code===200 && uploadRow?.uploader_id===superadmin.id && served?.ok && served.headers.get('content-type')?.startsWith('image/png'),{code:allowedUpload.code,record:uploadRow,served:served?.status});
 const deniedUpload=await upload(viewer.token,image,'fixture.png');
 const invalidUpload=await upload(superadmin.token,Buffer.from('not an image'),'invalid.png');
 check('upload role and decode rejection have no extra records',[401,403].includes(deniedUpload.code) && invalidUpload.code===400 && db.prepare('SELECT COUNT(*) n FROM upload_file').get().n===beforeUploads+1,{codes:[deniedUpload.code,invalidUpload.code]});
 return {viewerPassword:newPassword,exportLabel:label};
};
