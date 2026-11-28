#!/usr/bin/env bash
# LOOP-L L74（G-104）→ LOOP-N N07 重构：清洁克隆 GO-LIVE 演练（dry-run）。
# 步骤/闸门清单消费 scripts/lib/go-live-steps.js 共享模块（单一事实源，与 go-live-dry-run.ps1 同语义不漂移）。
# 收口决策不变：每步只验证「命令存在+语法可执行」，不验证真实凭证；真实联调列 external gate。
# 用法：bash src/api/scripts/go-live-dry-run.sh [--base <repo 根>]
set -u
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
BASE=$(cd "$SCRIPT_DIR/../../.." && pwd)
DOCS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --base) BASE="$2"; shift 2 ;;
    --docs) DOCS="$2"; shift 2 ;; # N09：docs 仓位置可覆盖（克隆目录名任意/含空格）
    *) shift ;;
  esac
done
cd "$BASE"

STEPS_LIB="$SCRIPT_DIR/lib/go-live-steps.js"
if [ ! -f "$STEPS_LIB" ]; then echo "[fatal] 缺共享步骤定义: $STEPS_LIB"; exit 2; fi

NODE=$(node -v 2>/dev/null || echo n/a)
echo "=== GO-LIVE dry-run @ $BASE（NODE=$NODE · bash 入口）==="

PASS=0; FAIL=0
while IFS=$'\t' read -r kind n desc target root; do
  ok=0; detail=""
  case "$kind" in
    command)
      cmd="${target%% *}"
      if command -v "$cmd" >/dev/null 2>&1; then ok=1; else detail="命令缺失: $target"; fi
      ;;
    file)
      # root=docs → 目标在 docs 仓（--docs 覆盖，缺省 base 旁 docs）；node 求值统一解析
      tpath=$(node -e "const { resolveTarget } = require(process.argv[1]); console.log(resolveTarget(process.argv[2], JSON.parse(process.argv[3]), process.argv[4]));" "$STEPS_LIB" "$BASE" "{\"kind\":\"file\",\"target\":\"$target\",\"root\":\"$root\"}" "$DOCS")
      if [ -f "$tpath" ]; then ok=1; else detail="文件缺失: $target"; fi
      ;;
    node-inputs)
      # M21/N07：第 15 步真正执行输入校验——pending 不算代码缺口（exit 0），invalid 才 FAIL
      SAMPLE_DIR="$DOCS/templates/sample"; [ -z "$DOCS" ] && SAMPLE_DIR="docs/templates/sample"
      if [ -d "$SAMPLE_DIR" ]; then
        if node "$target" --dir "$SAMPLE_DIR" > /dev/null 2>&1; then
          ok=1; detail="（pending 清单见 GO-LIVE §15）"
        else
          detail="输入校验 invalid（格式错——见 validate 输出）"
        fi
      else
        if [ -f "$target" ]; then ok=1; detail="（样例目录不在本检出——脚本在位即可）"; else detail="文件缺失: $target"; fi
      fi
      ;;
  esac
  if [ "$ok" -eq 1 ]; then echo "[step $n] OK    $desc"; PASS=$((PASS+1)); else echo "[step $n] FAIL  $desc（$detail）"; FAIL=$((FAIL+1)); fi
done < <(node -e "
const { STEPS } = require(process.argv[1]);
for (const s of STEPS) console.log([s.kind, s.n, s.desc, s.target, s.root || ''].join('\t'));
" "$STEPS_LIB")

echo "--- 外部输入闸门（不阻塞 dry-run）---"
GATES=0
while IFS=$'\t' read -r gid desc; do
  echo "[gate  $gid] EXTERNAL $desc（真实凭证/输入——用户闸门，不计代码缺口）"
  GATES=$((GATES+1))
done < <(node -e "
const { GATES } = require(process.argv[1]);
for (const g of GATES) console.log([g.id, g.desc].join('\t'));
" "$STEPS_LIB")

echo "=== GO-LIVE dry-run 结果: $PASS PASS / $FAIL FAIL / $GATES external gates ==="
[ "$FAIL" -eq 0 ] || exit 1
exit 0
