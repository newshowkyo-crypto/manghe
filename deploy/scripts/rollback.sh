#!/usr/bin/env bash
# LOOP-L L12：发布回滚入口（dry-run 优先；真实回滚由部署人员显式执行）。
#
# 用法：
#   ./deploy/scripts/rollback.sh --dry-run                  # 只打印将执行的步骤与当前版本
#   ./deploy/scripts/rollback.sh --tag loop-l-final         # 真实回滚：代码切到指定 tag
#   ./deploy/scripts/rollback.sh --previous                 # 真实回滚：切到当前 tag 的上一个 loop-*-final 标签
#
# 回滚语义（RUNBOOK §4）：
#   1. 代码回退 = git checkout <tag>（不 revert 提交，工作树切到标签点）
#   2. 双端重新构建（新代码兼容旧库；数据不回退）
#   3. 重启服务进程（进程守护器负责；本脚本只提示）
#   4. 数据库不回滚——常规回退不做删表级 rollback.sql（N56 已退役）；数据恢复走 restore.js（备份恢复）
# 退出码：0=完成/dry-run 打印完成；1=参数错误；2=git 操作失败；3=构建失败；4=标签不存在
set -u
cd "$(dirname "$0")/../.."   # base/

DRY_RUN=1; TAG=""; PREVIOUS=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRY_RUN=1 ;;
    --tag=*) TAG="${a#--tag=}"; DRY_RUN=0 ;;
    --previous) PREVIOUS=1; DRY_RUN=0 ;;
    *) echo "未知参数: $a"; exit 1 ;;
  esac
done

CUR=$(git describe --tags --abbrev=0 2>/dev/null || echo "(无标签)")
echo "[rollback] 当前标签: $CUR"

if [ "$PREVIOUS" = "1" ]; then
  TAG=$(git tag --sort=-creatordate | grep -E '^loop-.*-final$' | sed -n '2p')
  [ -n "$TAG" ] || { echo "[rollback] FATAL: 找不到上一个 loop-*-final 标签"; exit 4; }
fi

[ -n "$TAG" ] || { echo "用法: rollback.sh --dry-run | --tag=<tag> | --previous"; exit 1; }
git rev-parse -q --verify "refs/tags/$TAG" >/dev/null 2>&1 || { echo "[rollback] FATAL: 标签不存在: $TAG"; exit 4; }

echo "[rollback] === 计划 ==="
echo "  1. git checkout $TAG          # 代码回退（工作树切到标签点）"
echo "  2. 双端重新构建（npm run build:h5 && npm run build:admin）"
echo "  3. 重启服务进程（由进程守护器执行：pm2 restart / NSSM restart / docker compose up -d）"
echo "  4. 数据库不回滚（新代码兼容旧库；数据恢复走 restore.js + 备份目录）"

if [ "$DRY_RUN" = "1" ]; then
  echo "[rollback] dry-run 完成——未做任何更改"
  exit 0
fi

echo "[rollback] === 执行 ==="
git checkout "$TAG" || { echo "[rollback] FATAL: checkout 失败"; exit 2; }
npm run build:h5 > /dev/null 2>&1 || { echo "[rollback] FATAL: h5 构建失败"; exit 3; }
npm run build:admin > /dev/null 2>&1 || { echo "[rollback] FATAL: admin 构建失败"; exit 3; }
echo "[rollback] 代码已切到 $TAG 且双端构建完成。"
echo "[rollback] 请手动重启服务进程（pm2 restart v6max-api 或容器等效命令），然后跑 deploy/scripts/smoke.sh 验证。"
echo "[rollback] 结果标注：fake-provider/临时库形态的 smoke 不代表真实供应商联调。"
exit 0
