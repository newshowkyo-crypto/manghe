# 上线前性能测试报告（API 压测 + 瓶颈剖析）

> 编制：T2 性能工程师 ｜ 2026-12-10 ｜ 基线仓库 `D:\project\manghe` @ `957ec4a`
> 配套工具：`scripts/perf/`（复跑指南见 `scripts/perf/README.md`）；原始数据索引见附录 B。
> 本文是改动前的基线测量与瓶颈分析。改动前 / 改动后的对比：接口延迟、吞吐、商店页访问成本见同目录 `API-BEFORE-AFTER.md`；浏览器端加载指标（Web Vitals、包体积）见 `WEB-VITALS-LAB.md`。
> 范围声明：**支付/资金接口零压测、零改动**（排除清单见附录 A）；本轮**未改动任何既有源码**。

---

## 1. 摘要（结论先行）

1. **单机吞吐上限 ≈ 1,450–1,470 req/s（匿名浏览 public-read）**，被测 API 进程 CPU 稳定在 **单核 100–104%** —— **单核（Node 单进程）是硬上限**，不是 SQLite、不是限流。16 逻辑核机器上还有约 15 核余量，但 Node 单进程吃不到（本轮未测 cluster/多实例）。
2. **饱和拐点**：并发 10–25 VU 即到吞吐平台（10 VU 已 1,440 req/s）；继续加并发**吞吐不再增长、延迟线性上升**（public-read：100 VU 时 p95 87ms / p99 96ms，400 VU 时 p95 300ms）。p99 陡增拐点约在 100 VU（首轮实测）/ 无明显陡增（复跑，数据见 §3.1）。
3. **单用户延迟非常健康**：22 个关键接口串行 200 次的 p50 全部在 0.32–2.16ms、p95 ≤ 2.88ms（§4.1）。慢不在单请求，而在**并发下的 CPU 排队**与**一次页面触发的请求总数**。
4. **头号后端瓶颈（CPU 剖析 + SQL 剖析互相印证）**：better-sqlite3 语句重复 `prepare()`（self-time 19.5%）、`/api/goods/list` 全表扫描+临时 B 树排序（0.97ms/次，60 秒窗口累计 7.98s）、`msrp-source` 每次调用都跑 `PRAGMA table_info(goods)`（60 秒 106,901 次 = 2.48s）与逐奖品 `IN(?)` 查询（98,664 次 = 1.18s）、`/api/fair/*` 每请求按盒子数重查 `loadMxItems`（60 秒 157,214 次）。
5. **商店页 N+1 实测**：一次完整商店浏览 = 500 次 `/api/goods/boxes/:id`（服务端累计 ≈380ms CPU + 500 次 HTTP 往返；其中 390 次奖品根本不在售但仍全量扫描）。**批量替代 SQL 已原型验证：一条查询 0.28ms**（÷1,300），列为阶段 B 建议 #1。
6. **尖峰与稳态**：瞬时 0→400 并发无错误、吞吐保持 1,362 req/s，撤压后 **~1 秒恢复基线延迟**；5 分钟稳态 458,887 请求 0 错误，RSS 331–355MB 平稳、WAL 稳定 ~4MB，无泄漏迹象（仅 5 分钟口径）。
7. **上线风险 Top3**：① 生产缺省限流 100 次/分/IP 在反代后会被**全部用户共享**（实测 130 连发 109ms 内即打满；`TRUST_PROXY_HOPS` 未配置时 `req.ip` 就是 nginx 的出口 IP）——部署配置归 T0；② API 层无压缩（58.5KB 的 `/api/goods/list` gzip 后仅 2.8KB），生产依赖 nginx gzip，**绕过 nginx 直连 API 的部署形态会有 20 倍响应体积**；③ 前端侧（T0 基线）：入口 JS 1.83MB（i18n 13 语言包全量 eager 1,322KB）+ 商店页 N+1 + 1MB 级奖品图，Slow 4G 下 LCP 8s（直接引用 T0 基线，见 §4.2）。

---

## 2. 环境与方法

| 项 | 取值 |
|---|---|
| 被测对象 | 隔离压测实例 `127.0.0.1:3999`（`src/api/index.js` 原样启动，仅 env 注入，无代码改动） |
| 实例 env | `PORT=3999 HOST=127.0.0.1 V6_PROFILE=dev NODE_ENV=test V6_ISOLATED_TEST=1 RUN_ID=perf-<ts> MX_DB_PATH=<perf.db 工作副本> JWT_SECRET=<随机≥32> CALLBACK_SECRET=<随机> RATE_LIMIT_MAX=10000000 RATE_LIMIT_WINDOW_MS=60000` |
| 数据 | `D:/Temp/Administrator/manghe-ops-20261210/perf/db/perf.db` 每轮复制的工作副本（12 个在售 MX 盒、500 个奖品、126 条在售槽位、420 个合成会员 balance=0） |
| 限流阈值 | **压测实例显式放大到 10,000,000/60s**（TEST-RULES §1.7 第 4 条 / C10：否则测到的是限流阈值不是饱和点）；生产缺省 100 次/分/IP 未改动，另有小流量行为实验（§3.4） |
| 压测客户机 | 与服务端同机（Windows 10，16 逻辑核 / 32GB）→ **结果偏保守**：发压线程（≤6 个 worker）与被测进程争抢 CPU，实测上限可能略高于本报告数值 |
| 发压工具 | `scripts/perf/load-test.mjs`（零依赖：`worker_threads` ≤6 + 全局 `fetch` keep-alive；响应须合法 JSON 且 `code` 符合预期才算成功；429/5xx/超时/连接错误分列） |
| 场景 | `public-read`（匿名浏览，端点集合取自 `src/h5/src/views/Home.vue`/`BoxDetail.vue`/`Shop.vue`/`router/index.js` 真实调用）、`member-read`（合成会员 token 只读）、`admin-read`（后台只读统计/列表 GET）、`member-write`（收货地址增改删，非支付/非资金/非下单）、`mixed`（public 70% / member-read 20% / admin 4% 按权重混合） |
| test 模式差异（如实声明） | ① 生产模式自检（`prod-startup-check`）会因开发库/开发口令拒绝启动，故无法在本机以 `NODE_ENV=production` 实测，**生产模式差异未测**；② 本轮实例未挂 nginx（生产由 nginx 做 gzip/TLS/静态）——压缩与静态文件影响单独做了小实验（§5.3）；③ 被测库数据量小（500 奖品/12 盒），延迟结论对数据量敏感，目录扩大后需复测 |
| 资源口径 | CPU% 以单逻辑核 100% 为基准（`Get-Process TotalProcessorTime` 差分）；RSS 为工作集；WAL 为 `MX_DB_PATH-wal` 文件大小，2 秒采样 |

---

## 3. 压测结果

### 3.1 阶梯加压（每档 30 秒，10→25→50→100→200→400 VU）

**public-read（匿名浏览，9 端点加权混合）** —— 复跑轮（首跑趋势一致，±5% 波动内）

| 并发 | req/s | p50 | p95 | p99 | 错误 | CPU%(单核) | RSS峰值 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 1,440.4 | 6.6ms | 10.3ms | 19.4ms | 0 | 103.2% | 241MB |
| 25 | 1,463.4 | 16.4ms | 24.8ms | 34.3ms | 0 | 102.9% | 246MB |
| 50 | 1,467.4 | 32.9ms | 47.5ms | 55.7ms | 0 | 101.7% | 256MB |
| 100 | 1,459.1 | 66.7ms | 87.1ms | 95.6ms | 0 | 102.3% | 278MB |
| 200 | 1,464.5 | 135.1ms | 156.9ms | 164.0ms | 0 | 102.8% | 282MB |
| 400 | 1,468.4 | 271.6ms | 300.1ms | 315.0ms | 0 | 102.9% | 291MB |

> 判读：**吞吐从 10 VU 起就不再增长**（CPU 已单核打满）；并发翻倍只换来延迟翻倍（排队）。要 p95<50ms ≈ 服务 ≤50 并发浏览；要 p95<100ms ≈ ≤100 并发。

**其余场景（同阶梯）**

| 场景 | 10 VU | 25 VU | 50 VU | 100 VU | 200 VU | 400 VU | 饱和特征 |
|---|---:|---:|---:|---:|---:|---:|---|
| member-read req/s | 2,077.7 | 2,153.6 | 2,236.0 | 2,203.3 | 2,246.3 | 2,305.2 | 吞吐平台 ~2,200–2,300（端点更轻）；p95 7.6ms→197.6ms |
| admin-read req/s | 1,051.2 | 1,055.1 | 1,118.3 | 1,082.1 | 1,114.2 | 1,098.5 | 平台 ~1,100；p95 13.6→421.8ms |
| member-write req/s | 1,973.2 | 1,990.9 | 1,994.9 | 2,019.9 | 2,037.4 | 1,999.9 | **同步写事务下仍 ~2,000 req/s 平台**（WAL）；p95 7.0→227.7ms |
| mixed req/s | 1,518.5 | 1,527.1 | 1,545.1 | 1,538.4 | 1,535.6 | 1,385.5 | 平台 ~1,530；400 VU 出现回落（发压机+被测机同机争抢，保守口径） |

全部阶梯 **0 错误**（无 429/5xx/超时/连接错误/坏 JSON/坏 code）。原始分档与分端点数据见 `docs/perf/results/load-baseline-*.json`。

### 3.2 尖峰（0 → 400 VU 瞬时 → 0）

| 阶段 | 并发 | 时长 | req/s | p50 | p95 | p99 | 错误 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 爬坡前 | 5 | 5s | 1,323.2 | 3.5ms | 6.6ms | 9.3ms | 0 |
| 尖峰 | 400 | 30s | 1,362.1 | 292.2ms | 324.0ms | 342.4ms | 0 |
| 撤压后 | 5 | 45s | 1,425.5 | 3.3ms | 5.8ms | 12.0ms | 0 |

- **无失败、无 5xx、无超时**：尖峰只表现为延迟上升（排队），服务不雪崩。
- **恢复时间 ≈ 1 秒**：撤压后第 1 秒 p95 已回到 6.1ms（基线 6.6ms，恢复阈值 26.6ms），连续 3 秒达标（逐秒序列见 `load-baseline-spike-public.json` 的 `recovery` 字段）。

### 3.3 短稳态（mixed，50 VU，300 秒——工具上限 5 分钟）

| 指标 | 值 |
|---|---|
| 总请求 | **458,887**（1,529.4 req/s 全程平稳） |
| 错误 | **0**（无累积） |
| p50 / p95 / p99 | 31.5ms / 45.2ms / 53.9ms |
| CPU | 每桶（10s）稳定 101.5–105.5%（单核口径） |
| RSS | 全程 331–355.5MB；首尾采样 365.6→369.6MB（+4MB/5min，无泄漏迹象——**5 分钟口径，更长稳态未测**） |
| WAL | 稳定 ~4.04MB（checkpoint 正常，无无界增长） |

### 3.4 限流行为（生产缺省 100 次/分/IP，小流量验证，不改缺省值）

独立实例 `:3996`，`RATE_LIMIT_MAX=100 RATE_LIMIT_WINDOW_MS=60000`（生产缺省口径）：

- 单 IP 连发 130 个请求：**仅耗时 109ms**，前 99 个 200，其后 31 个全部 429（第 100 个配额被启动探针 `/health` 占用——限流器挂在所有路由之前，`/health` 也计数，见 `src/api/index.js:105`）。
- 429 响应体：`{"code":429,"msg":"Demasiadas solicitudes. Espera un momento e intenta de nuevo."}`（业务码与 HTTP 状态一致，前端可识别）。
- 窗口重置：首请求起 60 秒后，5/5 请求恢复 200。
- **上线含义**：限流键是 `req.ip`；当前缺省 `TRUST_PROXY_HOPS=0`（信任 0 跳），部署在 nginx 后时 `req.ip` = **nginx 出口 IP** → 全站真实用户共享 100 次/分配额，一个人打开商店页（500+ 请求）就能把整站打满。生产必须显式设置 `TRUST_PROXY_HOPS=1`（nginx 写 `$remote_addr` 覆盖入站 XFF，链上只有一跳可信条目——`deploy/nginx-mx.conf` 已配套）。**部署配置归 T0，本轮未改。**

---

## 4. 性能基线

### 4.1 API 延迟基线（单用户串行，每接口 200 次）

| 接口 | 鉴权 | p50 | p95 | p99 | max |
|---|---|---:|---:|---:|---:|
| GET /api/config/system | 匿名 | 0.318ms | 0.462ms | 0.658ms | 2.4ms |
| GET /api/track/region-policy | 匿名 | 0.337ms | 0.502ms | 0.613ms | 0.7ms |
| GET /api/config/banners | 匿名 | 0.340ms | 0.453ms | 0.590ms | 2.6ms |
| GET /api/popup/config | 匿名 | 0.435ms | 0.683ms | 0.869ms | 4.6ms |
| GET /api/goods/boxes/:id | 匿名 | 0.569ms | 0.849ms | 1.165ms | 1.3ms |
| GET /api/box/detail/:id | 匿名 | 0.631ms | 1.005ms | 1.556ms | 12.8ms |
| GET /api/member/balance | 会员 | 0.488ms | 0.805ms | 1.447ms | 2.8ms |
| GET /api/fair/opens?limit=20 | 会员 | 0.623ms | 0.900ms | 1.189ms | 1.4ms |
| GET /api/fair/box/:id | 匿名 | 1.435ms | 2.140ms | 2.506ms | 3.8ms |
| GET /api/fair/list | 匿名 | 1.391ms | 2.384ms | 2.627ms | 3.1ms |
| GET /api/goods/list?limit=100 | 匿名 | **2.162ms** | **2.879ms** | 3.612ms | 25.9ms |
| GET /admin/stats/daily | 后台 | 1.880ms | 2.658ms | 3.403ms | 5.0ms |
| 其余（address/security/leaderboard/complaint/kyc/service_config/region_config/boxes_lite/opens/list） | — | 0.5–0.9ms | 0.7–1.3ms | ≤4.4ms | — |

完整 22 行见 `docs/perf/results/load-baseline-single.json`。**单请求没有任何慢接口**；压力下的问题来自“每请求固定 CPU 成本 × 请求总量”（§5）。

### 4.2 前端基线（直接引用 T0 结果，未重测）

- **构建体积**（`vite build`，日志 `D:/Temp/Administrator/manghe-ops-20261210/baseline/h5-build.log`、`admin-build.log`）：
  - H5 入口 JS 合计 ≈ **1,826KB**，其中 `i18n-*.js` **1,322.48KB**（13 个语言包全部 eager 打进入口，头号问题）；`vendor-vant` 238KB + CSS 197KB；PWA 预缓存 238 项 / 9,056KiB。
  - 后台：`Dashboard-*.js` **1,030.65KB**（gzip 337KB，echarts 全量）、`index-*.js` **908.91KB**（Element Plus 全量 + 全部图标全局注册）。
- **页面加载**（T0 的 `scripts/perf/web-vitals-lab.mjs`：Slow 4G 150ms RTT / 1.6Mbps + CPU 4× + 缓存禁用 + 冷启动，3 次取中位数）：**首页 LCP 8,000ms / FCP 5,668ms / TBT 411ms**；商店页 LCP 7,996ms；盒子详情 LCP 8,040ms；登录页 LCP 7,988ms；LCP 元素是游客弹窗文字。入口 JS 652KB(gzip)，其中 i18n 语言包 chunk 454KB(gzip)。
  - 原始数据：`docs/perf/results/web-h5-before.json`（T0 产出，只读）；方法与逐页数据：`docs/perf/WEB-VITALS-LAB.md`（T0 产出，只读）。
- H5 首页一次加载 6 个 API 请求；`/api/track/region-policy` 被请求 2 次（路由守卫 + `initRegionAdapter`）。

---

## 5. 瓶颈分析（证据 → 影响 → 建议改法 → 风险）

### 5.1 CPU 热点（`--cpu-prof`，mixed 100 VU × 60s，解析见 `docs/perf/results/api-cpu-top.json`）

| # | self-time | 占比 | 位置 |
|---|---:|---:|---|
| 1 | 14,396ms | **19.45%** | `better-sqlite3/lib/methods/wrappers.js:4 prepare` —— **每请求重新编译 SQL**（业务代码无语句复用） |
| 2 | 8,251ms | **11.15%** | `routes/goods.js:17` —— `/api/goods/list` 处理器（拼 SQL + prepare + msrp 映射） |
| 3 | 4,128ms | 5.58% | `services/fair/open-service.js:18 loadMxItems` —— `/api/fair/list`、`/api/fair/box/:id` 每请求按盒子重查槽位 |
| 4 | 3,754ms | 5.07% | `lib/msrp-source.js:30 sourcesForGoods` —— 每次调用 `PRAGMA table_info(goods)` + `IN(…)` |
| 5 | 2,929ms | 3.96% | `writev` —— 大 JSON 响应网络写（无压缩放大字节数） |
| 6 | 1,679ms | 2.27% | `routes/goods.js:60` —— `/api/goods/boxes/:id`（全量槽位扫描 + 逐行 `JSON.parse(mx_meta)`） |
| 7 | 1,346ms | 1.82% | `express/lib/response.js stringify` —— res.json 序列化 |
| 8 | 973ms | 1.31% | `createPublicKey`（node:crypto）—— 每请求 JWT 验签 |
| 9 | 789ms | 1.07% | GC |
| — | （idle） | 20.23% | 剖析窗口内含空转；按阶段采样被测进程 CPU 恒 ~100–104%（单核口径） |

分类汇总：better-sqlite3 22.98%、api/routes 16.71%、api/services 6.85%、api/lib 6.04%、express+router 5.51%。注意 `prepare` 的占比含剖析器开销，取值偏保守；但与 SQL 剖析互相印证（§5.2）。

### 5.2 SQL 热点（`-r scripts/perf/sql-profiler.cjs` 预加载，mixed 100 VU × 60s；`docs/perf/results/api-sql-report.json`、`api-sql-explain.json`）

| SQL（截断） | 次数 | 累计 | 均值 | EXPLAIN QUERY PLAN | 对应端点 |
|---|---:|---:|---:|---|---|
| `SELECT *, COALESCE(cover_image,cover) … FROM goods WHERE status=1 ORDER BY sort DESC, id DESC LIMIT ? OFFSET ?` | 8,237 | **7,978.6ms** | **0.969ms** | **SCAN goods + USE TEMP B-TREE FOR ORDER BY** | `/api/goods/list` |
| `SELECT … FROM blind_box_goods WHERE box_id=? AND status=1 AND mx_meta IS NOT NULL` | **157,214** | 3,406.8ms | 0.022ms | SEARCH USING idx_bbg_boxid | `loadMxItems`（fair/list 每盒一次、fair/box、pricing） |
| `PRAGMA table_info(goods)` | **106,901** | 2,479.2ms | 0.023ms | —（schema 探测） | `msrp-source.sourcesForGoods` 每次调用都探测一遍列 |
| `SELECT id, msrp_mx, msrp_source FROM goods WHERE id IN (?)` | **98,664** | 1,175.1ms | 0.012ms | SEARCH rowid（单行） | `publicMsrp` 逐奖品调用（fair/box 每槽位一次） |
| `SELECT * FROM blind_box WHERE id=? AND status=1` | 20,626 | 806.8ms | 0.039ms | SEARCH rowid | box/detail、fair/box |
| `SELECT bg.box_id, b.name … FROM blind_box_goods bg JOIN blind_box b … WHERE bg.status=1 AND bg.box_id>=8001 AND b.status=1 ORDER BY bg.box_id` | 8,150 | 782.7ms | 0.096ms | SEARCH idx_bbg_boxid (box_id>?) | `/api/goods/boxes/:id` **每次调用全量扫在售槽位**（126 行）再逐行 JSON.parse |
| `SELECT … FROM blind_box_goods WHERE box_id=? … ORDER BY goods_level ASC, id ASC` | 12,404 | 391.3ms | 0.032ms | SEARCH idx_bbg_boxid + TEMP B-TREE | `/api/box/detail/:id` |

**三条结构性问题**（都不是“缺索引”能解决的）：
1. **语句无复用**：prepare 占 CPU 近 1/5——业务代码每次请求都 `db.prepare(sql)`。better-sqlite3 的 prepare 是真编译，热点路由应模块级缓存 statement（`const stmt = db.prepare(...)` 提到路由文件顶层或惰性 memo）。
2. **msrp-source 每调用两次额外查询**：`PRAGMA table_info`（schema 探测）+ 逐奖品 `IN(?)`。`PRAGMA` 结果应模块级缓存；`publicMsrp`（单奖品版）在 `fair/box` 的 items.map 里逐个调用 → 应一次 `sourcesForGoods(ids)` 批量。
3. **按盒子数线性重查**：`/api/fair/list` 每请求对 12 个盒子各跑一遍 `loadMxItems` + `pricing.applyBox` + EV 校验；`/api/goods/boxes/:id` 每请求全量扫 126 条在售槽位并逐行 JSON.parse。列表类端点（fair/list、goods/boxes）是**每请求固定成本 × 全目录**，目录扩大后延迟线性变差。

### 5.3 中间件链（`src/api/index.js` 逐项）

| 中间件 | 证据 | 实测影响 | 建议 | 风险 |
|---|---|---|---|---|
| 静态 `/assets` 同步 sniff（index.js:146-160） | 每请求 `openSync/readSync(12B)/closeSync` | 实测 `/assets/…svg` p50 0.727ms vs 小 JSON 0.394ms（+0.33ms）；**同步 fs 在事件循环上**，高并发静态回源时串行化 | 仅媒体子目录走 sniff（生产 nginx 已直接服务 `location ~* ^/assets/.*\.(js|css|woff2?|png|svg)$`），或以 `fs.open` 异步化/只对命中缓存的扩展名跳过 | 低；需保留“真型≠扩展名”纠正语义（U03） |
| 无压缩中间件 | index.js 无 gzip；nginx 才有（nginx-mx.conf:39-40） | `/api/goods/list?limit=100` **58,562B → gzip(6) 2,787B（4.8%）**；CPU 热点 `writev` 3.96% 与大响应相关 | 生产走 nginx 已压缩，风险仅限**绕过 nginx 直连 API** 的部署；如需 API 自带压缩，须遵守挂载链约束（C9）：写成 `app.use(require('./lib/gzip')())` 形式、用 Node 内置 zlib 实现、零新增依赖 | 低-中（压缩消耗 CPU，单核上限下可能拉低吞吐；建议只对 >1KB 的 JSON/文本开） |
| `express.json({limit:'10mb'})`（index.js:109） | 全局 10MB 上限 | GET 流量不涉及 body 解析，**本轮未测出影响**（未单独压 POST 大 body） | 保持现状即可；如担心滥用可按路由收窄上限 | 低 |
| 内存限流器（lib/security.js:144） | 按 `req.ip` 的 Map 计数，`RATE_LIMIT_MAX/WINDOW` env 可覆盖 | 单键 O(1)，未测出影响；但语义见 §3.4（共享 IP） | 不改缺省值；生产靠 `TRUST_PROXY_HOPS` 修正限流键 | — |
| GeoIP（services/fx-sync.js geoip） | 每请求 `X-Geo-Country` 头优先 + CIDR 表（按文件路径缓存） | self-time 0.81%（`loadCidrTable`/`v4ToInt`），小 | 可忽略 | — |
| JWT 验签（middleware/auth.js） | 每请求 `jwt.verify`（createPublicKey 1.31% + hash） | 会员场景每请求一次验签，量级可接受 | 无需改 | — |
| better-sqlite3 pragma（lib/db.js:71-73） | 仅 `journal_mode=WAL`、`foreign_keys=ON`、`busy_timeout=5000`；**未设 `synchronous`/`cache_size`/`mmap_size`/`temp_store`** | 读为主场景影响有限（SQLite 默认 2MB 页缓存对 500 奖品目录够用）；写密集（订单/回流）时 `synchronous=FULL` 每次 commit 都 fsync | 阶段 B 可评估：WAL 下 `synchronous=NORMAL`（断电可能丢最近提交但库一致）+ `cache_size`（如 -20000≈20MB）+ `temp_store=MEMORY`；**不改功能、不改 schema** | 中：synchronous 取值涉及耐久性取舍，需运营方确认；16 个闸门可守回归 |

### 5.4 前端（引用 T0 基线 + 本轮后端侧实测）

| 问题 | 证据 | 影响 |
|---|---|---|
| ① i18n 13 语言包全量 eager | 入口 `i18n-*.js` 1,322KB（gzip 454KB） | Slow 4G 下 FCP/LCP 8s 的第一因子 |
| ② 商店页 N+1 | `Shop.vue` 分页拉全部 500 奖品后逐个 `/api/goods/boxes/:id`；**实测 500 次调用 = 380ms 服务端 CPU + 500 次 HTTP 往返（串行）/251ms（25 并发），其中 390 次奖品不在售仍全量扫描** | 商店页 LCP 7,996ms；服务器每浏览一次商店 ≈ 0.38 核·秒 |
| ③ 奖品图未优化 | `src/h5/public/assets/mx/goods/` 存在 1MB 级 PNG 当缩略图 | 移动端流量与解码时间 |
| ④ Vant 全量 | JS 233KB + CSS 192KB | 首屏阻塞 |
| ⑤ 后台 echarts 全量 + 图标全注册 | Dashboard chunk 1,030KB；index 909KB | 后台首屏 |
| ⑥ PWA 预缓存 238 项/9MB | 首次访问后台全量下载 | 弱网首访 |
| ⑦ `/api/track/region-policy` 请求 2 次 | 路由守卫 + initRegionAdapter | 小（0.34ms/次）但翻倍 |

---

## 6. 上线风险评估（单机吞吐折算，假设写明）

**假设**：① 单实例（Node 单进程 + 单 SQLite 文件，本轮未测多实例）；② 机器规格与本机相近（16 逻辑核，API 可用 ≥2 核）；③ 以本轮同机压测的保守值打 7 折作为安全水位；④ 一个“浏览 PV”按 H5 首页 6 个 API 请求折算（商店页更重，见 §5.4②）；⑤ 不含图片静态流量（生产由 nginx/CDN 承担大头像）。

| 场景 | 实测吞吐上限 | 7 折安全水位 | 折算浏览量（6 req/PV） |
|---|---:|---:|---|
| public-read（游客浏览） | ~1,460 req/s | ~1,020 req/s | **~170 PV/s ≈ 1.0 万 PV/分钟 ≈ 61 万 PV/小时** |
| mixed（含会员/后台混合） | ~1,545 req/s | ~1,080 req/s | ~180 PV/s |
| member-read（登录态读） | ~2,300 req/s | ~1,600 req/s | —（每 PV 请求更少） |

- **可承载并发浏览器**：p95<100ms 目标下约 **100 并发浏览会话**（public-read 100 VU 实测 p95 87ms）；p95<50ms 下约 50 并发。按“同时在线 10% 会话在发请求”的行业粗算，单机支撑 **500–1,000 同时在线**是合理量级（推断，非实测）。
- **写能力**：非支付类写（地址增改删）~2,000 op/s 平台，WAL 无积压（§3.3）——写不是瓶颈（开盒/下单类写路径**未测**：属支付/下单红线范围，见附录 A）。
- **弹性**：单进程单核上限 → **垂直扩核对单实例无效**；要横向扩容需多实例 + 共享/拆分存储（限流器是进程内存 Map，多实例需换共享存储——lib/security.js 已留替换点说明）。**多实例未测**。
- **风险清单**：
  1. 限流共享 IP（§3.4）——上线前必须核对 `TRUST_PROXY_HOPS=1`（deploy 配置，T0 裁定）。
  2. 绕过 nginx 直连 API 的部署形态会放大 20 倍响应体积（§5.3 无压缩）。
  3. 目录增长敏感：`/api/goods/list`（全表排序）、`/api/fair/list`（按盒数线性）、`/api/goods/boxes/:id`（按在售槽位线性）的延迟随目录线性/超线性上涨；当前 500 奖品/12 盒的结论不能外推到 5,000 奖品（未测）。
  4. 生产模式（`NODE_ENV=production`）行为与 test 模式的差异未实测（生产自检拒绝本地开发库启动，属预期防护）。
  5. 同机压测保守；nginx 引入的 TLS/gzip 开销未计入。

---

## 7. 优化建议清单

### 7.1 阶段 B「本轮将修」（按收益/风险排序；改动点均在 TASK-CONTEXT §4.1 C4 允许范围内）

| # | 建议 | 改动点（文件） | 量化依据 | 预期收益 | 回归风险 |
|---|---|---|---|---|---|
| B1 | **新增批量“奖品在售查询”只读接口**（一次返回 goods_id→在售盒子/赔率映射，或按 100 个 id 过滤），配合 T4 把 Shop.vue 的 500 次反查换成 1 次 | 新建 `src/api/routes/goods-on-sale.js` **或**并入 `src/api/routes/goods.js`（两者都在 C4 名单内，**挂载位置需 T0 裁定**）；挂载行写 `app.use(require('./routes/goods-on-sale'))` 形态（C9 挂载链安全，require 在沙箱白名单内） | 500 次端点 = 380ms 服务端 CPU + 500 往返；批量 SQL 原型 **0.283ms/次**（全量映射）或 **0.220ms**（IN 100）；SQL 已验证：`json_extract(bg.mx_meta,'$.goods_id')` + JOIN，EXPLAIN 走 idx_bbg_boxid | 商店页 API 请求 55+→~6；服务端每浏览商店 CPU 380ms→<1ms；商店页 LCP 主要收益方 | 低（新增只读接口，不改既有契约；老接口保留） |
| B2 | **msrp-source 缓存 schema 探测 + 批量化**：`PRAGMA table_info(goods)` 结果按连接 memo；`fair/box` 的 items.map 里逐个 `publicMsrp` 改为一次 `sourcesForGoods(ids)` | `src/api/lib/msrp-source.js`（C4：lib/** 允许，非支付/资金） | 60s 窗口：PRAGMA 106,901 次=2.48s + IN(?) 98,664 次=1.18s；CPU self-time 5.07% | 移除 ~3.7s/60s 的纯开销（≈3-4% CPU），fair/box 与 goods/list 均受益 | 低（语义不变：列不存在→null；N47 红线由函数自身保证） |
| B3 | **热点路由 prepared statement 复用**（模块级缓存 stmt；优先 `/api/goods/list`、`/api/fair/list`、`/api/fair/box/:id`、`/api/box/detail/:id`、`/api/goods/boxes/:id`） | `src/api/routes/{goods,fair,box}.js`、可推广至 `routes/{config,track}.js`（均在 C4 名单） | prepare self-time 19.45%（含剖析开销，保守仍为最大单项）；SQL 侧 prepare/执行分离可省去每请求编译 | 预计总 CPU -10~15%，同吞吐下 p95 下降；是“目录扩大后延迟不变”的前提 | 中（改动面广；须逐文件跑 §1.7 的 16 个闸门 + 挂载链 C9 自查） |
| B4 | **`/api/goods/list` 排序成本**：`SCAN goods + TEMP B-TREE` 0.969ms/次。**本轮不建索引**（任务书口径）；阶段 B 两条路：a) `CREATE INDEX idx_goods_status_sort ON goods(status, sort DESC, id DESC)`（schema 变更，**database/** 归 T0，需裁定）；b) 不建索引改为内存内小目录缓存（500 行 × 秒级 TTL）——不改接口契约 | a) 需 T0 裁定；b) `src/api/routes/goods.js` | 7,978.6ms/60s（占该窗口全 SQL 时间 41%）；单次 0.969ms×高 QPS 直接吃单核 | goods/list CPU 成本 -80%+（a 或 b 均可） | a) SQLite 官方支持 DESC 索引列，风险低但动 schema；b) 需注意管理端改数据后的失效窗口 |
| B5 | **db.js pragma 调优**：`synchronous=NORMAL`（WAL 下安全-性能平衡点）+ `cache_size=-20000` + `temp_store=MEMORY`；`mmap_size` 可选 | `src/api/lib/db.js`（C4 允许） | 现仅 WAL/foreign_keys/busy_timeout（lib/db.js:71-73）；member-write 实测 ~2,000 op/s 已够用，收益主要在写尖峰与目录变大后 | 写事务延迟下降；防 `temp B-tree` 落盘 | 中：synchronous=NORMAL 在断电时可能丢最近已确认事务（WAL 库仍一致）——**需运营方确认容忍度**；16 个闸门守回归 |

> 收益预期均为推断量级（依据上表实测），阶段 B 实施后须**同口径复测对比**（同一命令、同一库副本）。

### 7.2 建议后续处理（本轮不动）

- **API 自带 gzip**（Node zlib 自实现、`app.use(require('./lib/gzip')())` 形态，零新增依赖）：仅当存在“绕过 nginx 直连 API”的部署形态时才有收益；生产 nginx 已压缩。
- **静态 sniff 异步化**：影响 0.33ms/请求，优先级低。
- **cluster 多实例 / 限流共享存储（Redis）**：单机余量充足，属扩容期工程（会打破“零新增依赖”，需另行立项）。
- **`/api/track/region-policy` 前端重复请求**（T4 可顺手合并）。
- **前端项 ①③④⑤⑥**（i18n 按需、奖品图、Vant/echarts 按需、PWA 精简）→ T4/T5 按阶段 A 设计稿实施，后端无需配合（除 B1 外）。

---

## 8. 复跑指南

见 `scripts/perf/README.md`（完整命令）。核心序列：

```bash
export PATH="/d/Apps/node-v24.22.3-win-x64:$PATH"
cd /d/project/manghe
# 1) 库副本 + 实例
cp /d/Temp/Administrator/manghe-ops-20261210/perf/db/perf.db /d/Temp/Administrator/manghe-ops-20261210/perf/work/perf-round.db
node scripts/perf/start-perf-api.mjs --name perfA --port 3999 --db <副本路径> --rate-max 10000000 --rate-window 60000
# 2) 种子会员 + 令牌（不落盘）
node scripts/perf/seed-perf-actors.mjs seed --db <副本> --count 420
# （按 README §2 铸令牌并 export MEMBER_TOKEN / ADMIN_TOKEN）
# 3) 阶梯/尖峰/稳态/单用户（命令同 README §3，--out 落 docs/perf/results/）
# 4) 停止实例
node scripts/perf/start-perf-api.mjs --stop --name perfA
```

复测对比口径：同场景、同阶梯（`10:30,25:30,50:30,100:30,200:30,400:30`）、同库副本规模、同 `--rate-max 10000000`；对比各档 req/s 与 p50/p95/p99。

---

## 附录 A：排除的支付/资金接口（零压测、零改动）

`/api/pay*`、`/api/pay/mx`、`/api/cashout*`、`/api/recycle*`、`/api/wallet*`、`/api/member/wallet`、`/api/callback/*`（callback/callback-mx/callback-dlocal/callback-payout/callback-3pl）、`/admin/pay*`、`/admin/cashout*`、`/admin/wallet*`、`/admin/recycles|payments|wallet_ledger|cashout`（资金类列表/队列也一并回避）、`/api/fair/open` 与一切下单类写接口（会产生扣款/订单）。合成会员 `balance=0`，无支付路径可触发。压测工具（`load-test.mjs`）的场景定义中不含上述任何路径。

**member-write 场景说明**：仅含收货地址 增/改/删（`/api/address/create|update|delete`）——非支付、非资金、非下单，且每个压测周期自清理（`--cleanup-addresses` 已把残留地址清零，实测收尾后 `member_address` 0 行）。

## 附录 B：原始数据索引

**仓库内（本轮产出）**：
| 文件 | 内容 |
|---|---|
| `docs/perf/results/load-baseline-single.json` | 单用户基线（22 接口 × 200 次） |
| `docs/perf/results/load-baseline-public-read.json` | 阶梯 public-read（复跑轮，含分端点/资源采样） |
| `docs/perf/results/load-baseline-member-read.json` | 阶梯 member-read |
| `docs/perf/results/load-baseline-member-write.json` | 阶梯 member-write（地址增改删） |
| `docs/perf/results/load-baseline-admin-read.json` | 阶梯 admin-read |
| `docs/perf/results/load-baseline-mixed.json` | 阶梯 mixed |
| `docs/perf/results/load-baseline-spike-public.json` | 尖峰 + 逐秒恢复序列 |
| `docs/perf/results/load-baseline-soak.json` | 5 分钟稳态 + 资源分桶 |
| `docs/perf/results/load-baseline-experiments.json` | 限流实验/静态 sniff/无压缩/N+1 实测/批量 SQL 原型 |
| `docs/perf/results/api-cpu-top.json` | CPU 剖析 Top 20 + 分类汇总 |
| `docs/perf/results/api-sql-profile.json` | SQL 剖析原始（60s 窗口全量语句统计） |
| `docs/perf/results/api-sql-report.json` | SQL Top（按耗时/次数） |
| `docs/perf/results/api-sql-explain.json` | Top 10 的 EXPLAIN QUERY PLAN |

**仓库内（T0 产出，只读引用）**：`docs/perf/results/web-h5-before.json`、`docs/perf/WEB-VITALS-LAB.md`、`baseline/h5-build.log`、`baseline/admin-build.log`。

**仓库外临时产物**（`D:/Temp/Administrator/manghe-ops-20261210/perf/work/`）：`cpuprof/perf-cpu-mixed.cpuprofile`（原始剖析）、`log-perf*.txt`（实例日志）、`state-perf*.json`（实例状态，含随机生成的一次性测试密钥，非生产凭据）、`sql-load-window.json`（剖析负载窗口的压测结果）。

**已知数据瑕疵（如实声明）**：首轮 `load-baseline-{member-read,member-write,admin-read,mixed}.json` 的分端点 `avg_bytes` 字段误记为阶段平均值（工具已修复，public-read 为修复后重跑的正确数据）；阶段级 `avg_bytes` 与全部延迟/吞吐/错误数据不受影响。mixed 首轮（含 403 的那轮）已作废并用修复后的场景定义重跑覆盖。

## 附录 C：本轮未测项（明确“未测”，不做推断）

- 支付/资金接口的一切性能行为（红线排除）。
- 开盒（`/api/fair/open`）、下单类写路径（会产生扣款/订单，红线排除）。
- `NODE_ENV=production` 生产模式实测（自检按设计拒绝开发库启动）。
- nginx 在环（TLS 终结、gzip、静态分流）的端到端压测；CDN。
- 多实例/cluster 水平扩展与跨实例限流。
- >5 分钟长稳态（任务书口径上限 5 分钟）、内存泄漏长周期观察。
- SMS 出口、CAPI 外呼等外部依赖通道的吞吐。
- 5,000+ 奖品目录规模下的延迟外推。
