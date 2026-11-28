# LOOP-N N07：GO-LIVE dry-run PowerShell 入口——与 go-live-dry-run.sh 同一语义（步骤/闸门清单共享
# scripts/lib/go-live-steps.js 单一事实源，不内嵌第二份清单）。15 步命令逐步可执行性核对 +
# 9 external gates 声明；不验证真实凭证（真实联调列 external gate）。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File src\api\scripts\go-live-dry-run.ps1 [-Base <repo 根>] [-Docs <docs 仓根>]
# 编码：本文件必须带 UTF-8 BOM（Windows PowerShell 5.1 无 BOM 按 ANSI 读）；共享清单经 base64 传输避免控制台代码页毁坏中文
param(
  [string]$Base = "",
  [string]$Docs = "" # N09：docs 仓位置可覆盖（克隆目录名任意/含空格）
)
$ErrorActionPreference = 'Continue'

$entryDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$stepsLib = Join-Path $entryDir 'lib\go-live-steps.js'
if (-not (Test-Path $stepsLib)) { Write-Output "[fatal] missing steps lib: $stepsLib"; exit 2 }

# 从共享模块取步骤/闸门清单：node 输出 base64(JSON)——绕过 PowerShell 控制台编码，单一事实源
$probe = & node -e "const { STEPS, GATES } = require(process.argv[1]); console.log(Buffer.from(JSON.stringify({ STEPS, GATES }), 'utf8').toString('base64'));" $stepsLib 2>$null
if (-not $probe) { Write-Output "[fatal] steps lib parse failed"; exit 2 }
$rawJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String(($probe | Select-Object -Last 1).Trim()))
$defs = $rawJson | ConvertFrom-Json

# base 根解析：-Base 参数优先，缺省入口向上三层（<base>/src/api/scripts → base）
if ($Base -ne "") { $baseRoot = (Resolve-Path $Base).Path }
else { $baseRoot = (Resolve-Path (Join-Path $entryDir '..\..\..')).Path }
Set-Location $baseRoot
# docs 根：-Docs 覆盖（N09），缺省 base 旁的 docs（路径不存在不立即炸——step14/15 会按 FAIL 报告）
if ($Docs -ne "") { $docsRoot = (Resolve-Path $Docs).Path }
else { $docsRoot = Join-Path $baseRoot '..\docs' }

$nodeVer = "n/a"
try { $nodeVer = (& node -v 2>$null) } catch { }
Write-Output "=== GO-LIVE dry-run @ $baseRoot (NODE=$nodeVer, PowerShell entry) ==="

$pass = 0; $fail = 0
foreach ($s in $defs.STEPS) {
  $ok = $false; $detail = ""
  if ($s.kind -eq 'command') {
    $cmd = ($s.target -split ' ')[0]
    $found = Get-Command $cmd -ErrorAction SilentlyContinue
    if ($found) { $ok = $true } else { $detail = "command missing: $($s.target)" }
  }
  elseif ($s.kind -eq 'file') {
    # root=docs → 仓库根旁的 docs 仓库（双仓布局）；缺省 base 内
    if ($s.root -eq 'docs') { $p = Join-Path $docsRoot $s.target } else { $p = Join-Path $baseRoot ($s.target -replace '/', '\') }
    if (Test-Path $p) { $ok = $true } else { $detail = "file missing: $($s.target)" }
  }
  elseif ($s.kind -eq 'node-inputs') {
    # M21/N07：第 15 步真正执行输入校验——pending 不算代码缺口（exit 0），invalid 才 FAIL
    $sample = Join-Path $docsRoot 'templates\sample'
    if (Test-Path $sample) {
      & node (Join-Path $baseRoot ($s.target -replace '/', '\')) --dir $sample *> $null
      if ($LASTEXITCODE -eq 0) { $ok = $true; $detail = "(pending list in GO-LIVE 15)" }
      else { $detail = "inputs invalid (see validate output)" }
    } else {
      # 样例目录不在本检出：脚本在位即可（与 sh 语义一致）
      if (Test-Path (Join-Path $baseRoot ($s.target -replace '/', '\'))) { $ok = $true; $detail = "(sample dir not in this checkout)" }
      else { $detail = "file missing: $($s.target)" }
    }
  }
  if ($ok) { Write-Output "[step $($s.n)] OK    $($s.desc)"; $pass++ }
  else { Write-Output "[step $($s.n)] FAIL  $($s.desc) ($detail)"; $fail++ }
}

Write-Output "--- external input gates (non-blocking) ---"
foreach ($g in $defs.GATES) {
  Write-Output "[gate  $($g.id)] EXTERNAL $($g.desc)"
}

Write-Output "=== GO-LIVE dry-run result: $pass PASS / $fail FAIL / $($defs.GATES.Count) external gates ==="
if ($fail -gt 0) { exit 1 }
exit 0
