param([switch]$CoreOnly)
$ErrorActionPreference='Stop'
$packageDir=$PSScriptRoot
$projectRoot=Split-Path (Split-Path $packageDir -Parent) -Parent
$node='C:/Users/Administrator/AppData/Local/hermes/node/node.exe'
$python='D:/dev-tools/Python311/python.exe'
$statePath=Join-Path $packageDir 'CURRENT_RUN.json'
if(!(Test-Path -LiteralPath $statePath)){throw 'Run prepare_run.py first; no fallback to an old DB.'}
$state=Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
if($state.created_by -ne 'catpaw-r14-package/prepare_run.py' -or $state.status -notin @('PREPARED','REGRESSION_COMPLETED','REGRESSION_FAILED')){throw 'A fresh, explicitly prepared fixture is required; completed handoff evidence is read-only.'}
Set-Location -LiteralPath $projectRoot
$env:DB_PATH=$state.database
$env:RUN_ID=$state.run_id
$env:V6_PROFILE=$state.profile
$env:TEST_API_URL='http://127.0.0.1:'+$state.ports.api
$env:PATH=(Split-Path $node -Parent)+';D:/dev-tools/Node;'+$env:PATH
$allFlags=@('R13_GUARDS','R13_OPEN','R13_ROOMS','R13_WITHDRAWAL_ALIASES','R13_PRIZE','R13_ADMIN','R13_WITHDRAWAL','R13_BROWSER','R13_ROOMS_BROWSER','R13_ADMIN_BROWSER','R13_WITHDRAWAL_BROWSER','R13_LOGIN','R13_GAME_TRUTH','R13_DRAW_BROWSER','R13_PANORAMA','R14_BATCH1','R14_BATCH2')
foreach($name in $allFlags){Remove-Item -LiteralPath ('Env:'+$name) -ErrorAction SilentlyContinue}
foreach($name in @('R13_GUARDS','R13_OPEN','R13_PRIZE','R13_GAME_TRUTH')){Set-Item -LiteralPath ('Env:'+$name) -Value '1'}
if(!$CoreOnly){
 foreach($name in $allFlags | Where-Object {$_ -ne 'R13_PANORAMA'}){Set-Item -LiteralPath ('Env:'+$name) -Value '1'}
 foreach($app in @('h5','admin')){
  Push-Location -LiteralPath (Join-Path $projectRoot ('src/'+$app))
  try{
   $buildLog=Join-Path $state.evidence_dir ($app+'-build-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff')+'.log')
   $previousEAP=$ErrorActionPreference
   $ErrorActionPreference='Continue'
   & $node (Join-Path $projectRoot ('src/'+$app+'/node_modules/vite/bin/vite.js')) build *>&1 | Out-File -LiteralPath $buildLog -Encoding utf8
   $buildExit=$LASTEXITCODE
   $ErrorActionPreference=$previousEAP
   if($buildExit -ne 0){throw ($app+' build failed; business regression did not run.')}
  }finally{Pop-Location}
 }
}
$state.status='RUNNING';$state | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $statePath -Encoding UTF8
$log=Join-Path $state.evidence_dir ('regression-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff')+'.log')
$exitCode=1
try{
 & $node src/api/scripts/r13-verify-shop.cjs *> $log
 $exitCode=$LASTEXITCODE
}finally{
 $state.status=if($exitCode -eq 0){'REGRESSION_COMPLETED'}else{'REGRESSION_FAILED'}
 $state | Add-Member -NotePropertyName last_log -NotePropertyValue $log -Force
 $state | Add-Member -NotePropertyName last_exit_code -NotePropertyValue $exitCode -Force
 $state | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $statePath -Encoding UTF8
}
Write-Output ('Existing scoped regression exit '+$exitCode+'; '+$log)
Write-Output 'This does not execute the remaining 43 parent acceptances. Continue EXECUTION_GUIDE batches 0-7.'
exit $exitCode
