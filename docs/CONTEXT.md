# V6MAX 复刻项目 — 上下文存档

> 此文件防止上下文丢失，每次续做前先读此文件。

## 目标
完整复刻 V6MAX 国际版盲盒系统的前台 H5 和管理后台，功能与目标站一致，代码自己写。

## 目标站
- H5 前台：`http://v6maxinth5.68api.cn/#/`
- 管理后台：`https://v6maxint.68api.cn/admin/index/index`
- 逆向素材：`E:\逆向\github\v6max-probe\`（H5 JS 127 个文件，admin_menu.json，admin_pages/）

## 技术栈选型（已定）
- **后端 API**：Node.js + Express（本机已有 v22.23.1 / npm 10.9.8，PHP 和 MySQL 不在 PATH）
- **数据库**：SQLite（开发阶段，无需安装；生产切 MySQL）
- **H5 前台**：Vue 3 + Vite + uni-app 风格路由（对照原站 H5 页面）
- **管理后台**：Vue 3 + Vite + layui 样式（对照原站 layui 后台）
- **开发目录**：`E:\逆向\1\`

## 项目结构
```
E:\逆向\1\
├── spec/           # 规格文档（接口、前后台功能清单）
│   ├── frontend/   # H5 页面清单
│   ├── backend/    # 后台页面清单
│   └── api/        # API 接口定义
├── docs/           # 项目文档
│   └── CONTEXT.md  # 本文件，续做前必读
├── src/
│   ├── api/        # Node.js Express 后端（主要开发目标）
│   ├── admin/      # 管理后台前端 Vue3
│   └── h5/         # H5 前台 Vue3
├── database/       # SQLite schema / 迁移脚本
└── tests/          # 接口与业务测试
```

## 已知的后台模块（92 页面，23 个分组）
见 `spec/backend/admin_menu.md`

## 已知的前台页面（67 个 chunk）
见 `spec/frontend/h5_pages.md`

## 已知的 API 候选（152 条路径）
见 `spec/api/candidates.csv`（原始在 `E:\逆向\github\v6max-probe\api_candidates.csv`）

## 开发进度（每次续做后在此更新）
**最新：** 见 `docs/PROGRESS.md`。已完成 **M0 骨架 + M1 素材采集与数据填充 + M2 概率体系重构**。

### 已完成
- [x] 目录和规格文件创建
- [x] 后端 API 项目初始化（Express + SQLite）+ 64 张表 schema
- [x] 核心 API：登录/注册、盲盒列表/详情/开盒、订单、余额、提现
- [x] 管理后台前端骨架（7 页）
- [x] H5 前台骨架（17 功能页 + 5 占位页）
- [x] 端到端流程跑通（购盒→开盒→入仓→余额→日志→幂等性）
- [x] **素材采集**：1380 个文件 / 106 MB / 369 条映射，远程图片引用归零
- [x] **运营数据导入**：blind_box 52 / blind_box_goods 510 / front_button 131 / goods 20 / tower_level 9 / agreement 3 / advert 5
- [x] **概率体系重构**：新建 `odds_item` 等级表（174 条 / 6 组），12/12 盲盒 rate_sum=100
- [x] **端到端抽奖验证**：12 次抽中分布符合理论值，余额/资金日志/订单全通

### 关键脚本（`src/api/`）
| 脚本 | 作用 |
|---|---|
| `harvest-assets.js` | 图片批量下载 → WebP 多尺寸 → `assets/images/` |
| `import-operations.js` | 后台运营数据 → 库（盲盒/按钮/协议/广告/爬塔等） |
| `import-api-data.js` | H5 API 响应 → 商城商品/分类 |
| `rebuild-probability.js` | **概率重建 v4**：快照 → `odds_item` + 奖品权重分摊 |
| `seed.js` | 测试数据注入 |
| `scripts/e2e-draw.js` | 端到端抽奖验证（`node scripts/e2e-draw.js <box_id> <次数>`） |

### ★ 概率数据模型（务必先读，踩过 4 轮坑）
```
odds_group (概率组, 多盲盒可共享)
  └─ odds_item (组内等级条目: A赏~N赏/神话款~普通/0碰~14碰, 全局唯一 id)
       └─ blind_box_goods (具体奖品, 通过 goods_level 关联等级)
```
- `odds_item.rate` = 该等级**总权重**；同等级下每个奖品均分
- 无奖品的等级，其权重按有奖品等级比例再分配 → 保证盲盒内奖品和 = 100
- **`rate_sum` 不保证 = 100**：一番赏类盲盒为 14 级各 0.33（总 4.62）→ 两级抽奖
- ⚠️ `odds.id` 是**全局主键**，BOX48 占用「A赏」id=462 后 BOX40 就拿不到 A赏等级行
  → 等级必须独立成表，**不能**按盲盒各存一份

### 下一步（M3 前后台页面全量实现）
- [ ] H5 前台 67 页：补齐玩法页（一番赏/对对碰/领主赏/爬塔/福利池/排行榜/擂台/福袋）
- [ ] H5 国际化接入：vue-i18n 9，5 语言 `zh-CN/zh-TW/en-US/es-419/ja-JP`，1318 键（词表在 `src/probe/locales/`）
- [ ] 设计令牌 CSS + 暗色模式（主色 #FFA933，底色 #EAEEFF，rpx 尺寸体系）
- [ ] 管理后台 92 页全量 CRUD（现仅 7 页）
- [ ] 积分商城数据（需登录态接口，当前为 0）
- [ ] 38 张 OSS 403 图（`dbchj`/`aldmh` 私有桶）→ 现为 SVG 占位

## ★ 逆向关键发现（目标站实测数据，务必先读）

### A. 已验证事实（浏览器实测 / 源码解析）
1. **UI 框架 = uView Plus**，不是 Vant。30+ `uv-*` 组件 + `mescroll` 滚动 + renderjs。
2. **国际化 = vue-i18n 9**，**5 种语言**：`zh-CN / zh-TW / en-US / es-419 / ja-JP`。
   完整词表已提取：`src/probe/locales/*.json` —— 每种语言 **50 个命名空间 / 1318 个键**，五语完全对齐。
3. **尺寸体系 = uni-app rpx**（设计稿 750 宽）：12.48px=24rpx、15.6px=30rpx、16.64px=32rpx、18.72px=36rpx。
4. **配色**（67 页全量统计得出）：
   - 主色 `#FFA933`（rgb(255,169,51)）
   - 辅色 `#B2A8FF` / `#A478FF` / `#874CFF`
   - 页面底色 `#EAEEFF`，卡片 `rgba(245,247,255,0.8)`
   - 文字 `#303133` / `#333` / `#606266` / `#999`
   - 圆角 6/8/10/12/16/20/24/28/30/36/40rpx
   - 字体 `Microsoft YaHei`
5. **H5 真实 API = 117 个端点**（带完整参数名），见 `spec/api/h5_real_endpoints.md`。
   约定：所有接口带 `lang=zh-CN` 查询参数。
6. **前端按钮配置系统**：`GET /api/common/get_front_buttons?scene=<场景>`，
   场景名 50+ 种（`home_float,home_grid,home_section`、`warehouse_goods_action`、
   `gameplay,tower_result_modal_action` 等），后台可配按钮文案/图片/跳转。
7. **模块开关**：`moduleGuard` chunk 控制功能模块启用。
8. **合规年龄门**：首页实测弹「年龄确认 / 本服务仅限 18 周岁及以上用户使用」。
9. **支付风控**：`paymentRisk` 独立 chunk。

### B. 多语言 = DB 字段后缀（后台实测）
`title/title_en/title_es`、`label/label_en/label_es`、`info/info_en/info_es`
→ 复刻沿用并扩展 `_ja/_tw`。

### C. 盲盒玩法标识
`a_type` + `type` 组合（type 3=擂台赏 pk_integer=1，4=低价单抽，7=普通盲盒；a_type 1=常规盲盒族）
- `open_animation` = flip（翻牌）→ 需支持多动画
- 保底/锁仓：`lock_enabled` / `lock_duration(7200s)` / `lock_trigger_percent(30)`
- 对对碰累积：`match_accumulate_enabled/threshold/min/max` 四参数一体
- 购买方案内嵌 JSON：`buy_data` = `{"方案ID":"数量"}`

### D. 已抓到的真实后台数据（`E:\逆向\github\v6max-probe\admin_pages\`，9 份）
| 文件 | 内容 |
|---|---|
| `盲盒列表.html` | **44 条盲盒完整记录**（图片URL、三语标题、概率分组、购买方案、开盒动画） |
| `admin_general_website.html` | **90 个站点配置字段**真实表单（中/英/西三语全文） |
| `admin_general_overseas.html` | **84 个海外/国际化字段**（站点模式、语言、币种、支付、合规、埋点） |
| `admin_compliance_probability_version.html` | **33 条概率版本快照**（SHA-256 `snapshot_hash` + 内嵌快照数据） |
| `admin_security_protect_settings.html` | 安全防护配置 |
| `admin_blind_box_match_probability_index.html` | 对对碰概率参数 |
| `提现列表.html` / `admin_ComplaintManage_index.html` | 空/报错响应 |

### E. 探查工具（可复用）
`E:\逆向\1\src\probe\harvest.mjs` —— 帧级探查管线：
逐页加载 → 截图 + DOM 树(含计算样式) + CSS 变量 + 全部网络请求(含响应体)。
- H5 模式：**67/67 页全部成功**，产物在 `src/probe/out/h5/<slug>/`
- 后台模式：读 `cj.txt` 的 PHPSESSID cookie（**当前已过期，需重新登录**）
- 浏览器：`PLAYWRIGHT_BROWSERS_PATH=D:\dev-tools\playwright-browsers`，
  Chromium 1248 完整版可驱动（playwright-core + executablePath）

### F. 素材采集
- H5 67 页共引用 **814 张图片**
- 后台配置含大量 OSS 图片 URL（logo/分享图/图标/背景）
- 已采集：`assets/data/image_map.json`、`assets/data/source_goods.json`
- 源站 API 奖品清单：500 条奖品、53 个盲盒、63 个等级样本、230 个图片 URL
- 可访问桶：`huixinyunmh`、`mhsc88`、`image.99blog.cn`
- 私有桶：`dbchj`、部分 `aldmh`，返回 403；复刻使用占位图
- 原版对照手册：`docs/ORIGINAL_REFERENCE.md`
- Codex 审查入口：`docs/CODEX_AUDIT_HANDOFF.md`
- Catpaw 执行入口：`docs/CATPAW_EXECUTION_HANDOFF.md`

## 核心业务规则（从原站观察）
1. 概率：每个奖品有 `rate` / `demo_rate` / `star_rate` 三档，版本化快照，SHA-256 哈希存档
2. 开盒：原子扣库存，`request_id` 幂等，记录使用的概率版本 ID
3. 订单状态机：`pending→paid→drawing→done / refunded`
4. 支付：多通道（Stripe/PayPal/余额），权重轮询，每通道有限额
5. 仓库：奖品入仓后可发货或兑换积分（`prize_exchange` → `exchange_integral`）
6. 邀请佣金：独立字段 `commission_income`，可提现通过 `/api/member/withdrawal`

## 重要注意
- cookie 文件 `E:\逆向\github\v6max-probe\cj*.txt` 含敏感凭据，不要提交 git
- `identity_check_debug.txt` 在参考仓库里有真实身份信息，不要读取或扩散
- 后台列表（提现/概率分组/盲盒订单等）在演示站返回 500，不影响我们自己实现
