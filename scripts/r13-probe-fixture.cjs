// Internal preflight child. No credentials, tokens or response bodies are logged.
(async()=>{
 const base=new URL(process.env.TEST_API_URL || '');
 if(base.protocol!=='http:' || base.hostname!=='127.0.0.1' || base.pathname!=='/' || !process.env.FIXTURE_PROBE_SECRET)throw Error('Invalid fixture probe configuration');
 const response=await fetch(new URL('/__fixture/identity',base),{headers:{'X-Fixture-Probe':process.env.FIXTURE_PROBE_SECRET},signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw Error('Fixture probe refused');
 const value=await response.json();
 process.stdout.write(JSON.stringify({pid:value.pid,run_id:value.run_id,db_path:value.db_path,profile:value.profile,port:value.port,marker:value.marker}));
})().catch(()=>{process.stderr.write('Local fixture identity probe failed\n');process.exitCode=1;});
