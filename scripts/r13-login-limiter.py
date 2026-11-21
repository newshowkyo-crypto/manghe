from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1];p=r/'src/api/lib/security.js';dest=r/'docs/evidence/r13-20261109-131855/source-before-security/src/api/lib/security.js';dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
s=p.read_text('utf8');a=s.index('function createLoginRateLimiter(');b=s.index('\nmodule.exports',a)
s=s[:a]+'''function createLoginRateLimiter(windowMs = 900000, maxAttempts = 5) {
  const attempts = new Map();
  const timer=setInterval(()=>{const now=Date.now();for(const [key,record] of attempts)if(now-record.start>windowMs && record.inflight===0)attempts.delete(key);},windowMs);
  timer.unref();
  function record(key){let value=attempts.get(key);if(!value || Date.now()-value.start>windowMs){value={start:Date.now(),failures:0,inflight:0};attempts.set(key,value);}return value;}
  return (req,res,next)=>{
    const ip=req.ip || req.connection.remoteAddress;
    const account=String(req.body?.mobile ?? req.body?.account ?? req.body?.username ?? req.body?.email ?? '').trim().toLowerCase();
    const accountKey=crypto.createHash('sha256').update(account).digest('hex');
    const accountRecord=record('account:'+accountKey),ipRecord=record('ip:'+ip);
    if(accountRecord.failures+accountRecord.inflight>=maxAttempts || ipRecord.failures+ipRecord.inflight>=maxAttempts*20){
      return res.status(429).json({code:429,msg:'登录尝试次数过多，请15分钟后再试'});
    }
    accountRecord.inflight++;ipRecord.inflight++;
    let businessCode;
    const original=res.json;
    res.json=function(body){businessCode=body?.code;res.json=original;return original.call(this,body);};
    res.once('finish',()=>{
      accountRecord.inflight--;ipRecord.inflight--;
      const success=res.statusCode<400 && [1,200].includes(businessCode);
      if(success)accountRecord.failures=0;
      else{accountRecord.failures++;ipRecord.failures++;}
    });
    req.loginAttempts=accountRecord.failures+accountRecord.inflight;next();
  };
}
''' +s[b:]
p.write_text(s,encoding='utf8')
