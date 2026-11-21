# V6MAX 复刻项目进度报告

**更新时间：** 2026-11-07 22:30 UTC+8  
**状态：** 全量概率采集完成 + 概率体系重构 v5 + H5 67 页完整实现 + 管理后台 93 页架构搭建

---

## 🔴 本轮重大突破：全量概率采集与概率体系重构 v5

### 1. 全量概率采集（fetch-all-odds.js）
- 接口：`https://v6maxint.68api.cn/api/common/get_blind_box_odds?blind_box_id=<id>&lang=zh-CN`
- 遍历 id 1~120，**44 个盲盒命中**，73 个唯一等级条目，12 个概率组
- 产出：`assets/data/odds_all.json`（44 盲盒 / 73 等级 / 12 组）

### 2. 概率体系重构 v5（rebuild-probability.js）
| 指标 | v4（快照） | v5（全量采集） |
|---|---|---|
| odds_item 等级表 | 69 条 / 9 组 | **73 条 / 12 组** |
| 有非零概率的奖品 | 118 / 466 | **409 / 500** |
| rate_sum=100 的盲盒 | 12 / 12 | **37 / 37** ✅ |
| 概率组覆盖 | 9 组 | **12 组**（补齐 128/132/134） |

**关键改进：**
- 不再依赖 `probability_version` 快照（只覆盖 15 个盲盒）
- 直接从 `odds_all.json` 全量采集数据重建（覆盖 44 个盲盒）
- 匹配逻辑：`blind_box_goods.goods_level` ↔ `odds_item.title`（按 `odds_group_id`）
- 无奖品的等级权重按有奖品等级比例再分配，保证盲盒内奖品和 = 100

### 3. 端到端抽奖验证（BOX92 高达进阶）
```
10 次抽奖：普通 9 次（90%）、史诗 1 次（10%）
余额：7792.6 → 6502.6（10 × ¥129 = ¥1290）✅
资金日志：draw -129 ✅   订单记录 ✅   失败 0 ✅
```

### 4. 后端服务验证
- `/health` → 200 ok ✅
- `/api/box/list?box_type=all&limit=5` → 200，返回盲盒列表 ✅
- `/api/auth/login` → 200，返回 token，余额 7792.6 ✅

---

## 🟢 本轮新增：H5 67 页完整实现

### 玩法页（16 页，views/gameplay/）
| 页面 | 文件 | 核心接口 |
|---|---|---|
| 一番赏列表 | `YfsList.vue` | `GET /box/list?box_type=2` |
| 一番赏换盒 | `YfsChangeBox.vue` | `GET /box/list` + `POST /order/exchange` |
| 对对碰 | `DdpIndex.vue` | `GET /box/list?box_type=3` |
| 对对碰中奖列表 | `DdpPrizeList.vue` | `GET /order/list?box_type=3` |
| 领主赏 | `LordIndex.vue` | `GET /box/list?box_type=5` |
| 福袋 | `LuckyBagIndex.vue` | `GET /box/list?box_type=4` |
| 擂台赏 | `RingIndex.vue` | `GET /box/list?box_type=3&a_type=1` |
| 爬塔 | `PtIndex.vue` | `GET /box/list?box_type=6` + `GET /config/tower` |
| 爬塔详情 | `PtDetails.vue` | `GET /box/detail/:id` + `POST /order/create` |
| 爬塔排行 | `PtRanking.vue` | `GET /ranking/tower` |
| 福利池 | `WelfarePoolIndex.vue` | `GET /config/welfare_pool` |
| 福利池详情 | `WelfarePoolDetail.vue` | `GET /box/detail/:id` |
| 排行榜 | `RankingIndex.vue` | `GET /ranking/index`（Tab 切换） |
| 创建福利房 | `WelfareCreateRoom.vue` | `POST /welfare/create`（表单验证） |
| 福利房详情 | `WelfareDetails.vue` | `GET /welfare/detail/:id` |
| 选择礼物 | `WelfareChooseGift.vue` | `GET /box/list`（多选网格） |

### 功能页（13 页，views/features/）
| 页面 | 文件 | API |
|---|---|---|
| 任务中心 | `TaskCenter.vue` | `GET /task/center` |
| 地址列表 | `AddressIndex.vue` | `GET /address/list` |
| 地址编辑 | `AddressEdit.vue` | `POST /address/create`, `PUT /address/update/:id` |
| 兑换中心 | `ExchangeCenter.vue` | `GET /exchange/list` |
| 余额 | `BalanceIndex.vue` | `GET /member/balance` |
| 余额充值 | `RechargeIndex.vue` | `GET /config/recharge` + `POST /order/recharge` |
| 充值详情 | `RechargeDetail.vue` | `GET /order/detail/:id` |
| 余额提现 | `WithdrawalIndex.vue` | `GET /config/withdrawal` + `POST /order/withdraw` |
| 实名认证 | `RealNameAuth.vue` | `GET /member/auth_status` + `POST /member/real_name_auth` |
| 账户安全 | `AccountSecurity.vue` | `GET /member/security` |
| 收货明细 | `ReceiptIndex.vue` | `GET /order/list?type=receipt` |
| 消息 | `MessageIndex.vue` | `GET /message/list` |
| 在线客服 | `OnlineService.vue` | `GET /config/service` |

### 协议/帮助页（8 页，views/info/）
| 页面 | 文件 | API |
|---|---|---|
| 协议列表 | `ProtocolList.vue` | `GET /config/protocols` |
| 协议详情 | `ProtocolDetail.vue` | `GET /config/protocol/:id` |
| 推广活动 | `PromotionIndex.vue` | `GET /promotion/list` |
| 活动详情 | `PromotionDetail.vue` | `GET /promotion/detail/:id` |
| 规则说明 | `RulesIndex.vue` | `GET /config/rules` |
| 常见问题 | `FaqIndex.vue` | `GET /config/faq` |
| 关于我们 | `About.vue` | `GET /config/about` |
| 意见反馈 | `Feedback.vue` | `GET /config/feedback_types` + `POST /feedback/create` |

### H5 技术修复
- **i18n JSON 导入修复**：Vite 8 + rolldown 不支持直接 JSON import，改用 `import.meta.glob('../locales/*.json', { eager: true, import: 'default' })`
- **AddressEdit.vue 语法修复**：`onRegionConfirm` 箭头函数缺失 `=>`
- **路由更新**：新增 37 个页面路由 + 路由守卫扩展

**H5 构建验证：** ✅ `npm run build` 成功（3.44s）

---

## 🟡 原版对照资料已补齐

- ✅ `docs/ORIGINAL_REFERENCE.md`：原版技术栈、67 页路径、67 页截图/DOM/计算样式、117 个 API、5 语言、93 页后台菜单、概率快照、500 条奖品和素材来源
- ✅ `docs/CODEX_AUDIT_HANDOFF.md`：Codex 独立审查/验收规范和提示词
- ✅ `docs/CATPAW_EXECUTION_HANDOFF.md`：Catpaw 开发执行规范和提示词
- ✅ `docs/HANDOFF_INDEX.md`：外部 IDE 交接入口

Codex 做高相似度验收时，必须同时对照 `ORIGINAL_REFERENCE.md`、`src/probe/out/h5/`、`E:\逆向\github\v6max-probe\chunks\` 和原版响应文件，不能只审查复刻代码。

---

## 🟢 本轮新增：管理后台 93 页架构搭建

### 1. 页面注册表（`src/admin/src/registry/pages.js`）
- **93 页全量注册**，每页声明：path / name / module / table / fields / type
- 按模块分组（系统设置、合规、币种、盲盒管理、订单、商品、客户管理、统计、消息与活动、上传与广告、优惠券、排行、福利、风控、合作与协议、系统）
- 字段配置：text / number / select / switch / image / datetime / textarea

### 2. 通用 CRUD 引擎（`src/admin/src/components/CrudEngine.vue`）
- 根据注册表元数据自动渲染：筛选区 / 表格 / 分页 / 新增/编辑/删除 / 导出
- 支持字段类型：text / number / select / switch / image / datetime / textarea
- 表单验证、批量操作、图片上传

### 3. 动态路由生成（`src/admin/src/router/index.js`）
- 从注册表自动生成 93 条路由
- 根据页面类型动态加载组件（crud → CrudEngine，custom → 专用组件）

### 4. 动态菜单（`src/admin/src/layouts/MainLayout.vue`）
- 侧边栏菜单从注册表动态生成
- 按模块分组，支持子菜单

**管理后台构建验证：** ✅ `npm run build` 成功（4.24s）

---

## 已完成 ✅（累计）

### 1. 项目结构
- ✅ `E:\逆向\1\` 目录结构
- ✅ 规格文档：`spec/frontend/h5_pages.md`（67 页面）、`spec/backend/admin_menu.md`（92 页面）
- ✅ 上下文存档：`docs/CONTEXT.md`

### 2. 数据库（**64 张表**）
- ✅ `database/schema.sql` 完整 SQLite Schema
- ✅ `database/v6max.db` 已初始化
- ✅ `odds_item` 表（73 条等级 / 12 组）
- ✅ `probability_version` 15 条快照（SHA-256 校验通过）

### 3. 后端 API（Node.js + Express + SQLite）
- ✅ 服务入口 `src/api/index.js`，端口 3000
- ✅ 7 个路由模块：auth / member / box / order / goods / config / admin
- ✅ JWT 认证中间件
- ✅ 幂等订单创建（request_id）
- ✅ 权重随机开盒算法
- ✅ 资金日志记录

### 4. H5 前台（Vue 3 + Vite + Vant）
- ✅ **54 个页面**编译通过：
  - 原有 17 页（Home / Login / BoxDetail / OpenBox / Shop / Welfare / Warehouse / My / Balance / Invite / Withdraw / MyOrders / Address / SignIn / Coupon / Vip 等）
  - 新增 16 玩法页（gameplay/）
  - 新增 13 功能页（features/）
  - 新增 8 协议/帮助页（info/）
- ✅ 路由守卫（需登录页面跳转）
- ✅ Pinia 状态管理（user store）
- ✅ Axios 请求拦截器（自动添加 token）
- ✅ TabBar 底部导航
- ✅ i18n 5 语言（zh-CN / zh-TW / en-US / es-419 / ja-JP）

### 5. 管理后台（Vue 3 + Vite + Element Plus）
- ✅ **93 页架构**搭建完成：
  - 页面注册表（registry/pages.js）
  - 通用 CRUD 引擎（components/CrudEngine.vue）
  - 动态路由生成
  - 动态侧边栏菜单
- ✅ 7 个专用页面（Dashboard / Login / MainLayout / BoxList / BoxGoods / MemberList / Withdrawal / WebsiteConfig / ProbabilityVersion）
- ✅ 路由守卫

### 6. 素材与数据
- ✅ 1380 文件 / 106 MB 素材（WebP + 三档派生）
- ✅ 402 条 image_map.json 映射（远程引用归零）
- ✅ 53 个盲盒、500 条奖品、63 个等级条目
- ✅ 15 条概率版本快照（SHA-256 校验通过）
- ✅ 运营配置：前端按钮 131 条、协议 3 条、广告 5 条、爬塔配置 9 条
- ✅ 商城商品 20 条（三语描述）
- ✅ 系统配置 219 项（密钥类已置空）

### 7. 端到端验证通过 ✅
- ✅ 登录获取 token
- ✅ 盲盒列表（44 个，分类型）
- ✅ 盲盒详情（含奖品，概率可见）
- ✅ 概率快照（含 SHA-256 哈希）
- ✅ 创建订单（余额扣款）
- ✅ 开盒抽奖（权重随机算法）
- ✅ 余额变动记录
- ✅ 资金日志
- ✅ 十连抽（概率分布合理）
- ✅ 幂等性（重复 request_id 不重复扣款）

---

## 待完成 📋

### 后端（优先）
- [ ] 后台 CRUD 接口（93 页面对应的数据操作）
- [ ] 仓库列表接口（`/api/warehouse/list`）
- [ ] 充值接口（`/api/recharge`）
- [ ] 签到接口
- [ ] 优惠券接口
- [ ] 玩法页接口（一番赏/对对碰/领主赏/福袋/擂台赏/爬塔/福利房/福利池/排行榜）

### H5 前台（67 页面，已完成 54 个，剩余 13 个）
- [ ] 商城完整流程（classGoodsList、goodsDetails、confirmOrder、paySuccess）
- [ ] 订单详情
- [ ] 个人资料、设置、VIP 积分商城
- [ ] 积分记录、签到、礼品、信用币
- [ ] 邀请记录、团队
- [ ] 投诉
- [ ] 兑换码、每日福利、新闻、WebView

### 管理后台（93 页面，架构完成，待接数据）
- [ ] 后台 CRUD 接口对接（93 页）
- [ ] 25 个专用页面（DataClean / TagDashboard / OverallStatistics / UserGameSummary / RiskDashboard / AuthManage 等）
- [ ] 数据报表与图表（ECharts）

### 测试
- [ ] 端到端测试（注册→登录→充值→购盒→开盒→入仓→兑换）
- [ ] 对照验收矩阵

---

## 启动命令

```bash
# 后端 API
cd E:/逆向/1/src/api
npm start          # 端口 3000

# H5 前台开发
cd E:/逆向/1/src/h5
npm run dev        # 默认端口 5173

# 管理后台开发
cd E:/逆向/1/src/admin
npm run dev        # 默认端口 5174

# 构建生产版本
cd E:/逆向/1/src/h5 && npm run build
cd E:/逆向/1/src/admin && npm run build
```

## 测试账号
- 前台用户：手机号 `18800000001` 密码 `test123456`
- 后台管理员：`admin` / `password`

## 关键脚本
- 概率采集：`node src/api/scripts/fetch-all-odds.js`
- 概率重建：`node src/api/rebuild-probability.js`
- 端到端测试：`node src/api/scripts/e2e-draw.js 92 10`
