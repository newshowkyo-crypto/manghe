#!/usr/bin/env bash
# LOOP-L L12：部署 smoke——构建、迁移、启动、探针、失败自动停流量、回滚入口。
# 只做可逆动作；真实生产流量/域名/凭证由部署环境注入。任何一步失败 → 非零退出（部署器据此停止流量并回滚）。
#
# 用法（在 base/ 目录执行）：
#   MX_DB_PATH=/tmp/smoke-<ts>.db ./deploy/scripts/smoke.sh            # 完整 smoke（临时库）
#   MX_DB_PATH=<库> ./deploy/scripts/smoke.sh --skip-build             # 只做迁移+启动+探针
#   ./deploy/scripts/smoke.sh --dry-run                                # 只打印将执行的步骤，不执行
#
# 步骤：
#   1. 构建双端产物（vite build h5/admin）——失败即退出 2
#   2. 初始化/迁移临时库（init-mx-db --dev-fixtures；生产部署时运维改用生产形态命令）——失败退出 3
#   3. 启动 API（临时端口）——/health 30s 内不可达退出 4
#   4. readiness 探针——非 ready 不阻塞 smoke（开发态模拟通道如实报告），但响应必须是合法 JSON——失败退出 5
#   5. 冒烟请求：/api/fair/list 盒子列表 ≥1——失败退出 6
#   6. 优雅停机（/__test/shutdown 仅隔离实例；生产用 SIGTERM）——进程不退出退出 7
#   7. 端口释放核对——未释放退出 8
# 退出码：0=全过；2=构建失败；3=迁移失败；4=启动失败；5=readiness 非法响应；6=冒烟失败；7=停机失败；8=端口未释放
set -u
cd "$(dirname "$0")/../.."   # base/

DRY_RUN=0; SKIP_BUILD=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRY_RUN=1 ;;
    --skip-build) SKIP_BUILD=1 ;;
    *) echo "未知参数: $a"; exit 9 ;;
  esac
done

[ -n "${MX_DB_PATH:-}" ] || { echo "[smoke] FATAL: 未指定 MX_DB_PATH（G-90；smoke 用临时库）"; exit 1; }
SMOKE_PORT="${SMOKE_PORT:-3796}"
export ELECTRON_RUN_AS_NODE="${ELECTRON_RUN_AS_NODE:-1}"

run() { if [ "$DRY_RUN" = "1" ]; then echo "[smoke:dry] $*"; else echo "[smoke] $*"; eval "$@"; local rc=$?; if [ $rc -ne 0 ]; then echo "[smoke] FATAL 步骤失败 rc=$rc"; exit $rc; fi; fi; }

echo "[smoke] === 1/7 构建（h5+admin） ==="
if [ "$SKIP_BUILD" != "1" ]; then
  run "(cd src/h5 && node node_modules/vite/bin/vite.js build > /dev/null 2>&1)" || exit 2
  run "(cd src/admin && node node_modules/vite/bin/vite.js build > /dev/null 2>&1)" || exit 2
else
  echo "[smoke] 跳过构建"
fi

echo "[smoke] === 2/7 迁移（临时库 $MX_DB_PATH） ==="
run "(cd src/api && node scripts/init-mx-db.js --dev-fixtures > /dev/null)" || exit 3

echo "[smoke] === 3/7 启动 API（端口 $SMOKE_PORT） ==="
if [ "$DRY_RUN" != "1" ]; then
  (cd src/api && PORT=$SMOKE_PORT HOST=127.0.0.1 NODE_ENV=staging V6_ISOLATED_TEST=1 JWT_SECRET=smoke-jwt-secret-16+ node index.js > /tmp/smoke-api.log 2>&1 &)
  UP=0
  for i in $(seq 1 40); do
    if node -e "fetch('http://127.0.0.1:$SMOKE_PORT/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then UP=1; break; fi
    sleep 0.5
  done
  [ "$UP" = "1" ] || { echo "[smoke] FATAL /health 30s 未就绪"; cat /tmp/smoke-api.log; exit 4; }
  # PID 从日志 RUNTIME_IDENTITY 提取（跨平台可靠；netstat 输出格式因平台而异）
  API_PID=$(grep -o '"pid":[0-9]*' /tmp/smoke-api.log | head -1 | grep -o '[0-9]*')
  [ -n "$API_PID" ] || { echo "[smoke] FATAL: 未找到 API 进程"; exit 4; }
  echo "[smoke] /health OK (pid=$API_PID)"
else
  echo "[smoke:dry] PORT=$SMOKE_PORT HOST=127.0.0.1 NODE_ENV=staging V6_ISOLATED_TEST=1 node src/api/index.js"
fi

echo "[smoke] === 4/7 readiness 响应合法 ==="
if [ "$DRY_RUN" != "1" ]; then
  node -e "
    fetch('http://127.0.0.1:$SMOKE_PORT/ready').then(async r => {
      const b = await r.json();
      if (!b || !Array.isArray(b.reasons || [])) { console.error('readiness 响应不合法'); process.exit(5); }
      console.log('[smoke] /ready ' + r.status + ' reasons=' + (b.reasons || []).length);
      process.exit(0);
    }).catch(e => { console.error('readiness 请求失败', e.message); process.exit(5); });
  " || exit 5
fi

echo "[smoke] === 5/7 冒烟：/api/fair/list ==="
if [ "$DRY_RUN" != "1" ]; then
  node -e "
    fetch('http://127.0.0.1:$SMOKE_PORT/api/fair/list').then(async r => {
      const b = await r.json();
      const n = b && b.data && Array.isArray(b.data.boxes) ? b.data.boxes.length : -1;
      if (n < 1) { console.error('盒子列表为空'); process.exit(6); }
      console.log('[smoke] fair/list boxes=' + n);
      process.exit(0);
    }).catch(e => { console.error('冒烟请求失败', e.message); process.exit(6); });
  " || exit 6
fi

echo "[smoke] === 6/7 优雅停机 ==="
if [ "$DRY_RUN" != "1" ]; then
  node -e "fetch('http://127.0.0.1:$SMOKE_PORT/__test/shutdown').catch(()=>{})" 2>/dev/null
  EXITED=0
  for i in $(seq 1 30); do
    kill -0 $API_PID 2>/dev/null || { EXITED=1; break; }
    sleep 0.5
  done
  [ "$EXITED" = "1" ] || { echo "[smoke] FATAL 优雅停机 15s 未退出"; kill -9 $API_PID 2>/dev/null; exit 7; }
  echo "[smoke] 停机完成"
fi

echo "[smoke] === 7/7 端口释放 ==="
if [ "$DRY_RUN" != "1" ]; then
  node -e "
    const s = new (require('net').Socket)();
    s.once('error', () => process.exit(0));
    s.once('connect', () => { console.error('端口未释放'); process.exit(8); });
    s.connect($SMOKE_PORT, '127.0.0.1');
    setTimeout(() => process.exit(0), 3000);
  " || exit 8
fi

echo "[smoke] === 全部通过（fake-provider/临时库形态；结果不代表真实供应商联调） ==="
exit 0
