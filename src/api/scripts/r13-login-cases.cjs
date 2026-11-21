module.exports=async function({primary,members,password,request,check}){
 const actor=members[4],other=members[5];
 const normal=[];for(let i=0;i<7;i++)normal.push((await request(primary.base,'/api/auth/login',{mobile:actor.mobile,password})).code);
 check('successful logins do not exhaust shared-IP failure limit',normal.every(code=>code===200),{codes:normal});
 const failed=await Promise.all(Array.from({length:5},()=>request(primary.base,'/api/auth/login',{mobile:actor.mobile,password:'deliberately-invalid-synthetic-password'})));
 const blocked=await request(primary.base,'/api/auth/login',{mobile:actor.mobile,password});
 const separate=await request(primary.base,'/api/auth/login',{mobile:other.mobile,password});
 check('five actual failed logins block same account while another valid user can sign in',failed.every(r=>r.code===400) && blocked.code===429 && separate.code===200,{failedCodes:failed.map(r=>r.code),blocked:blocked.code,other:separate.code});
};
