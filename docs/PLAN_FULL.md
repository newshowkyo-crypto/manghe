# V6MAX 复刻 — 完整系统实施方案

> 版本 v2.0 ｜ 2026-11-07 ｜ 目标：从"能跑通的骨架"升级为"国际标准的可视化商业系统"

---

## 0. 现状与目标差距（诚实盘点）

### 0.1 当前已完成（骨架级）
| 层 | 现状 | 覆盖率 |
|---|---|---|
| 数据库 | 63 张表 Schema + 测试数据 | 表结构 ~90% |
| 后端 API | 19 个接口（auth/member/box/order/goods/config/admin） | **~12%** |
| H5 前台 | 17 个功能页 + 5 个占位页 | **~33%** |
| 管理后台 | 7 个页面 | **~7.6%** |
| 国际化 | 3 语言词条文件（未接入） | **~5%** |
| 素材 | 0 | **0%** |

### 0.2 目标覆盖
| 维度 | 目标 |
|---|---|
| 管理后台页面 | 93 个（1 首页 + 92 子页）**全部可操作 CRUD** |
| H5 页面 | 67 个页面 **全部有完整 UI/UX** |
| 玩法模块 | 盲盒 / 一番赏 / 对对碰 / 领主赏 / 福袋 / 擂台赏 / 爬塔 / 福利房 / 福利池 / 排行榜 |
| 语言 | zh-CN / en-US / es-ES / pt-BR / ja-JP / ko-KR / ar-AE(RTL) |
| 货币 | 多币种 + 汇率 + 国家绑定 + 本地化格式 |
| 素材 | 目标站真实图片/文案/配置 自动采集 → 本地库 |

---

## 1. 目标站实测素材发现（本方案的基石）

逆向过程中在 `E:\逆向\github\v6max-probe\admin_pages\` 抓到了**目标站后台的真实 API JSON 响应**，这是最高价值的采集源：

| 文件 | 内容 | 价值 |
|---|---|---|
| `盲盒列表.html` | 44 条盲盒完整记录 | 真实商品图 URL、三语言标题、概率分组、购买方案、动画类型 |
| `admin_general_website.html` | 95KB 网站配置 | 全站参数结构 |
| `admin_general_overseas.html` | 39KB 海外站点配置 | 多站点/多语言/多币种配置范式 |
| `admin_compliance_probability_version.html` | 70KB 概率版本快照 | 合规审计范式 |
| `admin_blind_box_match_probability_index.html` | 对对碰概率 | 对对碰玩法参数 |
| `admin_security_protect_settings.html` | 风控拦截机制 | 风控规则参数 |
| `海外改造总览.html` | 24KB | 海外改造功能清单 |

**盲盒记录字段实录**（来自实测 JSON）：

```json
{
  "id": 92, "title": "高达进阶", "title_en": "Gundam Upgrade", "title_es": "Gundam Upgrade",
  "image": "https://mhsc88.oss-cn-beijing.aliyuncs.com/uploads/20260519/937abc6b...png",
  "footer_image": "...", "label": "谁是擂主", "label_en": "Who Is the Champion?",
  "price": "129.000", "integral_price": "129.000",
  "value_range": "40,1888", "odds_group_id": 135,
  "buy_data": { "3": "1", "1": "1" },
  "a_type": 1, "type": 3, "total_box_count": 10,
  "open_animation": "flip", "queue_mode": 0,
  "match_accumulate_enabled": 1, "match_accumulate_threshold": 10,
  "lock_enabled": 1, "lock_duration": 7200, "lock_trigger_percent": 30,
  "tower_play_mode": 1, "status": 1, "is_hot": 1
}
```

### 关键结论（推翻此前多处推断）

1. **多语言是字段级后缀**：`title/title_en/title_es`、`label/label_en/label_es`、`info/info_en/info_es` → 复刻必须沿用同一范式，扩展到 `_ja/_ko/_ar`
2. **盲盒玩法由 `a_type` + `type` 组合**：`type` 3 = 擂台赏（pk_integer=1），4 = 单抽低价，7 = 普通盲盒；`a_type` 1 = 常规盲盒族
3. **购买方案内嵌**：`buy_data` 是 `{"方案ID": "数量"}` 的 JSON 字符串，不是独立外键
4. **开盒动画可配置**：`open_animation` = `flip`（翻牌）→ 复刻需支持多种动画
5. **保底/锁仓机制存在**：`lock_enabled / lock_duration / lock_trigger_percent`（锁定 7200 秒、触发阈值 30%）
6. **对对碰累积机制**：`match_accumulate_*` 四参数一体的玩法参数

---

## 2. 总体架构

```
E:\逆向\1\
├── assets/                    # 素材仓库（采集落地）
│   ├── h5/                    # H5 原始 CSS/JS/字体
│   ├── admin/                 # 后台原始 CSS
│   ├── images/                # 下载的图片（本地化）
│   │   ├── blind_box/  goods/  prize/  banner/  avatar/  icon/
│   └── raw/                   # 原始 API JSON 快照
├── src/
│   ├── api/                   # Node.js + Express
│   │   ├── routes/
│   │   │   ├── generic/       # ★ 资源化 CRUD 引擎
│   │   │   └── business/      # 业务接口（抽盒/支付/提现…）
│   │   ├── i18n/              # 服务端多语言/多币种
│   │   └── seed/
│   ├── h5/                    # Vue3 + Vant + vue-i18n
│   │   └── src/{views,components,composables,locales,styles,stores}
│   ├── admin/                 # Vue3 + Element Plus + vue-i18n
│   │   └── src/{views,components,registry,locales,styles}
│   └── collector/             # ★ 素材采集器
├── database/
└── docs/
```

### 2.1 三层解耦原则
- **素材层**（assets/ + DB 资源表）→ 页面只消费资源 ID/URL，不硬编码
- **资源层**（通用 CRUD 引擎）→ 93 个后台页共用同一引擎，页面只声明"元数据"
- **业务层**（玩法引擎）→ 抽盒/对对碰/领主赏等各自独立模块，共享奖品池与概率引擎

---

## 3. UI/UX 设计体系

### 3.1 设计令牌（Design Tokens）
H5 与后台共用一套语义化令牌，各自定义映射：

```
色板（H5 移动端）
--c-primary        #6C5CE7  主色（盲盒紫）
--c-primary-dark   #5A4BD1
--c-accent         #FF6B6B  次强调（抽奖/中奖）
--c-gold           #F5A623  稀有度·SSR
--c-success        #22C55E  普通/R
--c-info           #3B82F6  SR
--c-danger         #EF4444  SSR/警示
--c-bg             #F6F7FB  页面底
--c-surface        #FFFFFF  卡片
--c-text-1         #14161C  主文字
--c-text-2         #6B7280  次文字
--c-text-3         #9CA3AF  辅助
--c-border         #E8EAF0
--c-mask           rgba(20,22,28,.55)

间距  4 / 8 / 12 / 16 / 20 / 24 / 32
圆角  sm 6 / md 10 / lg 14 / xl 20 / pill 999
阴影  1 0 1px rgba(16,24,40,.04)
      2 0 4px rgba(16,24,40,.06)
      3 0 12px rgba(16,24,40,.10)
字体  -apple-system / "PingFang SC" / "Helvetica Neue"
      数字统一 font-variant-numeric: tabular-nums
层级  navbar 100 / sticky 200 / overlay 900 / modal 1000 / toast 1100
```

### 3.2 H5 组件规范
- **导航**：顶部胶囊导航（返回 / 标题 / 消息），底部 TabBar（首页/商城/仓库/我的）
- **盲盒卡片**：主图 3:4 + 价格徽标 + 稀有度角标 + 销量 + 热度条
- **稀有度视觉**：N 灰 / R 蓝 / SR 紫 / SSR 金（渐变 + 光效）
- **开盒动画**：`flip` 翻牌（默认）/ `shake` 摇晃 / `wheel` 转盘 / `lottery` 老虎机 / `burst` 爆闪
- **骨架屏**：所有列表加载态使用 shimmer
- **空态**：统一插画 + 文案 + CTA
- **暗色模式**：`prefers-color-scheme` + 手动开关，写入 localStorage

### 3.3 后台 UI 规范（对标 layui 但现代化）
- 左侧菜单 240px 可折叠 → 64px 图标态
- 顶部栏：面包屑 / 全局搜索 / 语言切换 / 币种切换 / 消息 / 管理员
- 列表页统一结构：筛选区(可折叠) → 操作栏(新增/批量/导出) → 表格 → 分页
- 表格：斑马纹、悬停高亮、列宽可调、操作列固定右侧
- 表单：分组卡片、必填标记、联动校验、底部固定操作条
- 图表：ECharts（趋势柱线/占比环图/地域地图/实时漏斗）
- 大屏：风控大屏用全屏 + 粒子背景 + 实时滚动告警

### 3.4 响应式
- H5：320 / 375 / 414 / 768（平板双栏）/ 1024
- 后台：≥1440 三栏、1200 两栏、≤768 抽屉化菜单 + 卡片式表格

---

## 4. 国际化规范（i18n）

### 4.1 语言矩阵
| Locale | 名称 | RTL | 覆盖范围 |
|---|---|---|---|
| zh-CN | 简体中文 | 否 | 全量 |
| en-US | English | 否 | 全量 |
| es-ES | Español | 否 | 全量 |
| pt-BR | Português (BR) | 否 | 全量 |
| ja-JP | 日本語 | 否 | 全量 |
| ko-KR | 한국어 | 否 | 全量 |
| ar-AE | العربية | **是** | 全量 + RTL 布局镜像 |

### 4.2 三层本地化
1. **UI 文案层**：`vue-i18n` 词条，命名空间 `common/auth/home/box/shop/...`
2. **业务数据层**：DB 字段后缀范式 `title / title_en / title_es / title_ja / title_ko / title_ar`
3. **格式层**：`Intl.NumberFormat`（货币/数字）、`Intl.DateTimeFormat`（日期时间）、`Intl.RelativeTimeFormat`（"3分钟前"）

### 4.3 多货币
```
currency 表：code / symbol / rate_to_base / decimals / is_default
country_currency 表：country_code / currency_code / is_default
展示 = (金额 × rate_to_base) → 按 locale 格式化
```
- 金额一律存 base（CNY）整数分或 DECIMAL(10,3)，展示层换算
- 前台根据 `Accept-Language` + IP 国家自动选币种，可手动覆盖
- 后台提供"以任意币种查看报表"开关

### 4.4 时区
- 存 UTC 时间戳，API 传 `X-Timezone`（IANA），服务端转本地时区输出
- 活动/签到/排行榜按站点时区分日切

### 4.5 RTL
- `dir="rtl"` 切换 + CSS logical properties（`margin-inline-start` 替代 `margin-left`）
- 图标方向镜像（箭头类）

---

## 5. 素材采集与填充体系 ★

### 5.1 采集器清单

| 采集器 | 目标 | 方法 | 落地 |
|---|---|---|---|
| `collect-admin-apis` | 93 个后台接口响应 | 带 cookie 逐页请求，落原始 JSON | `assets/raw/<模块>.json` |
| `collect-images` | 图片 URL 批量下载 | 解析 JSON 中 URL → 并发下载 → 去重哈希 | `assets/images/` + `upload_file` 表 |
| `collect-h5-assets` | H5 CSS/JS/字体 | 解析 index.html → 下载 | `assets/h5/` |
| `collect-i18n` | 三语言文案对照 | 从数据中提取 `_en/_es` 字段 → 生成词条 | `src/*/src/locales/` |
| `collect-config` | 系统配置项 | 采集各配置页 JSON → 映射到 sys_config | `sys_config` 表 |
| `collect-menu` | 菜单树 | 已有 admin_menu.json | `admin_menu` 表 |
| `image-optimize` | 图片本地化 | WebP 转换 + 多尺寸 + 模糊占位 | `assets/images/` |
| `fill-seed` | 入库 | 采集 JSON → 表映射 → upsert | 数据库 |

### 5.2 采集流水线
```
目标站 ──HTTP──> 原始 JSON 快照 (assets/raw/)
                      │
                      ├── 图片 URL ──> 下载 ──> WebP/多尺寸 ──> 本地 CDN 路径
                      ├── 多语言字段 ──> 词条抽取 ──> i18n JSON
                      ├── 配置项 ──> 字段映射表 ──> sys_config
                      └── 业务数据 ──> 表映射表 ──> 批量 upsert
```

### 5.3 素材使用规范
- **不硬编码**：DB 存 URL，前端 `Img` 组件统一 `loading=lazy` + `error` 占位 + `fallback`
- **版权注意**：采集到的商品图仅用于本地演示/复刻研究用途，正式上线前需替换为自有素材（文档中标注）
- **可替换**：每条素材记录带 `source_url`（原始）、`local_path`（本地），后台可一键切换

### 5.4 后台素材管理页（对应原站"上传文件管理"）
- 图库网格浏览 / 按模块筛选 / 批量上传 / 引用计数 / 替换 / 删除 / 未使用清理

---

## 6. 后台 93 页可视化架构 ★

### 6.1 核心思路：注册表 + CRUD 引擎
不为 93 个页面各写一个 Vue 文件，而是：

```
src/admin/src/registry/
├── index.js          # 注册所有页面
├── fields/           # 字段类型库
│   ├── text.js  number.js  select.js  switch.js
│   ├── image.js  richtext.js  date.js  money.js
│   ├── relation.js  json.js  percent.js  multiImage.js
└── pages/            # 页面专属配置
    ├── blindBox.js  member.js  order.js  ...
```

**页面声明示例**：
```js
export default {
  key: 'blind_box.list',
  path: '/admin/blind_box/index',
  title: '盲盒列表',
  titleEn: 'Blind Box List',
  icon: 'layui-icon-gift',
  module: 'blind_box',
  resource: 'blind_box',              // ← 通用 CRUD 引擎自动接管
  columns: [
    { field: 'image', label: '封面', type: 'image', width: 80 },
    { field: 'title', label: '名称', type: 'text', search: true },
    { field: 'price', label: '价格', type: 'money' },
    { field: 'status', label: '状态', type: 'switch', enum: {0:'禁用',1:'启用'} },
  ],
  form: [
    { field: 'title', label: '名称', type: 'text', required: true },
    { field: 'title_en', label: 'Name (EN)', type: 'text' },
    { field: 'image', label: '封面', type: 'image' },
  ],
  actions: ['add','edit','delete','export','batch'],
  hooks: { afterList: 'refreshStats' },
}
```

**引擎能力**：
- 分页 / 排序 / 组合筛选 / 模糊搜索
- 新增 / 编辑 / 删除 / 批量删除 / 批量状态
- 表单校验（必填、正则、范围、联动）
- 导入导出（CSV / Excel）
- 列显隐 / 排序拖拽 / 密度切换
- 操作日志自动记录

### 6.2 需要专用页面的（不用通用引擎）
| 页面 | 原因 | 实现 |
|---|---|---|
| 管理首页 | 仪表盘 | ECharts 多卡 + 实时数据 |
| 风控数据大屏 | 全屏可视化 | 粒子背景 + 地图 + 滚动告警 |
| 概率版本快照 | 哈希校验 | 差异对比视图 |
| 开奖记录审计 | 合规审计 | 链式校验 + 导出 |
| 标签看板 | 可视化看板 | 拖拽标签墙 |
| 海外改造总览 | 站点矩阵 | 多站点状态卡 |
| 平台出赏总览 / 用户金额汇总 | 统计报表 | 图表 + 明细下钻 |
| 合作申请列表 | 审批流 | 审批状态机 |
| 协议列表 | 富文本 | 富文本编辑器 |
| 后台权限配置 | 权限树 | 树形勾选 |

### 6.3 页面清单与实现方式（93 页全覆盖）

| 模块 | 页数 | 主要资源 | 实现 |
|---|---|---|---|
| 管理首页 | 1 | 聚合统计 | 专用仪表盘 |
| 系统设置 | 15 | sys_config / currency / country_currency / currency_rate / upload_file | 通用 + 专用（海外总览、合规策略、概率快照、开奖审计、维护页） |
| 盲盒管理 | 5 | blind_box / blind_box_goods / buy_plan / odds_group / tower_level | 通用 CRUD |
| 订单管理 | 6 | prize_record / prize_give_log / complaint / goods_order / blind_box_order / recharge_order | 通用 CRUD + 专用（投诉工单） |
| 商城管理 | 4 | goods_category / goods / integral_goods / integral_goods_category | 通用 CRUD |
| 客户管理 | 9 | member / member_level / money_log / withdrawal / qiandao_log / member_address / member_bank / popularize_log / member_consumption_level | 通用 CRUD |
| 数据报表 | 2 | 聚合 | 专用报表 |
| 交易配置 | 3 | sys_config / blind_box / general_bank | 通用 + 专用 |
| 消息管理 | 1 | notice | 通用 CRUD |
| 用户标签 | 2 | member_tag / member_tag_rel | 通用 + 看板 |
| 活动管理 | 6 | sys_reward / task / cdkey / card / member_card | 通用 CRUD |
| 营销运营 | 4 | qiandao_set / fenxiao_set / short_link_set / red_packet | 通用 + 专用 |
| 网站运营 | 7 | upload_file / front_button / news_category / news / advert / short_link | 通用 + 专用（数据清理） |
| 对对碰管理 | 3 | ddp_probability / ddp_record / ddp_guarantee_goods | 通用 CRUD |
| 领主赏管理 | 1 | lord_record | 通用 CRUD |
| 优惠券管理 | 4 | coupon_template / member_coupon | 通用 CRUD |
| 排名榜管理 | 2 | rank_prize_log / rank_info | 通用 CRUD |
| 福利房管理 | 3 | welfare_room / welfare_room_goods / welfare_pool | 通用 CRUD |
| 风控管理 | 7 | risk_alert / security_log / payment_risk_log / payment_chargeback_log | 专用（5 专用 + 2 通用） |
| 合作申请列表 | 1 | cooperation | 专用审批 |
| 平台协议管理 | 1 | agreement | 专用富文本 |
| 管理权限配置 | 5 | auth_group / admin / admin_log / auth / admin_safe_set | 专用 + 通用 |
| APP版本管理 | 1 | app_version | 通用 CRUD |

---

## 7. H5 67 页 UI/UX 完整规划

### 7.1 页面分组
| 分组 | 页数 | 页面 |
|---|---|---|
| 认证 | 5 | 登录、注册、找回密码、绑定手机、第三方 |
| 首页 | 6 | 首页、分类、搜索、公告详情、活动中心、新人引导 |
| 盲盒 | 10 | 列表、详情、购买方案、概率快照、开盒动画、中奖记录、奖品详情、保底说明、规则、评价 |
| 玩法 | 16 | 一番赏、对对碰、领主赏、福袋、擂台赏、爬塔、福利房、福利池、排行榜、抽奖记录 |
| 商城 | 8 | 商城首页、分类、商品详情、购物车、结算、订单、支付成功、物流 |
| 仓库 | 6 | 仓库首页、奖品详情、兑换积分、填单发货、转赠记录、地址簿 |
| 资金 | 8 | 余额、充值、提现、银行卡、提现记录、资金日志、币种切换、邀请佣金 |
| 社交 | 6 | 邀请页、邀请记录、排行榜、签到、优惠券、VIP |
| 订单 | 4 | 我的订单、订单详情、退款、售后 |
| 其他 | — | 关于、协议、设置、语言选择、帮助中心、客服 |

### 7.2 关键页面深度设计

**首页**：顶部搜索 + 分类 Tab → 主 Banner 轮播 → 玩法金刚区（8 宫格带动效）→ 热门盲盒横滑 → 新品 → 活动位 → 底部 TabBar

**盲盒详情**：360° 主图轮播 + 视频位 → 价格区（多币种切换）→ 概率分布条形图 → 奖品池（按稀有度分组）→ 购买方案卡（单抽/五连/十连）→ 规则/快照入口 → 相关推荐

**开盒动画**：全屏遮罩 → 盒体缩放 → 翻牌逐张（间隔 300ms，带光效和音效开关）→ 结果弹层（可分享、可截图）→ 入仓动画

**仓库**：状态 Tab（在库/已兑换/已发货）→ 奖品卡片网格 → 批量选择 → 底部操作条（批量兑换积分 / 批量发货）

**商城**：左侧分类 + 右侧瀑布流 → 商品卡 → 详情页（多图 + SKU + 数量 + 立即购买/加购）

**排行榜**：日/周/月/总榜 Tab → 前三名特殊展示 → 列表 → 奖励规则

### 7.3 状态管理
```
stores/
├── user.js      用户信息、余额、货币、VIP
├── box.js       盲盒列表、当前盲盒、概率快照
├── order.js     订单、抽奖结果
├── cart.js      购物车
├── app.js       语言、主题、币种、地区、全局配置
└── notify.js    Toast / Dialog 全局
```

---

## 8. 后端 API 重构

### 8.1 通用 CRUD 引擎
```
GET    /api/admin/:resource          分页列表（筛选/排序/搜索）
GET    /api/admin/:resource/:id      详情
POST   /api/admin/:resource          新增
PUT    /api/admin/:resource/:id      编辑
DELETE /api/admin/:resource/:id      删除
POST   /api/admin/:resource/batch    批量操作
GET    /api/admin/:resource/export    导出
POST   /api/admin/:resource/import    导入
```
- 资源元数据在服务端 `resources.js` 声明（与前端 registry 同源，服务端为准）
- 白名单资源名，防注入
- 字段级权限（auth_group 控制）
- 全量操作写 `admin_log`

### 8.2 业务接口（补齐玩法）
```
/api/game/draw            抽盒（支持 box_type 路由到不同玩法）
/api/game/yfs/draw        一番赏
/api/game/ddp/join|draw   对对碰
/api/game/lord/draw       领主赏
/api/game/bag/draw        福袋
/api/game/ring/join       擂台赏
/api/game/tower/draw      爬塔
/api/game/welfare/draw    福利房
/api/order/create|pay|list|detail
/api/member/recharge|withdraw|transfer
/api/coupon/available|use
/api/task/signin
/api/rank/list
```

### 8.3 服务端 i18n
- `Accept-Language` → 解析 locale → 从 `i18n` 表取字段对应语言列
- `X-Currency` + `X-Timezone` 头 → 金额换算 + 时间本地化
- 内容多语言存 `content_zh/en/es/...` 列，按 locale 选列，缺失回退 zh

---

## 9. 里程碑与任务分解

### M1 — 素材采集与基础设施（当前）
- [ ] 采集器：`collect-admin-apis`（93 接口）
- [ ] 采集器：`collect-images`（批量下载 + WebP + 多尺寸）
- [ ] 采集器：`collect-h5-assets`
- [ ] 采集器：`collect-i18n`（词条抽取）
- [ ] 采集器：`fill-seed`（表映射 + upsert）
- [ ] 采集结果落 `assets/` + 入库 + 写采集报告
- [ ] H5 i18n 接入（语言切换、locale 持久化、RTL）
- [ ] H5 设计令牌 CSS + 暗色模式
- [ ] Admin 设计令牌 + 布局升级

### M2 — 后端资源化 + 完整业务
- [ ] 资源元数据表 `resources.js`（93 资源）
- [ ] 通用 CRUD 路由
- [ ] 服务端 i18n / 多币种 / 时区中间件
- [ ] 玩法引擎（10 类）
- [ ] 补齐 150+ 接口

### M3 — 后台 93 页
- [ ] CRUD 引擎前端版 + 字段类型库（15 类）
- [ ] 页面注册表（93 个声明）
- [ ] 通用页 75 个
- [ ] 专用页 18 个
- [ ] 图表/大屏/报表/审批/权限树

### M4 — H5 67 页
- [ ] 公共组件库（25+ 组件）
- [ ] 67 页面全部重做
- [ ] 开盒动画引擎（5 种）
- [ ] 移动端适配 + PWA

### M5 — 联调与打磨
- [ ] 全流程端到端测试
- [ ] 多语言抽检（7 语言 × 关键页）
- [ ] 多货币抽检
- [ ] 性能优化（首屏 < 1.5s）
- [ ] 文档补全

---

## 10. 验收标准

| 项 | 标准 |
|---|---|
| 后台页面 | 93/93 可打开且有真实数据与可操作 CRUD |
| H5 页面 | 67/67 有完整 UI，无占位符 |
| 国际化 | 7 语言全覆盖，切换无硬编码残留 |
| 多货币 | 至少 5 币种，金额换算与格式正确 |
| 素材 | 采集工具可重复运行；图片本地化 ≥ 200 张 |
| 玩法 | 10 类玩法均可完成"下单→支付→开奖→入仓→结算"闭环 |
| 性能 | H5 首屏 LCP < 2s，后台首屏 < 1.5s |
| 数据 | 无 PII 泄露；提现/支付有风控拦截 |

---

## 11. 风险与对策

| 风险 | 对策 |
|---|---|
| 目标站有反爬/验证码 | 采集降速 + 复用已有 cookie + 失败可续跑 |
| 图片版权 | 仅本地演示，标注 source_url，上线前替换 |
| SQLite 性能瓶颈 | 抽象 DB 层，schema 已兼容 MySQL 语法，预留迁移脚本 |
| 93 页工作量 | 用注册表+引擎把 93 个页面压缩为 93 份元数据声明 |
| 7 语言文案量 | 先 M2/M3 打通机制，M4 补文案，M5 抽检 |

---

## 12. 决策记录

| # | 决策 | 理由 |
|---|---|---|
| D1 | 后台用"注册表 + 通用引擎"而非 93 个独立页面 | 工作量与一致性最优，且与原站 layui 表格交互模型天然吻合 |
| D2 | 多语言沿用 DB 字段后缀范式 | 与目标站实测数据完全一致（title_en/title_es），迁移成本最低 |
| D3 | 金额存 base，展示层换算 | 汇率随时变动，避免历史数据失真 |
| D4 | 素材本地化但保留 source_url | 可追溯 + 可替换 |
| D5 | 开发用 SQLite，生产 MySQL | 本机无 MySQL；schema 已按 MySQL 兼容写法 |
| D6 | 目标站素材仅用于本地复刻研究 | 版权合规 |

---

## 附：当前可立即执行的第一步

```bash
# 1. 启动采集器（带 cookie），采集 93 个后台接口
cd E:/逆向/1/src/collector && npm run collect:apis

# 2. 图片本地化
npm run collect:images -- --concurrency 8

# 3. i18n 词条抽取
npm run collect:i18n

# 4. 填充数据库
npm run fill:seed

# 5. H5 i18n 接入后启动
cd E:/逆向/1/src/h5 && npm run dev
cd E:/逆向/1/src/admin && npm run dev
```
