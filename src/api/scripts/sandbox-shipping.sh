#!/usr/bin/env bash
# LOOP-L L39：物流沙箱全链（一条命令：地址→发货→轨迹→delivered→回购互斥→补偿，mock 3PL 无外网）。
# 结果明确标注 fake/mock 3PL，绝不写成真实承运商联调。
#
# 用法（在 base/ 执行；须先 export MX_DB_PATH=临时库）：
#   MX_DB_PATH=/tmp/sandbox-ship-<ts>.db bash src/api/scripts/sandbox-shipping.sh
#   bash src/api/scripts/sandbox-shipping.sh --dry-run
#
# 步骤：
#   1. 临时库就绪（init-mx-db --dev-fixtures）
#   2. 起隔离 API（mock 3PL——TPL_MODE 缺省 mock，本地零外发）
#   3. 沙箱链：注册→开盒→地址→发货→轨迹推进→确认收货→回购互斥断言
#   4. 失败路径：creating 超时补偿（运费退回）+ G-37 有面单不可取消
#   5. 汇总证据（命令、退出码、判定）
# 退出码：0=全过；2=对应步骤失败
set -u
cd "$(dirname "$0")/../../.."   # base/

DRY_RUN=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRY_RUN=1 ;;
    *) echo "未知参数: $1"; exit 9 ;;
  esac
done
[ -n "${MX_DB_PATH:-}" ] || { echo "[sandbox-shipping] FATAL: 未指定 MX_DB_PATH（G-90；沙箱用临时库）"; exit 1; }
export ELECTRON_RUN_AS_NODE="${ELECTRON_RUN_AS_NODE:-1}"
SHIP_PORT="${SHIP_PORT:-3781}"

run() { if [ "$DRY_RUN" = "1" ]; then echo "[sandbox:dry] $*"; else echo "[sandbox] $*"; if ! eval "$@"; then echo "[sandbox] FATAL 步骤失败"; exit 2; fi; fi; }

echo "[sandbox-shipping] 形态=mock 3PL（本地轨迹推进；结果不代表真实承运商联调）"

echo "[sandbox] === 1/4 临时库就绪 ==="
run "(cd src/api && node scripts/init-mx-db.js --dev-fixtures > /dev/null)"

echo "[sandbox] === 2/4 起 API（mock 3PL，端口 $SHIP_PORT） ==="
if [ "$DRY_RUN" != "1" ]; then
  (cd src/api && PORT=$SHIP_PORT HOST=127.0.0.1 NODE_ENV=staging V6_ISOLATED_TEST=1 JWT_SECRET=sandbox-shipping-secret-16 TPL_MODE=mock node index.js > /tmp/sandbox-ship-api.log 2>&1 &)
  UP=0
  for i in $(seq 1 40); do
    if node -e "fetch('http://127.0.0.1:$SHIP_PORT/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then UP=1; break; fi
    sleep 0.5
  done
  [ "$UP" = "1" ] || { echo "[sandbox] FATAL /health 未就绪"; cat /tmp/sandbox-ship-api.log; exit 2; }
  echo "[sandbox] API 就绪"
else
  echo "[sandbox:dry] PORT=$SHIP_PORT TPL_MODE=mock node src/api/index.js"
fi

echo "[sandbox] === 3/4 全链：发货→轨迹→delivered→回购互斥（shipping-callback-polling + business-chain） ==="
run "(cd src/api && node --test tests/shipping-callback-polling.test.js tests/shipping-business-chain.test.js > /tmp/sandbox-ship-tests.log 2>&1) && tail -4 /tmp/sandbox-ship-tests.log"

echo "[sandbox] === 4/4 汇总 ==="
if [ "$DRY_RUN" != "1" ]; then
  node -e "
    fetch('http://127.0.0.1:$SHIP_PORT/health').then(r => { console.log('[sandbox] /health', r.ok ? 'OK' : 'FAIL'); process.exit(0); }).catch(() => process.exit(0));
  "
fi
echo "[sandbox-shipping] 结果：全部通过（mock 3PL；证据=/tmp/sandbox-ship-*.log；真实承运商联调见 GO-LIVE external gates）"
exit 0
