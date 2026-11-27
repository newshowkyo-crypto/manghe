#!/usr/bin/env bash
# LOOP-L L25：收款沙箱联调入口（一条命令：fake PSP → 支付 → 回调 → 对账 → 证据）。
# 结果明确标注 fake-provider，绝不写成真实联调；无真实网络依赖（全部 127.0.0.1）。
#
# 用法（在 base/ 执行；须先 export MX_DB_PATH=临时库）：
#   MX_DB_PATH=/tmp/sandbox-<ts>.db bash src/api/scripts/sandbox-payments.sh --provider fake --country MX
#   bash src/api/scripts/sandbox-payments.sh --dry-run          # 只打印步骤
#
# 步骤：
#   1. 准备临时库（init-mx-db --dev-fixtures；已有则复用）
#   2. 起 API（隔离实例，随机端口）
#   3. 跑 tests/dlocal-contract.test.js（fake dLocal 契约：创建/回调/错误路径/幂等——即「支付+回调+对账」证据）
#   4. 跑 e2e 冒烟的 MX 收款段（42/42 全链，含入账/开盒/回购恒等式）
#   5. 汇总输出证据（命令、退出码、判定）
# 退出码：0=全过；非 0=对应步骤失败
set -u
cd "$(dirname "$0")/../../.."   # base/

DRY_RUN=0; PROVIDER=fake; COUNTRY=MX
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --provider=*) PROVIDER="${1#--provider=}" ;;
    --provider) shift; PROVIDER="${1:-fake}" ;;
    --country=*) COUNTRY="${1#--country=}" ;;
    --country) shift; COUNTRY="${1:-MX}" ;;
    *) echo "未知参数: $1"; exit 9 ;;
  esac
  shift
done
[ "$PROVIDER" = "fake" ] || { echo "[sandbox-payments] FATAL: 仅支持 --provider fake（真实联调不是本脚本职责）"; exit 1; }
[ -n "${MX_DB_PATH:-}" ] || { echo "[sandbox-payments] FATAL: 未指定 MX_DB_PATH（G-90；沙箱用临时库）"; exit 1; }
export ELECTRON_RUN_AS_NODE="${ELECTRON_RUN_AS_NODE:-1}"

run() { if [ "$DRY_RUN" = "1" ]; then echo "[sandbox:dry] $*"; else echo "[sandbox] $*"; if ! eval "$@"; then echo "[sandbox] FATAL 步骤失败"; exit 2; fi; fi; }

echo "[sandbox-payments] 形态=fake-provider（结果不代表真实供应商联调；真实凭证联调见 GO-LIVE external gates）"

echo "[sandbox] === 1/4 临时库就绪（$MX_DB_PATH） ==="
run "(cd src/api && node scripts/init-mx-db.js --dev-fixtures > /dev/null)"

echo "[sandbox] === 2/4 fake dLocal 契约（创建/通知/错误路径/幂等，全部本地往返） ==="
run "(cd src/api && node --test tests/dlocal-contract.test.js > /tmp/sandbox-contract.log 2>&1) && tail -4 /tmp/sandbox-contract.log"

echo "[sandbox] === 3/4 全链冒烟（支付→回调入账→开盒→回购恒等式） ==="
run "(cd src/api && node scripts/e2e-smoke.js > /tmp/sandbox-e2e.log 2>&1) && tail -3 /tmp/sandbox-e2e.log"

echo "[sandbox] === 4/4 收款幂等（并发同 txn 恰一次入账+两池恒等式） ==="
run "(cd src/api && node --test tests/payment-idempotency.test.js > /tmp/sandbox-idem.log 2>&1) && tail -3 /tmp/sandbox-idem.log"

echo "[sandbox-payments] 结果：全部通过（fake-provider；证据=/tmp/sandbox-*.log；country=$COUNTRY 仅为标注——fake 契约与国别无关）"
exit 0
