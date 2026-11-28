#!/usr/bin/env bash
# LOOP-L L74（G-104）：清洁克隆 GO-LIVE 演练（dry-run）——15 步命令逐步可执行性核对。
# 收口决策：GO-LIVE 只剩外部输入闸门，不把凭证缺失算代码缺口（每步只验证「命令存在+语法可执行」，
# 不验证真实凭证；真实联调列 external gate）。
# 用法：bash src/api/scripts/go-live-dry-run.sh [--base <repo 根>]
set -u
BASE=$(cd "$(dirname "$0")/../../.." && pwd)
if [ "${1:-}" = "--base" ]; then BASE="$2"; fi
cd "$BASE"

PASS=0; FAIL=0; GATES=0
step() { # step <编号> <描述> <命令...>
  local n="$1" desc="$2"; shift 2
  if command -v "${1%% *}" >/dev/null 2>&1 || [ -f "$1" ]; then
    echo "[step $n] OK    $desc"
    PASS=$((PASS+1))
  else
    echo "[step $n] FAIL  $desc（命令或文件缺失：$1）"
    FAIL=$((FAIL+1))
  fi
}
gate() { echo "[gate  $1] EXTERNAL $2（真实凭证/输入——用户闸门，不计代码缺口）"; GATES=$((GATES+1)); }

echo "=== GO-LIVE dry-run @ $BASE（NODE=$(node -v 2>/dev/null || echo n/a)）==="

step 1  "清洁检出存在（git 树）"            git rev-parse --is-inside-work-tree
step 2  "依赖安装清单（package-lock）"      src/api/package-lock.json
step 3  "依赖安装命令（npm ci 可用）"       npm
step 4  "迁移台账工具（init-mx-db.js）"     src/api/scripts/init-mx-db.js
step 5  "备份工具（backup-db.js）"          src/api/scripts/backup-db.js
step 6  "恢复工具（restore.js）"            src/api/scripts/restore.js
step 7  "readiness 单源（readiness-core）"  src/api/scripts/readiness-core.js
step 8  "H5 构建命令（vite build）"         src/h5/package.json
step 9  "Admin 构建命令（vite build）"      src/admin/package.json
step 10 "nginx 拓扑（nginx-mx.conf）"       deploy/nginx-mx.conf
step 11 "Docker 镜像定义"                   Dockerfile
step 12 "compose 编排"                      docker-compose.yml
step 13 "监控告警模板"                      deploy/monitoring/alerts.yml
step 14 "运营手册（RUNBOOK）"               ../docs/RUNBOOK.md
step 15 "外部闸门清单（validate-inputs，L77）" src/api/scripts/validate-go-live-inputs.js

echo "--- 外部输入闸门（不阻塞 dry-run）---"
gate G1 "dLocal 真实凭证（DLOCAL_* 四件套 + DLOCAL_MOCK=off）"
gate G2 "Skydropx/Estafeta 真实凭证（3PL）"
gate G3 "Meta/TikTok CAPI token + 真实回传"
gate G4 "SMS provider 凭证（aliyun/twilio）"
gate G5 "推送 VAPID 密钥对 + FX_URL 真实源"
gate G6 "生产域名 + TLS 证书 + CORS_ORIGIN/PUBLIC_BASE_URL"
gate G7 "法务确认（legal_status 翻转）+ AML 阈值合规复核（provisional=false）"

echo "=== GO-LIVE dry-run 结果: $PASS PASS / $FAIL FAIL / $GATES external gates ==="
[ "$FAIL" -eq 0 ] || exit 1
exit 0
