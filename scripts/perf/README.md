# scripts/perf — API 压测与性能剖析工具（T2）

零新增依赖（只用 Node 内置模块 + 全局 `fetch`；`better-sqlite3`/`bcryptjs`/`jsonwebtoken` 复用 `src/api/node_modules` 既有安装）。Node 版本要求：仓库口径 `>=22 <25`，一律用 `D:/Apps/node-v24.22.3-win-x64`：

```bash
export PATH="/d/Apps/node-v24.22.3-win-x64:$PATH"
```

> 本目录与 `docs/perf/` 内**不含任何口令/令牌**。令牌只经环境变量在进程间传递。

## 文件

| 文件 | 作用 |
|---|---|
| `load-test.mjs` | 压测发生器（worker_threads ≤6 线程、keep-alive、阶梯/尖峰/稳态/单用户基线） |
| `start-perf-api.mjs` | 启动/停止隔离压测实例（127.0.0.1 + 3999，env 注入，不改源码） |
| `seed-perf-actors.mjs` | 合成会员种子（balance=0，bcrypt 哈希）+ 离线铸造 JWT 令牌 |
| `sql-profiler.cjs` | `-r` 预加载 SQL 计时剖析；`report`/`explain` 子命令（只读 EXPLAIN QUERY PLAN） |
| `analyze-cpuprofile.cjs` | 解析 `.cpuprofile`，self-time Top N |
| `web-vitals-lab.mjs` | （T0 的文件，本路不维护不修改） |
| `shop-visit-cost.mjs` | （T0 的文件）商店页一次访问的服务端成本：逐个反查 vs 批量查询，各测若干次取中位数 |

## 1. 启动隔离实例

```bash
mkdir -p /d/Temp/Administrator/manghe-ops-20261210/perf/work
cp /d/Temp/Administrator/manghe-ops-20261210/perf/db/perf.db \
   /d/Temp/Administrator/manghe-ops-20261210/perf/work/perf-round.db

node scripts/perf/start-perf-api.mjs --name perfA --port 3999 \
  --db /d/Temp/Administrator/manghe-ops-20261210/perf/work/perf-round.db \
  --rate-max 10000000 --rate-window 60000
```

- `--rate-max`/`--rate-window` **必须显式设置**（否则测的是限流阈值不是饱和点；生产缺省 100 次/分/IP 不动）。
- 实例参数：`HOST=127.0.0.1 NODE_ENV=test V6_ISOLATED_TEST=1 RUN_ID=perf-<ts>`；`JWT_SECRET`/`CALLBACK_SECRET` 随机生成，只写在 `<state-dir>/state-perfA.json`（仓库外临时目录）。
- 停止（优雅排空 + WAL checkpoint）：

```bash
node scripts/perf/start-perf-api.mjs --stop --name perfA
```

## 2. 种子合成会员 + 铸造令牌（不落盘）

```bash
node scripts/perf/seed-perf-actors.mjs seed \
  --db /d/Temp/Administrator/manghe-ops-20261210/perf/work/perf-round.db --count 420

export SECRET=$(node -e "console.log(JSON.parse(require('fs').readFileSync('D:/Temp/Administrator/manghe-ops-20261210/perf/work/state-perfA.json','utf8')).jwt_secret)")
TOK=$(node scripts/perf/seed-perf-actors.mjs mint --db /d/Temp/Administrator/manghe-ops-20261210/perf/work/perf-round.db --members 100 --admin)
export MEMBER_TOKEN=$(node -e "console.log(JSON.parse(process.argv[1]).member_tokens.join(','))" "$TOK")
export ADMIN_TOKEN=$(node -e "console.log(JSON.parse(process.argv[1]).admin_token||'')" "$TOK")
```

- 会员令牌离线铸造（同 `lib/session-state.js` HMAC 形状），不经登录接口；只在进程内存/环境变量中流转。
- 合成会员 `balance=0`、无支付路径；member-write 场景只做收货地址增改删（自清理循环）。

## 3. 压测

```bash
PID=$(node -e "console.log(JSON.parse(require('fs').readFileSync('D:/Temp/Administrator/manghe-ops-20261210/perf/work/state-perfA.json','utf8')).pid)")

# 阶梯加压（默认 6 档 × 30s）
node scripts/perf/load-test.mjs --target http://127.0.0.1:3999 \
  --scenario public-read --stages 10:30,25:30,50:30,100:30,200:30,400:30 \
  --server-pid $PID --db-path D:/Temp/Administrator/manghe-ops-20261210/perf/work/perf-round.db \
  --rate-max 10000000 --rate-window 60000 \
  --out docs/perf/results/load-baseline-public-read.json

# 尖峰（0→峰值→0，含恢复时间分析）
node scripts/perf/load-test.mjs --target http://127.0.0.1:3999 --scenario public-read \
  --spike --spike-peak 400 --spike-hold 30 --spike-post 45 --server-pid $PID \
  --out docs/perf/results/load-baseline-spike-public.json

# 短稳态（≤5 分钟，RSS/CPU/WAL 走势）
node scripts/perf/load-test.mjs --target http://127.0.0.1:3999 --scenario mixed \
  --soak 300 --vus 50 --server-pid $PID --db-path ... --out docs/perf/results/load-baseline-soak.json

# 单用户基线（关键接口各 200 次串行 p50/p95）
node scripts/perf/load-test.mjs --target http://127.0.0.1:3999 --scenario single-probe \
  --out docs/perf/results/load-baseline-single.json
```

场景：`public-read`（匿名浏览：Home/BoxDetail/Shop/路由守卫真实调用集合）、`member-read`（合成会员只读）、`admin-read`（后台只读统计/列表 GET）、`member-write`（地址增改删，非支付/非资金/非下单）、`mixed`（public 70% / member-read 20% / admin 4% 混合 + 按权重抽样）、`single-probe`。

校验口径：HTTP 状态符合预期 **且** 响应为合法 JSON **且** 业务 `code` 符合预期（错误体不算成功）；429/5xx/超时/连接错误分列。

可选参数：`--workers 6`（发压线程 ≤6）、`--timeout 15000`、`--no-warmup`（默认每场景 3s 热身丢弃）、`--cleanup-addresses`（member-write 后清理残留地址）、`--vus`（soak 并发）。

> 注意：客户机与服务端同机，发压本身消耗 CPU，结果偏保守（报告已注明）。

### 3.1 商店页单次访问的服务端成本（T0 追加）

```bash
node scripts/perf/shop-visit-cost.mjs --target http://127.0.0.1:3999 --visits 10 \
  --out docs/perf/results/shop-visit-cost.json
```

同一实例上把两种调用方式各跑一遍：`before` = 分页拉全部奖品 + 逐个 `/api/goods/boxes/:id`（并发按浏览器的 6 计）；`after` = 分页拉全部奖品 + 一次批量 `/api/goods/on_sale?ids=`。输出每次访问的请求数、传输量与总耗时（中位数），并校验两种方式算出的在售奖品数一致。

## 4. SQL 剖析（预加载，不改源码）

```bash
node scripts/perf/start-perf-api.mjs --name perfB --port 3998 --db ... \
  --sql-profile-out /d/Temp/Administrator/manghe-ops-20261210/perf/work/sql-profile.json
# 打负载后停止实例，然后：
node scripts/perf/sql-profiler.cjs report --in /d/Temp/.../sql-profile.json --top 25 --out /d/Temp/.../sql-report.json
node scripts/perf/sql-profiler.cjs explain --db /d/Temp/.../perf-round.db --in /d/Temp/.../sql-profile.json --top 8 --out /d/Temp/.../sql-explain.json
```

## 5. CPU 剖析

```bash
node scripts/perf/start-perf-api.mjs --name perfC --port 3997 --db ... \
  --cpu-prof-dir /d/Temp/Administrator/manghe-ops-20261210/perf/work/cpuprof --run-id perf-cpu
# 打 60s 负载后 stop（--cpu-prof 在进程退出时写出），然后：
node scripts/perf/analyze-cpuprofile.cjs /d/Temp/.../cpuprof/perf-cpu.cpuprofile --top 20 --out /d/Temp/.../cpu-top.json
```

## 6. 限流行为小实验（生产缺省口径）

```bash
node scripts/perf/start-perf-api.mjs --name perfRL --port 3996 --db ... \
  --extra-env RATE_LIMIT_MAX=100 --extra-env RATE_LIMIT_WINDOW_MS=60000
# 小流量验证 429：单连接连发 120 个请求，观察第几个起 429 与恢复窗口
```

生产缺省 `RATE_LIMIT_MAX=100/RATE_LIMIT_WINDOW_MS=60000`（按 `req.ip` 内存计数）。**部署含义**：nginx 反代之后所有用户共享出口 IP（TRUST_PROXY_HOPS=0 时 `req.ip` 即代理 IP），整个站点共享 100 次/分——一个出口 IP 后的多个真实用户会互相挤占配额；正确做法是配置 `TRUST_PROXY_HOPS=1` 让限流键落到真实客户端 IP（部署配置归 T0，本轮不改）。

## 端口约定

T2 隔离实例使用 127.0.0.1 的 3999（备选 3990–3998；限流实验示例用 3996/3997/3998 均在备选区间）。**不碰** 3000/5173/5174/5273/5281/5291 与 3786–3795。
