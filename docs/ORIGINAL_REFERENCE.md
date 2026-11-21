# V6MAX 原版基准资料与对比验收手册

> 这是 Codex / Catpaw 对照原版时的唯一基准入口之一。
> 本文件只记录原版的公开逆向证据、页面清单、接口、视觉数据模型和业务规则。
> 不包含 cookie、密码、API key、支付密钥或任何私人凭据。

---

## 0. 原版访问地址

```text
前台 H5： http://v6maxinth5.68api.cn/#/
后台：   https://v6maxint.68api.cn/admin/index/index
```

原版逆向资料目录：

```text
E:\逆向\github\v6max-probe\
```

复刻项目目录：

```text
E:\逆向\1\
```

**重要：** `cj.txt`、`cj2.txt`、`cj3.txt` 含会话凭据，不得读取、输出、提交或复制到其他系统。后台会话目前可能已过期，后台真实像素对照必须以重新取得的有效会话为前提。

---

## 1. 原版技术栈基准

### 1.1 H5 前台

| 层 | 原版事实 |
|---|---|
| 编译框架 | uni-app 编译到 H5 |
| 视图框架 | Vue 3 |
| 构建 | Vite 风格 hash chunk |
| UI | uView Plus，30+ `uv-*` 组件 |
| 滚动 | mescroll |
| 视图层脚本 | renderjs |
| 国际化 | vue-i18n 9 |
| 状态 | Vuex 风格 getters，如 `y.getters.userInfo`、`y.getters.sysBaseConfig` |
| 路由 | Hash 路由：`#/pages/...` |
| 尺寸 | uni-app rpx，750 设计稿 |
| 字体 | `Microsoft YaHei` 为主要字体 |

已确认的 uView Plus 组件包括：

```text
uv-navbar       uv-text          uv-icon          uv-safe-bottom
uv-popup        uv-avatar        uv-tabs          uv-line
uv-input        uv-gap           uv-loading-icon  uv-transition
uv-notice-bar   uv-swiper        uv-checkbox-group uv-count-down
uv-subsection   uv-image         uv-parse         uv-radio-group
uv-form         uv-switch        uv-picker        uv-number-box
uv-modal        uv-empty         uv-button        uv-cell-group
uv-divider      uv-status-bar
```

原版不是简单的 Vant 默认皮肤。复刻如果使用 Vant，必须由自研令牌和组件样式覆盖到原版视觉，而不能把 Vant 默认样式当作原版。

### 1.2 原版后台

| 层 | 原版事实 |
|---|---|
| 模板/后端风格 | PHP + 服务端后台路由风格 |
| UI | layui |
| 图标 | layui-icon + Font Awesome 6 |
| 图表/页面增强 | particles.js 等 |
| 表格协议 | layui 风格：`code / msg / count / data` |
| URL 风格 | `/admin/<controller>/<action>` |

后台真实菜单来源：

```text
E:\逆向\github\v6max-probe\admin_menu.json
```

菜单统计：**1 个管理首页 + 92 个子页面，共 93 页，23 个一级分组。**

### 1.3 原版服务端协议风格

前台成功示例：

```json
{"code":1,"msg":"查询成功","data":{}}
```

前台失败示例：

```json
{"code":0,"msg":"错误描述","data":"","url":"javascript:history.back(-1);","wait":3}
```

后台列表协议：

```json
{"code":0,"msg":"","count":44,"data":[]}
```

接口通常包含：

```text
?lang=zh-CN
```

复刻端不能把自己的 `{code:200}` 格式误称为原版协议。若内部 API 选择不同格式，必须有明确适配层。

---

## 2. 原版 H5 页面基准

原版主包和 chunk：

```text
E:\逆向\github\v6max-probe\h5.js
E:\逆向\github\v6max-probe\chunks\
```

静态解析得到 67 个页面 chunk，关键页面路径如下：

### TabBar

```text
/pages/tabbar/home
/pages/tabbar/shop
/pages/tabbar/welfare
/pages/tabbar/warehouse/index
/pages/tabbar/my
```

底部顺序：

```text
主页 / 商城 / 福利房 / 仓库 / 我的
```

### 盲盒与玩法

```text
/pages/home/boxList/index
/pages/home/boxDetails/index
/pages/home/openBox/index
/pages/home/hotBox/index
/pages/home/weekLimit/index
/pages/home/codeBonus/index
/pages/home/dailyBenefits/index
/pages/home/yfs/index
/pages/home/yfs/changeBox
/pages/home/ddp/index
/pages/home/ddp/peizeList
/pages/home/lord/index
/pages/home/luckyBag/index
/pages/home/ring/index
/pages/home/pt/index
/pages/home/pt/details
/pages/home/pt/ranking
/pages/home/ranking/index
/pages/home/welfarePool/index
/pages/home/welfarePool/welfarePoolDetail
```

### 商城

```text
/pages/shop/advanced
/pages/shop/classGoodsList
/pages/shop/goodsDetails
/pages/shop/confirmOrder
/pages/shop/paySuccess
```

### 仓库/福利房

```text
/pages/warehouse/pickOrder
/pages/warehouse/transferLog
/pages/welfare/createRoom
/pages/welfare/details
/pages/welfare/chooseGift
```

### 账号、资产、售后

```text
/pages/login
/pages/my/login
/pages/my/userInfo/index
/pages/my/myOrder/index
/pages/my/orderDetails/index
/pages/my/address/index
/pages/my/address/form
/pages/my/balance/index
/pages/my/points/index
/pages/my/invite/index
/pages/my/invite/record
/pages/my/invite/balance
/pages/my/invite/withdraw
/pages/my/signIn/index
/pages/my/coupon/index
/pages/my/vip/index
/pages/my/vip/pointsMall
/pages/my/vip/pointsGoodsInfo
/pages/my/gift/index
/pages/my/team/index
/pages/my/setUp/index
/pages/my/certification/index
/pages/my/privacy/index
/pages/my/complaint/index
/pages/my/complaint/detail
/pages/my/complaint/submit
/pages/my/complaint/policy
/pages/my/agreement/index
/pages/my/xyb/index
/pages/payment/result
```

### 原版逐页证据

每个页面已有探查产物：

```text
E:\逆向\1\src\probe\out\h5\<页面slug>\
├── viewport.png    390×844 视口截图
├── shot.png        全页截图
├── dom.json        可见 DOM、文本、盒模型、计算样式、图片
├── net.json        网络请求和 JSON 响应体
└── tokens.json     CSS 变量扫描结果
```

已完成：**67/67 页 H5 探查成功。**

Codex 做视觉验收时必须使用这些文件与复刻页面截图对比，不得只看复刻代码。

---

## 3. 原版逐元素视觉基准

这些值来自 67 页实际浏览器 `getComputedStyle` 和 `getBoundingClientRect` 统计，不是设计猜测。

### 3.1 色彩

```css
--brand-primary: #FFA933;
--brand-secondary: #B2A8FF;
--brand-tertiary: #A478FF;
--brand-deep: #874CFF;

--bg-page: #EAEEFF;
--bg-card: rgba(245,247,255,0.8);
--bg-card-solid: #FFFFFF;

--text-primary: #303133;
--text-regular: #333333;
--text-secondary: #606266;
--text-placeholder: #999999;
--text-disabled: #C0C4CC;

--success: #07C160;
--info: #007AFF;
```

统计频次：

```text
#303133        713 次
#333333        399 次
#999999        149 次
#FFA933        141 次
#B2A8FF        120 次
#007AFF         66 次
```

### 3.2 字体

```css
font-family: "Microsoft YaHei", -apple-system, "PingFang SC", sans-serif;
```

主要字体统计：

```text
Microsoft YaHei    2596 次
Times New Roman    1651 次
uvicon-iconfont     206 次
```

### 3.3 rpx 尺寸

原版根字号逻辑：

```js
document.documentElement.style.fontSize = width / 23.4375 + 'px'
```

375px 视口下：

```text
1rpx = 0.5px
```

实测对应关系：

| rpx | 实测 px | 用途 |
|---:|---:|---|
| 20 | 10.4 | 角标 |
| 22 | 11.44 | 辅助文字 |
| 24 | 12.48 | 标签 |
| 26 | 13.52 | 默认正文，高频 |
| 28 | 14.56 | 正文 |
| 30 | 15.6 | 列表项 |
| 32 | 16.64 | 卡片标题 |
| 36 | 18.72 | 区块标题 |
| 40 | 20.8 | 大标题 |

### 3.4 圆角

原版高频圆角：

```text
3px / 4px / 5px / 6.24px / 8.32px / 10.4px / 12.48px / 15.6px / 18.72px / 20.8px
```

对应常用 rpx：

```text
6 / 8 / 12 / 16 / 20 / 24 / 30 / 36 / 40rpx
```

### 3.5 原版布局特征

- 页面底色带蓝紫调：`#EAEEFF`
- 卡片常见半透明毛玻璃：`rgba(245,247,255,.8)`
- 主要卡片圆角约 24rpx
- 底部固定五项 TabBar
- 首页存在顶部/公告/推荐/热门盲盒/玩法入口/福利区块
- 首页实测存在年龄确认弹窗
- 图片大量为 OSS URL，复刻必须使用本地化映射
- 原版无实测暗色模式；暗色属于复刻扩展，不应声称原版已有

---

## 4. 原版 i18n 基准

原版完整消息表来自 `h5.js` 中 `messages:{"zh-CN":...}`。

语言：

```text
zh-CN
zh-TW
en-US
es-419
ja-JP
```

完整提取文件：

```text
E:\逆向\1\src\probe\locales\zh-CN.json
E:\逆向\1\src\probe\locales\zh-TW.json
E:\逆向\1\src\probe\locales\en-US.json
E:\逆向\1\src\probe\locales\es-419.json
E:\逆向\1\src\probe\locales\ja-JP.json
```

每种语言：

```text
50 个命名空间
1318 个键
```

主要命名空间：

```text
common / app / nav / tabbar / compliance / login / payment / setup
privacy / order / home / ranking / welfarePool / shop / welfare
warehouse / address / balance / transferLog / pickOrder / coupon
invite / vip / certification / team / codeBonus / signIn / customer_service
boxDetails / prize_record / complaint / userInfo / box_open / orderDetails
playgame / luckybag / ring / ddp / lord / pt / weekLimit / dailyBenefits
```

重点原版合规文案：

```text
年龄确认
本服务仅限 {min_age} 周岁及以上用户使用。请确认你已达到年龄要求，并理解盲盒存在概率性。

风险提示：商品存在概率，付费请谨慎，购买前请确认已了解对应箱子的概率信息。

当前地区暂不支持购买
```

---

## 5. 原版真实 API 基准

完整端点规格：

```text
E:\逆向\1\spec\api\h5_real_endpoints.md
```

真实浏览器探查得到约 117 个 H5 端点。

### 常见端点

```text
GET  /api/common/get_config
GET  /api/common/get_general
GET  /api/common/get_front_buttons
GET  /api/common/get_advert
GET  /api/common/get_agreement
GET  /api/common/get_blind_box_by_type
GET  /api/common/get_hot_blind_box
GET  /api/common/get_blind_box_goods
GET  /api/common/get_blind_box_odds
GET  /api/common/get_goods_list
GET  /api/common/get_goods_info
POST /api/common/get_goods_list

GET  /api/box/probability_snapshot
POST /api/blind_box/open
GET  /api/blind_box/get_yfs_box_detail
GET  /api/blind_box/get_pair_match_box_goods
GET  /api/blind_box/get_fukubukuro_detail
GET  /api/blind_box/get_queue_status
POST /api/blind_box/join_queue
POST /api/blind_box/cancel_queue

GET  /api/order/get_prize_record
GET  /api/order/get_goods_order
GET  /api/order/get_goods_order_info
GET  /api/order/prize_give_log
POST /api/order/prize_exchange
POST /api/order/prize_give
POST /api/order/apply_deliver
POST /api/order/confirm_deliver
GET  /api/order/draw_audit

GET  /api/member/get_user_info
GET  /api/member/money_log
GET  /api/member/my_address
GET  /api/member/get_my_coupon
GET  /api/member/get_my_team
GET  /api/member/privacy_center
GET  /api/member/withdrawal_log

GET  /api/welfare_room/list
GET  /api/welfare_room/detail
POST /api/welfare_room/create
POST /api/welfare_room/join
GET  /api/welfare_pool/list
GET  /api/welfare_pool/detail
POST /api/welfare_pool/join

GET  /api/Rank/get_rank_info
GET  /api/common/towerRank
GET  /api/common/pata_config
GET  /api/common/pata_level_detail
```

所有接口参数和真实响应体以 `net.json` 为准。不要仅凭上述摘要自行猜字段。

---

## 6. 原版真实后台基准

菜单文件：

```text
E:\逆向\github\v6max-probe\admin_menu.json
```

统计：

```text
1 个管理首页
92 个子页面
23 个一级分组
```

完整菜单规格：

```text
E:\逆向\1\spec\backend\admin_menu.md
```

已保存的后台真实页面/响应：

```text
E:\逆向\github\v6max-probe\admin_pages\盲盒列表.html
E:\逆向\github\v6max-probe\admin_pages\admin_general_website.html
E:\逆向\github\v6max-probe\admin_pages\admin_general_overseas.html
E:\逆向\github\v6max-probe\admin_pages\admin_compliance_probability_version.html
E:\逆向\github\v6max-probe\admin_pages\admin_security_protect_settings.html
E:\逆向\github\v6max-probe\admin_pages\admin_blind_box_match_probability_index.html
```

关键后台真实数据：

| 来源 | 原版数据 |
|---|---|
| 盲盒列表 | 44 条分页/响应数据样本，含三语字段、盲盒类型、价格、概率组、动画、锁仓、购买方案 |
| website 配置 | 90 个真实字段 |
| overseas 配置 | 84 个真实字段 |
| 概率版本 | 33 条快照响应，当前本地探查数据有 15 条可用版本 |
| security 配置 | 风控参数与开关 |
| match probability | 对对碰概率参数 |

后台真实字段样例：

```text
app_name
app_name_en
app_name_es
logo
user_img
system_notice
system_notice_en
system_notice_es
wx_share_title
wx_share_title_en
wx_share_title_es
h5_url
tg_h5_url
daily_coupon_icon
daily_box_icon
daily_balance_icon
```

海外配置样例：

```text
site_mode
default_locale
supported_locales
default_currency
supported_currencies
currency_symbol
country_code
country
timezone
stripe_enabled
paypal_enabled
email_login_enabled
google_login_enabled
age_gate_enabled
loot_box_notice_enabled
show_probability
blocked_country_codes
view_only_country_codes
restricted_country_codes
min_age
age_gate_notice_text
age_gate_notice_text_en
age_gate_notice_text_es
```

### 后台像素验收限制

当前后台 PHPSESSID 可能已过期，已保存的后台页面只有少数真实样本。因此：

- 可以审查菜单、字段、架构和已保存样本。
- 不能把没有有效会话时的后台截图称为“原版后台像素级对照”。
- Codex 必须在报告里单独标记后台真实视觉验收状态。

---

## 7. 原版真实奖品与图片基准

权威源站 API 探查响应：

```text
E:\逆向\1\assets\data\source_goods.json
```

当前提取结果：

```text
500 条奖品记录
53 个盲盒
63 个 odds_id 等级条目样本
230 个相关图片 URL
```

奖品接口响应真实字段：

```json
{
  "id": 919,
  "blind_box_id": 91,
  "goods_id": 527,
  "status": 1,
  "odds_id": 457,
  "goods_image": "https://...",
  "goods_price": "70.000",
  "odds_title_text": "0碰",
  "odds_sort_text": 1,
  "odds_image_text": "",
  "odds_image_bg_text": "",
  "odds_lottery_bg_text": "",
  "blind_box_text": "高达5元",
  "goods_title_text": "HG元祖",
  "stock": null,
  "lottery_bg": ""
}
```

这说明：

```text
odds_id = 奖品到等级的直接外键
odds_title_text = 原版等级名
odds_sort_text = 原版等级排序
 goods_title_text = 原版奖品名
```

图片桶：

```text
huixinyunmh.oss-cn-beijing.aliyuncs.com  可访问
mhsc88.oss-cn-beijing.aliyuncs.com       可访问
image.99blog.cn                         可访问
aldmh.oss-cn-beijing.aliyuncs.com        部分 403
 dbchj.oss-cn-beijing.aliyuncs.com       403 私有桶
```

复刻当前本地化策略：

- 可访问图片下载为 WebP，并生成 200/400/800 派生尺寸。
- 私有桶图片使用主题色 SVG 占位。
- 不得把 403 远程 URL 直接作为最终展示资源。

---

## 8. 原版概率基准

后台快照样例：

```text
admin_compliance_probability_version.html
```

每个快照结构：

```json
{
  "blind_box": {...},
  "odds_group_id": 127,
  "rate_field": "rate",
  "total_rate": 4.62,
  "odds": [
    {
      "id": 462,
      "group_id": 127,
      "title": "A赏",
      "title_en": "A Prize",
      "title_es": "A premio",
      "rate": 0.33,
      "demo_rate": 0.33,
      "star_rate": 0.33,
      "active_rate": 0.33,
      "sort": 100,
      "image": "...",
      "image_bg": "...",
      "lottery_bg": "..."
    }
  ]
}
```

实测组：

```text
group 126: 对对碰等级
 group 127: 一番赏等级
 group 130: 福袋等级
 group 135: 高达进阶等级
 group 136: Lolita 等级
 group 147: PS5 无限等级
```

原版验证方式：

1. 从快照取得 `snapshot_data`。
2. 对原始 JSON 文本计算 SHA-256。
3. 与 `snapshot_hash` 比较。
4. 通过后才能作为可审计概率版本。

复刻不能只看最终 `blind_box_goods.rate`，必须同时检查：

```text
snapshot_data
snapshot_hash
probability_version_id
odds_group_id
odds_id
rate/demo_rate/star_rate
```

---

## 9. 原版素材与探查工具

探查脚本：

```text
E:\逆向\1\src\probe\harvest.mjs
```

探查内容：

- 截图
- 可见 DOM
- `getBoundingClientRect`
- 计算样式
- 图片 URL
- 背景图
- CSS 变量
- 所有网络请求
- JSON 响应体

浏览器：

```text
D:\dev-tools\playwright-browsers\chromium-1248\chrome-win64\chrome.exe
```

H5 探查结果：

```text
67 / 67 页面成功
```

当前探查产物不是设计稿，而是实际目标站页面证据。Codex 做视觉审查时应优先使用：

```text
viewport.png
shot.png
dom.json
net.json
tokens.json
```

---

## 10. 原版对比验收方法

### 静态视觉

相同条件：

```text
视口：390×844
设备像素比：2
字体：Microsoft YaHei
语言：zh-CN
```

对比：

1. 目标站 `viewport.png`
2. 复刻站截图
3. pixelmatch / ImageMagick compare
4. 输出 diff 图片
5. 报告差异率

阈值：

```text
静态展示页 < 1%
动态/数据列表页 < 2~3%
```

### 交互对比

逐页检查：

- 首屏加载
- 下拉刷新
- 上拉分页
- 点击卡片
- 返回导航
- Tab 切换
- 弹窗打开/关闭
- 表单校验
- 登录拦截
- 年龄确认
- 地区限制
- 按钮配置隐藏/显示
- 错误态和空态

### API 对比

以 `net.json` 为基准比较：

- 请求路径
- HTTP 方法
- 查询参数
- 请求体
- 响应 code
- 响应字段
- 分页结构
- 多语言字段
- 图片字段

---

## 11. Codex 必须输出的原版对比表

```markdown
## 原版对比验收

### H5
| 页面 | 原版证据文件 | 复刻路由 | DOM/布局 | 样式 | API | 截图差异 | 结论 |

### 概率
| 盲盒 | 原版 odds_group | 原版 odds 数 | 原版 rate_sum | 复刻 odds_item | 复刻奖品 | 校验 |

### 素材
| 资源类型 | 原版 URL 数 | 可下载数 | 复刻本地数 | 占位数 | 悬空数 |

### 后台
| 模块 | 原版页面 | 复刻注册 | 复刻路由 | CRUD | 真实视觉会话 | 结论 |
```

不能只输出“完成/未完成”。必须指出：

```text
原版事实
复刻事实
证据路径
差异
风险
建议
```

---

## 12. 原版信息目录速查

```text
原版主包：E:\逆向\github\v6max-probe\h5.js
原版 chunks：E:\逆向\github\v6max-probe\chunks\
原版后台菜单：E:\逆向\github\v6max-probe\admin_menu.json
原版后台样本：E:\逆向\github\v6max-probe\admin_pages\
原版 API 候选：E:\逆向\github\v6max-probe\api_candidates.csv
原版 H5 探查：E:\逆向\1\src\probe\out\h5\
原版 i18n：E:\逆向\1\src\probe\locales\
原版概率版本：E:\逆向\github\v6max-probe\admin_pages\admin_compliance_probability_version.html
原版站点配置：E:\逆向\github\v6max-probe\admin_pages\admin_general_website.html
原版海外配置：E:\逆向\github\v6max-probe\admin_pages\admin_general_overseas.html
原版奖品数据：E:\逆向\1\assets\data\source_goods.json
```

---

## 13. 明确限制

以下事项没有足够原版证据时，Codex 不得宣称已经复刻：

- 后台 93 页逐页像素级一致
- 开盒动画逐帧一致
- 所有 hover/active/focus 状态一致
- 支付供应商真实生产流程一致
- 原版私有 OSS 图片已恢复
- 所有未被探查的概率组已核实

---

## 14. 结论

本文件提供的是“原版证据侧”的对照基准，不是复刻项目进度。

Codex 必须把：

```text
原版证据
复刻实现
实际运行结果
视觉差异
```

放到同一张验收矩阵中比较。

不要用复刻项目自己的 `PROGRESS.md` 代替原版证据，也不要把“已采集”误写成“已复刻”。

---

**Original Reference v1.0**
