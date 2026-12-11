# DESIGN-SPEC — 盲盒商城 UI 设计规范（T3 设计稿）

> **2026-12-10 最终状态说明（先读这一段）**：本文件是设计当时写的规范，保留作过程留档，不再代表最终实现。
> 最终方向是「不换品牌色、不加装饰，只解决具体问题」：后台的紫色主色、侧栏换肤、登录页插画、图表自定义配色等条目被用户否决（「移除紫色系列，去除 AI 味」）；H5 的插画横幅、弹窗与空态插画、毛玻璃、渐变头、圆角与字号的统一微调也已撤回。
> 已落地的部分：盒封面按 id 静态映射（无 emoji、无文字）、emoji 图标换线性图标、44 / 48px 触达面积、贴合布局的骨架屏、焦点环、按压反馈、语言包按需加载等。
> 最终实现以真实截图为准：`mockups/*-design-board.html`（改动前 / 改动后对照），清单见 `README.md`。

> 编制：T3 UI 设计师 ｜ 2026-12-10 ｜ 依据：TASK-CONTEXT §2.4 审计、`spec/design/tokens.md`、H5/Admin 源码只读审读、基线截图（`before/*.png`，已实际查看）。
> 硬约束对齐：`--van-primary-color: var(--van-blue)` 保持；五个弹层 CTA 类名（`.ob-btn/.ob-charge/.rg-cta/.er-cta/.wg-cta`）与 `var(--brand-primary)`/`var(--c-on-light)` 保持；`MxBoxCard.vue` 的 `name="link-o"` 保持；`CrudEngine.vue` 六锚点（搜索/新增/导出/暂无数据/上传图片/操作）保持；`main.js` `zh-cn` 保持；零新增依赖；不改任何功能语义、入口与文案。
> WCAG 口径：正文对比度 ≥4.5:1（AA）；大字号（≥24px 粗体 / ≥18.66px 粗体按 3:1 口径）单独注明；非文字 UI（边框/焦点环/图形）≥3:1。禁用态、纯装饰豁免。

---

## 0. 设计原则与问题诊断（对照 TASK-CONTEXT §2.4 逐条）

| # | 审计问题（现状） | 设计解法 | 落点 |
|---|---|---|---|
| H1 | 轮播是纯橙底一行深棕字，无 CTA、大片留白 | 三张横幅重绘：品牌渐变底 + 标题/插画/CTA 胶囊三层结构；文案全部沿用现有字符串（横幅原句、`SPEI 24/7`、`Ver probabilidades`），不新增语义 | `assets/banner/banner-{1,2,3}.svg` |
| H2 | 语言胶囊图标被裁切、显示异常 | 重做 compact 胶囊：`min-height:44px`、`padding:6px 12px`、图标 16px + 文字 12px、`gap:6px`、`overflow:visible`、白色 92% 毛玻璃底 + 描边；不再用 `van-cell` 承载（cell 内边距是裁切根因） | `LanguagePicker.vue` compact 分支、`Home.vue .home-lang-entry` |
| H3 | "Popular/Todo" 层级弱、"Todo" 语义不明 | 区块标题 18px/700 + 右侧 "Todo" 改为 32px 高胶囊描边按钮（44px 触达内边距），文案不变 | `Home.vue .section-title` |
| H4 | 盒封面是 emoji 兜底 + 名称显示两遍 | 封面走 `/assets/mx/box/{id}.svg` 静态映射（`cover: null` 不改接口，C13）；新封面为矢量礼盒插画（无 emoji、无文字），名称只在信息区出现一次；`ImgFallback` 仍作破图二级兜底（此时才显示图标+名称） | `MxBoxCard.vue`、`assets/box/8001–8012.svg` |
| H5 | "SPEI 24/7" 贴纸粗糙 | 保留语义与位置：高 20px、`#0f7a33` 实底（白字 5.45:1）、半透明描边 + 勾形圆点，圆角 full | `MxBoxCard.vue .sticker` |
| H6 | "Ver probabilidades" 图标乱码 | `van-icon name="link-o"` 是闸门锚点（`emoji-icon-replace`），保持写法；乱码是字体渲染问题，显式设 `font-size:12px; line-height:1` 并给链接行固定 44px 触达（现状已有），颜色统一 `--info` | `MxBoxCard.vue .odds-link` |
| H7 | 详情头图是灰色 "Goods" 占位、奖品行灰 "—" 占位 | 头图同 C13 静态映射；奖品缩略图兜底链：`goods_image` → `manifest.json` 映射（若 T4 判定数据可得，P2）→ `cat/{kind}.svg` → `placeholder.svg`；本设计稿先落 `cat/*` + `placeholder` 素材与样式位 | `BoxDetail.vue`、`assets/cat/*`、`assets/placeholder.svg` |
| H8 | 商店卡片无价格层级、占位剪影单调 | 卡片：图 1:1 圆角 12 → 名称 13px 一行 → "Precio de referencia" 11px `--text-secondary` + 金额 14px/800 `--brand-primary-text`（与现有字段一致，不加新字段） | `Shop.vue` |
| H9 | "我的" 游客头部朴素 | 头部改品牌橙渐变（`#FFB84D→#F07E1B`）+ 白字，头像改为白色 92% 圆底 + 首字母；列表单元圆角成组、图标着色 `--text-secondary`；文案与入口一项不动 | `My.vue` |
| H10 | 登录页次级按钮对比弱、弹窗遮挡 | 发码按钮沿用 small primary（vant-theme 已保证橙底深字 6.64:1、高度 44px）；弹窗为独立设计点 P6；登录主按钮 48px 高、圆角 14、`--brand-primary`+`--c-on-light` | `Login.vue` |
| H11 | 福利页空态灰插画与暗色不搭、按钮暗黄 | 空态换品牌化 `empty-state.svg`（`van-empty` 的 `image` 属性，仅换图不改结构）；"Crear sala" 保持 primary 橙底深字（6.64:1），改 44px 高、圆角 12、加按压反馈 | `Welfare.vue`、`assets/empty-state.svg` |
| H12 | 游客弹窗每次导航弹出（触发逻辑属功能不动），视觉简陋 | 只做皮肤：圆角 20、插画图标（`popup-gift.svg`/`popup-lock.svg`）替代 🎁/🔒 emoji、CTA 48px、次级操作 "No, gracias" 纯文字 44px 触达；五处 CTA 类名与颜色变量保持闸门锚点不变 | `WelcomeGift/ExitRetain/RegisterGate/OnboardingHost.vue`、`assets/popup-*.svg` |
| H13 | 桌面滚动条外露、无按压反馈、骨架简单、TabBar 激活弱 | 全局隐藏滚动条（`scrollbar-width:none`）；按压统一 `scale(0.97)` + 120ms；骨架按卡片 1:1 图 + 两行文本贴合布局；TabBar 毛玻璃 + 激活胶囊指示条 | `tokens.css`、`ux-optimizations.css`、`TabBar.vue`、`Home.vue` 骨架 |
| B1 | 后台登录品牌区空旷 | 品牌区加矢量礼盒群插画（`admin-login-art.svg`，置于渐变之上）；表单侧加卡片化细节（输入 44px、圆角 8）；文案不动 | `admin Login.vue`、`assets/admin-login-art.svg` |
| B2 | 主框架主题不一致（EP 默认蓝 vs 品牌橙/紫） | EP 主色体系整体替换为品牌橙深色阶（两候选，见 §2.2），侧边栏改深海军蓝 `#1F2430` 与 H5 暗色呼应，选中态品牌琥珀 | `admin styles/theme.css`（新）、`MainLayout.vue` |
| B3 | 运营中心信息密度与层级可优化 | 任务卡：图标块 44px 圆角 12（按状态着色）、状态徽标右上、标题 19/700、描述 14/1.5、缺口提示行（等宽色点 + 文案）、按钮右下；警示条与概览区改语义软底色 | `MxLaunchCenter.vue` |
| B4 | 90+ 页面靠 CrudEngine，视觉杠杆最大 | 列表页：搜索卡片化、工具栏分组、表格表头浅底 600 字重、行 hover、状态标签软底色（AA）、操作列 link 按钮 32px 触达、分页右对齐；表单弹窗：标签 120px 右对齐、必填星号、底部按钮主次分明；空态加插画 | `CrudEngine.vue`（六锚点原样保留） |
| B5 | Dashboard 图表默认配色 | 调色板与主题一致且全部 ≥3:1 图形对比（正文级 ≥4.5），见 §6 | `Dashboard.vue` |

**总基调**：保留品牌识别（橙 `#FFA933`、紫渐变 `#A478FF→#874CFF`、暗色深海军蓝），以"统一令牌 + 清晰层级 + 精致细节 + 一致反馈"表达高级感与可信感；零功能增删。

---

## 1. H5 设计令牌（tokens.css）

### 1.1 现有令牌去留（全部保留，不改值）

`h5-contrast-tokens` 闸门已钉死明暗两主题 AA；本设计稿**不改任何现有令牌的值**，只新增。

| 令牌 | 处置 | 说明 |
|---|---|---|
| `--brand-primary/-600/-700/-light` | 保留 | 亮橙仅作装饰/底色，不作白底文字 |
| `--brand-primary-text` | 保留 | 橙色文字专用（浅 `#b23b0a` / 暗 `#FFA933`） |
| `--c-on-light` | 保留 | 亮底（橙底）上的深棕字，五弹层 CTA 锚点 |
| `--text-*`、`--bg-*`、`--border-*`、`--success/danger/warning/info`、`--c-solid-*` | 保留 | 全部已 AA |
| `--fs-*`、`--radius-*`、`--space-*`、`--shadow-*`、`--z-*`、布局三件 | 保留 | — |
| `--van-*`（vant-theme.css） | **零改动** | `--van-primary-color: var(--van-blue)` 等锚点全部原样 |

### 1.2 新增令牌（追加到 `:root` 与 `[data-theme='dark']`）

| 新令牌 | 浅色 | 暗色 | 用途 |
|---|---|---|---|
| `--press-scale` | `0.97` | 同 | 统一按压反馈缩放 |
| `--dur-fast / --dur-base / --dur-slow` | `120ms / 200ms / 320ms` | 同 | 动效时长 |
| `--ease-out` | `cubic-bezier(0.22,1,0.36,1)` | 同 | 标准缓动 |
| `--ease-spring` | `cubic-bezier(0.34,1.56,0.64,1)` | 同 | 弹层入场 |
| `--glass-bg` | `rgba(255,255,255,0.86)` | `rgba(30,32,52,0.86)` | TabBar/导航毛玻璃 |
| `--glass-border` | `rgba(255,255,255,0.55)` | `rgba(255,255,255,0.10)` | 玻璃描边（非文字，≥3:1 相邻校验见 §3） |
| `--focus-ring` | `var(--brand-primary-text)` | `var(--brand-primary)` | `:focus-visible` 环（现有 `ux-optimizations.css` 的 outline 色改为引用本令牌） |
| `--head-gradient` | `linear-gradient(160deg,#FFB84D,#F07E1B)` | 同 | "我的"头部/品牌块渐变（装饰底，文字用 `--c-on-light`） |

### 1.3 全局小改（不改令牌值）

- 滚动条隐藏：`html{scrollbar-width:none} html::-webkit-scrollbar{width:0;height:0}`（解 H13；触屏不受影响）。
- 焦点环：`:focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px}`（现值 `--brand-primary` 在浅色页面底上 2.4:1 <3:1，换 `--focus-ring` 后浅色 5.16:1）。
- 全局按压工具类 `.pressable{transition:transform var(--dur-fast) var(--ease-out)} .pressable:active{transform:scale(var(--press-scale))}`。

---

## 2. 对比度表（WCAG，含算式）

**算式（全部条目同法）**：相对亮度 `L = 0.2126·R' + 0.7152·G' + 0.0722·B'`，其中通道 `c∈[0,1]`：`c≤0.03928 → c/12.92`，否则 `((c+0.055)/1.055)^2.4`；对比度 `CR = (L亮+0.05)/(L暗+0.05)`。
**关键亮度表**（下表直接引用）：`#FFFFFF=1.0000`、`#EAEEFF(页面)=0.8586`、`#F3F5FF(浅卡片×页面合成)=0.9158`、`#FFC46B=0.6180`、`#FFD9A8=0.7371`、`#FFA933=0.4988`、`#4ade80=0.5526`、`#fbbf24=0.5789`、`#f87171=0.3296`、`#60a5fa=0.3629`、`#A8ABB5=0.4078`、`#E8E9ED=0.8155`、`#b23b0a=0.1261`、`#0b5ed7=0.1298`、`#0f7a33=0.1425`、`#c81e1e=0.1330`、`#646566=0.1299`、`#606266=0.1218`、`#303133=0.0306`、`#4a2c00=0.0326`、`#B45309=0.1592`、`#7C3AED=0.1343`、`#1A1B2E(暗页面)=0.0120`、`#1E2034(暗卡片)=0.0156`、`#23253A(暗muted)=0.0198`。
示例算式（其余行同法，仅列比值）：`#b23b0a/白 = (1.0+0.05)/(0.1261+0.05) = 1.05/0.1761 = 5.96`。

### 2.1 H5 浅色主题

| 前景 | 背景 | 算式 | CR | 判定 | 用途 |
|---|---|---|---|---|---|
| `#303133` 主文字 | `#FFFFFF` 卡片 | 1.05/(0.0306+0.05)=1.05/0.0806 | 13.0 | AA | 卡片标题/名称 |
| `#303133` | `#EAEEFF` 页面 | 0.9086/0.0806 | 11.3 | AA | 页面正文 |
| `#606266` 次文字 | `#FFFFFF` | 1.05/0.1718 | 6.11 | AA | 说明/表单标签 |
| `#646566` 占位 | `#FFFFFF` | 1.05/0.1799 | 5.84 | AA | placeholder |
| `#b23b0a` 价格/强调 | `#FFFFFF` | 1.05/0.1761 | 5.96 | AA | 价格、选中 TabBar |
| `#b23b0a` | `#EAEEFF` | 0.9086/0.1761 | 5.16 | AA | 价格压页面底 |
| `#0b5ed7` 链接/info | `#FFFFFF` | 1.05/0.1798 | 5.84 | AA | Ver probabilidades、法务链接 |
| `#0f7a33` success 文字 | `#FFFFFF` | 1.05/0.1925 | 5.45 | AA | 榜单金额、成功提示 |
| `#c81e1e` danger 文字 | `#FFFFFF` | 1.05/0.1830 | 5.74 | AA | 公告图标、错误 |
| `#FFFFFF` 贴纸字 | `#0f7a33` 贴纸底 | 1.05/0.1925 | 5.45 | AA | SPEI 24/7 |
| `#4a2c00` CTA 字 | `#FFA933` CTA 底 | 0.5488/0.0826 | 6.64 | AA | 主按钮（两主题同值） |
| `#4a2c00` | `#FFC46B` 渐变头部亮端 | 0.6680/0.0826 | 8.09 | AA | "我的"头部文字（最坏点） |
| `#4A2C00` 横幅标题 | `#FFC46B`（渐变最亮端） | 0.6680/0.0826 | 8.09 | AA（大字） | banner-1 标题 |
| `#FFD9A8` 横幅胶囊字 | `#4A2C00` 胶囊底 | 0.7871/0.0826 | 9.53 | AA | banner-1 CTA |
| `var(--focus-ring)=#b23b0a` 焦点环 | `#EAEEFF` | 0.9086/0.1761 | 5.16 | ≥3:1 非文字 | 键盘焦点 |
| `#FFA933` 装饰/进度 | `#FFFFFF` | 1.05/0.5488 | 1.91 | 豁免：纯装饰，无承载文字 | 品牌识别元素 |

### 2.2 H5 暗色主题

| 前景 | 背景 | 算式 | CR | 判定 | 用途 |
|---|---|---|---|---|---|
| `#E8E9ED` 主文字 | `#1E2034` 卡片 | 0.8655/0.0656 | 13.2 | AA | 卡片文字 |
| `#E8E9ED` | `#1A1B2E` 页面 | 0.8655/0.0620 | 14.0 | AA | 页面正文 |
| `#A8ABB5` 次文字 | `#1E2034` | 0.4578/0.0656 | 6.98 | AA | 说明 |
| `#A8ABB5` | `#23253A` muted | 0.4578/0.0698 | 6.55 | AA | 次级块内说明 |
| `#FFA933` 价格/强调 | `#1E2034` | 0.5488/0.0656 | 8.37 | AA | 价格、TabBar 激活 |
| `#FFA933` | `#1A1B2E` | 0.5488/0.0620 | 8.85 | AA（亦作焦点环 ≥3:1） | 强调、焦点环 |
| `#60a5fa` info | `#1E2034` | 0.4129/0.0656 | 6.30 | AA | 链接 |
| `#4ade80` success | `#1E2034` | 0.6026/0.0656 | 9.19 | AA | 成功 |
| `#f87171` danger | `#1E2034` | 0.3796/0.0656 | 5.79 | AA | 错误 |
| `#fbbf24` warning | `#1E2034` | 0.6289/0.0656 | 9.59 | AA | 警告文字 |
| `#4a2c00` CTA 字 | `#FFA933` CTA 底 | 0.5488/0.0826 | 6.64 | AA | 主按钮（同值不随主题） |
| `#FFFFFF` 贴纸字 | `#0f7a33` | 1.05/0.1925 | 5.45 | AA | SPEI 贴纸（同值） |
| `#FFFFFF` 横幅标题 | `#874CFF`（紫渐变最亮端） | L(#874CFF)=0.1754 → 1.05/0.2254 | 4.66 | AA（大字） | banner-2/暗色下同 |
| `#FFFFFF` 横幅标题 | `#1F2A44`（navy 横幅亮端） | L(#1F2A44)≈0.0205 → 1.05/0.0705 | 14.9 | AA | banner-3 |

### 2.3 后台（浅色单主题；后台现状无暗色，不新增暗色——范围控制）

EP 变量下的关键组合（亮度沿用 §2 表；EP light-9 底亮度：`#F2EBFD=0.8539`、`#E7F2EB=0.8649`、`#FAE9E9=0.8450`、`#F7EBE7=0.8496`、`#E7EFFB=0.8569`、`#F5F7FA=0.9284`、`#F6F7F9(页面)=0.9296`）：

| 前景 | 背景 | 算式 | CR | 判定 | 用途 |
|---|---|---|---|---|---|
| 白字 | `#7C3AED` 主色底（**最终方案**） | 1.05/(0.1343+0.05)=1.05/0.1843 | 5.70 | AA | 主按钮/选中态 |
| 白字 | `#A375F2`(primary-light-3) | 1.05/0.3192 | 3.29 | ✗ | EP 默认拿它当“实底主按钮悬停底 / 链接按钮悬停字色”→ 主题覆盖为 dark-2；软底只用 light-9 |
| `#7C3AED` 主色字 | `#D8C4FA`(light-7) / `#E5D8FB`(light-8) | 0.6598/0.1843；0.7773/0.1843 | 3.58 / 4.22 | ✗ | light-7/8 只作描边或分隔，不承载主色文字 |
| `#7C3AED` 主色字 | 白底 | 1.05/0.1843 | 5.70 | AA | 链接/文字按钮 |
| `#7C3AED` | `#F2EBFD`(primary-light-9) | 0.9039/0.1843 | 4.91 | AA | 选中标签 / 软底按钮文字 |
| 白字 | `#B45309` 主色底（候选 B·未采用） | 1.05/0.2092 | 5.02 | AA | 主按钮/选中态 |
| `#B45309` 主色字（候选 B·未采用） | 白底 | 1.05/0.2092 | 5.02 | AA | 链接/文字按钮 |
| 白字 | `#C2410C`（方案C·否决） | 1.05/0.2028 | 5.18 | AA | （对比达标但色相偏离，见 §8） |
| 白字 | `#0f7a33` success 实底 | 1.05/0.1925 | 5.45 | AA | 成功按钮 |
| `#0f7a33` success 文字 | `#E7F2EB`(light-9) | 0.9149/0.1925 | 4.75 | AA | 状态标签 |
| `#b23b0a` warning 文字 | `#F7EBE7`(light-9) | 0.8996/0.1761 | 5.11 | AA | 警告标签/Alert 文字 |
| `#c81e1e` danger 文字 | `#FAE9E9`(light-9) | 0.8950/0.1830 | 4.89 | AA | 危险标签 |
| `#0b5ed7` info 文字 | `#E7EFFB`(light-9) | 0.9069/0.1798 | 5.04 | AA | 信息标签 |
| `#303133` 表格正文 | `#FFFFFF` 行 | 1.05/0.0806 | 13.0 | AA | 表格 |
| `#606266` 表头字 | `#F5F7FA` 表头底 | 0.9784/0.1718 | 5.70 | AA | 表头 |
| `#C9D2E0` 菜单字 | `#1F2430` 侧栏底 | L(#C9D2E0)=0.6390 → 0.6890/0.0677 | 10.2 | AA | 菜单项 |
| `#8A94A6` 分组标题 | `#1F2430` | L=0.2932 → 0.3432/0.0677 | 5.07 | AA | 侧栏分组标题（现值 `#7b8493` 仅 3.77，不达标，替换） |
| `#FFC46B` 激活菜单字 | `#1F2430` | 0.6680/0.0677 | 9.87 | AA | 选中菜单（左侧条 `#FFA933` 为装饰 ≥3:1：8.85） |
| 白字 Logo | `#1F2430` | 1.05/0.0677 | 15.5 | AA | 侧栏标题 |
| `#7C3AED` 链接 | `#F6F7F9` 页面底 | 0.9796/0.1843 | 5.32 | AA | 页面底上的链接 |
| 白字 | `#632EBE`（最终方案 dark-2，hover/active 底） | L=0.0832 → 1.05/0.1332 | 7.88 | AA | 主按钮悬停/按下、链接按钮悬停字色（覆盖 EP 默认 light-3 悬停：白字仅 3.29 不达标 → 改用 dark-2） |
| 白字 | `#904207`（候选 B dark-2·未采用） | L=0.0984 → 1.05/0.1484 | 7.08 | AA | 同上（方案B） |
| `#8a5a19` eyebrow/缺口字 | 白/卡片 | 1.05/0.1779 | 5.90 | AA | 运营中心强调字（现值达标，保留） |
| `#687386` 描述字 | 白 | 1.05/0.2192 | 4.79 | AA | 任务卡描述（现值达标，保留） |
| `#606266` 概览标签字 | `#F7F8FA` 概览块 | 0.9797/0.1718 | 5.70 | AA | 快速概览（替换现值 `#7b8493` 3.77） |

> EP 组件默认把「次要文字」定为 `#909399`（白底 3.08，不达标）。主题文件一并覆盖 `--el-text-color-secondary:#606266`、`--el-text-color-placeholder:#646566`（禁用 `--el-text-color-disabled:#C0C4CC` 豁免）。

---

## 3. 组件规格（H5，390px 基准）

通用：所有可点元素命中区 ≥44×44；按压 `scale(0.97)` 120ms；禁用 `opacity:.5` + 事件屏蔽；焦点环 2px `--focus-ring` offset 2px；加载态用现有 `.skeleton` shimmer（1.4s linear infinite）。

### 3.1 盒子卡片 `MxBoxCard`（网格 2 列，gap 12，页边 16 → 卡宽 173px）

- 结构：封面（1:1，173×173）→ 信息区（padding 10 12 12）。
- 封面：`/assets/mx/box/{id}.svg` 按 id 静态映射（`cover:null` 时，C13：不改接口）；破图时 `ImgFallback` 二级兜底（此时才出现图标+名称，避免重复名称）。`border-radius:16px 16px 0 0`。
- 贴纸 SPEI 24/7：绝对定位 `top:8 left:8`；高 20px；`padding:3px 9px`；`bg:#0f7a33; color:#fff; font-size:10px/800; letter-spacing:.5px; radius:full;` 0.5px 内描边 `rgba(255,255,255,.35)`。
- 信息区：名称 `--fs-sm`(12.48px) /600 `--text-primary`，一行省略；价格行 `--fs-lg`(15.6px)/800 `--brand-primary-text`，币种符号 0.75em；odds 行 `font-size:11px; color:var(--info)`，`van-icon link-o` 12px（锚点），行高 44px 触达（现状保持）。
- 状态：默认阴影 `--shadow-card`；hover（桌面）`translateY(-2px)`；按压 `scale(.97)`；卡片圆角 16。
- 骨架：封面 1:1 块 + 名称行(60%) + 价格行(40%)，shimmer。

### 3.2 TabBar（`TabBar.vue` + Vant 变量）

- 高 `--tabbar-height`(50px) + `env(safe-area-inset-bottom)`；`background:var(--glass-bg); backdrop-filter:blur(16px) saturate(1.4); border-top:1px solid var(--glass-border)`。
- 图标 22px、文字 `--fs-2xs`(10.4px)；未选中 `--text-secondary`；激活 `--van-tabbar-item-active-color`（浅 `#b23b0a` 5.96 / 暗 `#FFA933` 8.37，现有变量已保证）+ 图标上移 1px + 图标下 16×3 圆角胶囊条（`--brand-primary`，装饰）。
- 触达：每项整格 ≥44px 高（Vant 默认满足）。

### 3.3 顶部导航 `AppNavbar` / `van-nav-bar`

- 高 `--nav-height`(44px) + 安全区；`background:var(--glass-bg)` + blur；底部 1px `--divider`（替代重阴影）。
- 标题 `--fs-xl`(16.64px)/700 居中；返回键命中 44×44，`van-icon arrow-left` 20px；右侧插槽（分享）44×44（现状已是）。

### 3.4 语言胶囊 `LanguagePicker` compact（解 H2）

- `min-height:44px; padding:6px 12px; radius:full; bg:rgba(255,255,255,.92)（暗 rgba(30,32,52,.92)）; border:1px solid var(--glass-border); backdrop-filter:blur(8px); box-shadow:0 2px 8px rgba(0,0,0,.15);`
- 内部：`van-icon exchange` 16px（`--text-primary`）+ 文字 12px/600 `--text-primary`，`gap:6px; white-space:nowrap; overflow:visible;`
- 位置：首页右上 `top:calc(env(safe-area-inset-top) + 8px); right:12px; z-index:20;`（Banner 之上留 12px 边距，不再贴边被裁）。

### 3.5 轮播横幅

- 容器 16:9（`banner_ratio` 配置锚点不动）；圆角 0（全幅）→ 设计为全幅无圆角，`object-fit:cover`。
- 三张主题：① 品牌橙·真实奖品（礼盒群 + SPEI 胶囊）② 品牌紫·概率公示（柱图+盾牌 + Ver probabilidades 胶囊）③ 深海军·SPEI 出金（手机+CLABE + SPEI 24/7 胶囊）。
- 指示点：白 40% → 激活 `--brand-primary`（现有 Vant 变量行为保持）。

### 3.6 区块标题

- 标题 `--fs-3xl`(18.72px)/700 `--text-primary`，左对齐，padding 16；右侧 "Todo"：高 32px 胶囊、`border:1px solid var(--border-color-strong)`、`color:var(--text-secondary)`、`padding:0 14px` + 负 margin 外扩至 44px 触达；文案不变。

### 3.7 盒详情 `BoxDetail`

- 头图：宽 390-30、`aspect-ratio:16/10`（≈225px 高）、圆角 16、`object-fit:cover`；`cover_image` 空时按 id 映射 `/assets/mx/box/{id}.svg`（C13）。
- 标题 20px/700 `--text-primary`；价格 24px/800 `--brand-primary-text`（替换现 `--danger`：价格是品牌强调不是错误语义；`--danger` 保留给错误/下架标签）。
- 状态行：`En venta`=success 软标签（`--success-light` 底 + `--success` 字，AA 见 §2）、`Fuera de venta`=danger 软标签；库存 `--fs-sm --text-secondary`。
- 「Pozo de Premios」区标题 16/700；奖品行：64px 缩略图（圆角 8，兜底链见 H7）、名称 14px 一行、等级标签（SSR=danger 软、SR=warning 软、R=primary 软、N=中性——沿用 `levelColor` 映射，仅软底样式）、概率 `--fs-sm` `--text-secondary` 右对齐等宽数字 `font-variant-numeric:tabular-nums`。
- 「Ver Probabilidad」快照按钮：plain、44px 高。
- 购买栏（fixed，`max-width:500` 居中）：余额行（`Saldo para abrir: X` + 右侧 `Ver probabilidades` info 链接 44px 触达）；数量片 ×1/×3/×5/×10：44px 高、圆角 10、描边 `--border-color-strong`，激活描边 `--brand-primary-text` + 底 `--brand-primary-light` + 字 `--brand-primary-text`（现状令牌，保持）；Total 行 14px（金额 16px/800）；ABRIR 主按钮 block 圆角 999、高 48、`--brand-primary`+`--c-on-light` 16px/800（Vant primary 锚点保持）；余额不足时的「Ir a recargar」plain 按钮 44px。
- 安全区：`padding-bottom:calc(10px + env(safe-area-inset-bottom))`（现状保持）。

### 3.8 商店 `Shop`

- 搜索：`van-search` 圆角 12、底 `--bg-card-solid`（暗色适配已有）。
- 卡片（2 列 gap 10）：图 1:1 圆角 12（`placeholder.svg` 兜底）；名称 `--fs-sm`/600 一行；`Precio de referencia` 11px `--text-secondary` + 金额 14px/800 `--brand-primary-text`（无 `msrp_mx` 时整行不渲染——现有逻辑保持）。
- 空态：`van-empty` + 品牌空态插画（见 §7）。

### 3.9 我的（游客/登录）`My`

- 头部：`--head-gradient`，高 96px + 安全区顶；头像 60px 圆、底 `rgba(255,255,255,.92)`、字母 `U` 16px/800 `#B45309`；昵称 18/700 `#4a2c00`（8.09:1 对渐变最亮端）；游客态整块可点跳登录（现状保持）。
- 列表：`van-cell-group inset` 圆角 16；行高 48px；图标 18px `--text-secondary`；标题 `--fs-base`(14.56px)；`Idioma` 行值 "Español (México)"（现状保持）。

### 3.10 登录 `Login`

- Tabs：居中 shrink；激活下条 `--brand-primary`（`--van-tabs-bottom-bar-color` 锚点）。
- 表单：inset 组圆角 16；label 14px `--text-secondary`；输入 ≥44px（`vant-theme` 锚点）；验证码按钮 small primary（44px 高锚点），倒计时禁用 `opacity:.5`。
- 协议勾选行 44px；法务链接 `--info`（5.84/6.30 AA）。
- 主按钮：block round 高 48 `--brand-primary`+`--c-on-light` 16/800；未勾选年龄禁用态 opacity .5（现状逻辑保持）。

### 3.11 福利 `Welfare`

- "Crear sala"：primary、高 44、圆角 12、按钮级阴影 `--shadow-brand`（按压回缩）。
- 房卡：圆角 14、描边 `--border-color`、内 padding 16、状态行用语义软标签（En espera=warning 软 / Terminada=中性）。
- 空态：`van-empty :image="emptyArt"`（`/assets/ui/empty-state.svg`，T4 拷贝该文件入 `public/assets/ui/` 或复用 mx 目录，命名见 §7）。

### 3.12 游客弹层（触发逻辑不动）

- 遮罩 `rgba(0,0,0,.6)`；卡片：`max-width:320`、圆角 20、padding 28 24、阴影 `--shadow-float`。
- 图标：`popup-gift.svg`（Welcome/ExitRetain）/ `popup-lock.svg`（RegisterGate），96×96 居中（替代 emoji，触发与文案不变）。
- CTA（锚点类名与颜色变量不变）：高 48、圆角 14、`background:var(--brand-primary); color:var(--c-on-light); font-size:16px/800`。
- 次级：`.er-close` "No, gracias" 13px `--text-secondary`、44px 命中（负 margin 外扩）；关闭钮 44×44。
- OnboardingHost splash：✨ 换 `popup-gift.svg`，卡片与 CTA 规则同上（`.ob-btn` 锚点保持）。

### 3.13 通用状态

- 骨架：首页盒卡骨架（§3.1）、列表骨架（行 64px）、详情骨架（头图 16:10 + 行）；沿用 `.skeleton`。
- 空态：品牌插画 `empty-state.svg` + `--text-secondary` 描述（文案键不变）。
- 错误/重试：文案键不变，按钮 plain 44px。
- 下拉刷新/加载：Vant 默认 + 主色（已有暗色适配）。

---

## 4. 页面级布局（H5，390×844 标注）

| 屏 | 纵向结构（px） | 备注 |
|---|---|---|
| 首页首屏 | 安全区顶 + 语言胶囊(44，浮于 banner 右上 12/8) → 轮播 219（390×16:9）→ 公告条 36（登录后出现）→ 区块标题 56 → 盒卡网格（173×173 图 + 72 信息） | 上：轮播全幅出血；网格两列 gap12 |
| 首页下半 | Caja gratis diaria 卡 76 → 活动入口卡 92（paid 行 + 3 入口）→ Top ganadores 卡（登录后）→ TabBar 50+安全区 | 文案键不变 |
| 详情上半 | 导航 44 → 头图 225（边距 15）→ 标题 28 → 价格 30 → 状态行 28 → Pozo 标题 40 → 奖品行 80×n | — |
| 详情下半 | 奖品行续 → 快照按钮 44 →（fixed 购买栏 176+安全区：余额 24 + 数量片 44 + Total 24 + ABRIR 48） | 购买栏内容与现有一致 |
| 商店 | 导航 44 → 搜索 52 → 网格（173 图 + 52 信息） | — |
| 我的 | 导航 44 → 渐变头部 96 → 组1（8 行×48）→ 组2（退出登录，登录态） | 游客态无组2 |
| 登录 | 导航 44 → Tabs 44 → 表单组（手机 48 + 验证码 48 + 勾选 44 + 法务 54）→ 主按钮 48 | 密码 Tab 同构 |
| 福利 | 导航 44 → Crear sala 44 → 房卡列表 / 空态插画 240 | — |
| 弹窗 | 遮罩全屏 + 卡 320×~240 居中 | 每次导航触发逻辑不动 |

---

## 5. 动效规范

| 名称 | 时长 | 缓动 | 适用 | 降级 |
|---|---|---|---|---|
| 按压 | 120ms | `--ease-out` | 全部可点卡片/按钮（scale 0.97） | `prefers-reduced-motion` 下取消位移只保留 opacity |
| 弹层入场 | 240ms | `--ease-spring`（pop 0.9→1 + fade） | 5 类弹窗 | 同上 |
| 页面过渡 | 200ms | ease | 路由切换（现有 `.page-enter-*` 保持） | 同上 |
| 列表进入 | 300ms | ease | 首页卡片 fadeInUp（现有） | `animations.css` 现有降级链保持 |
| Shimmer | 1.4s linear infinite | — | 骨架 | `[data-motion=reduced]` 已置静态 |
| 榜单/雨点 pulse | 1.2s | — | ActivityBanner hot 态（现有） | 同上 |

> 全局已有 `prefers-reduced-motion` 与 `[data-motion='reduced']` 降级（`ux-optimizations.css`、`animations.css`），新增动效一律走现有工具类，不新增全局动画。

---

## 6. 无障碍与 RTL

- 焦点环统一 `--focus-ring`（浅 5.16 / 暗 8.85，均 ≥3:1）；不删除现有 `:focus-visible` 规则，只换色令牌。
- 目标尺寸：所有新样式保持 ≥44×44（G-72 锚点不动）。
- 图标语义：装饰性 SVG `aria-hidden="true"`；功能图标保留 Vant 图标字体（`link-o` 等锚点不改）。
- 文案：零新增键；H5 文案全部走 i18n（现键原样），后台全部简体中文（`admin-zh-scan` 锚点）。
- RTL（`ar-AE`）：新组件一律用逻辑属性（`inset-inline-*`、`margin-inline-start`）或依赖现有 `rtl.css` 镜像；TabBar/网格天然翻转；语言胶囊图标+文字顺序随 `dir` 翻转；封面/横幅 SVG 为对称构图，无方向性文本依赖（横幅文字为西语品牌装饰，RTL 下仍显示西语——与现状一致，不算新增文案）。
- 数字：概率/金额 `font-variant-numeric:tabular-nums` 防抖动。

---

## 7. 素材美术规范（`docs/ui-design/assets/`，文件名与现有一一对应）

| 目标文件（仓库路径） | 设计稿源（本目录） | 规格 | 要点 |
|---|---|---|---|
| `src/h5/public/assets/mx/banner/banner-{1,2,3}.svg` | `assets/banner/banner-{1,2,3}.svg` | 1280×720（16:9，`banner-ratio` 锚点） | 三层结构：渐变底/标题+CTA 胶囊/插画群；文案仅用现有字符串；单文件 <3KB |
| `src/h5/public/assets/mx/box/8001–8012.svg` | `assets/box/8001–8012.svg` | 800×800 | 矢量礼盒（半透明玻璃感）+ 品类图形 + 星尘；每盒专属色相（8001 紫·游戏 / 8002 靛·数码 / 8003 天蓝·旅行 / 8004 品红· urban / 8005 玫红·家庭 / 8006 青·家居 / 8007 翠·家居+ / 8008 蓝·晚安 / 8009 绿·现金 / 8010 金·现金Premium / 8011 品牌紫·惊喜 / 8012 深紫·传说）；**无 emoji、无文字**（名称只在卡片信息区出现一次，解 H4） |
| `src/h5/public/assets/mx/cat/{box,digital,tech,big,cultural,cash}.svg` | `assets/cat/*.svg` | 512×512 | 上图下签：鲜→深渐变，文字压深端（白字对深端 9.07–14.62:1）；标签文字沿用现有五句+box |
| `src/h5/public/assets/mx/placeholder.svg` | `assets/placeholder.svg` | 512×512 | 品牌橙 12% 浅底 + 线性礼盒剪影；无文字 |
| （新增）`src/h5/public/assets/ui/empty-state.svg` | `assets/empty-state.svg` | 320×240 | 开盒 + 星尘，紫/橙品牌色，明暗底通用；供 `van-empty image` |
| （新增，内联或拷贝）弹窗插画 | `assets/popup-gift.svg` / `assets/popup-lock.svg` | 240×240 | 替代 🎁/🔒；按钮锚点不受影响 |
| （新增，内联或拷贝）后台登录插画 | `assets/admin-login-art.svg` | 760×560 | 礼盒群 + 金币 + 星尘，置于登录渐变上 |

美术规则：只 `_扁平几何 + 双色渐变 + 半透明白`；禁 emoji/位图/外链；每文件预算 ≤3KB（性能：12 盒封面合计 <36KB，比现 emoji SVG 略增但一次缓存）；命名与现素材一致以"同名替换"，新增素材集中 `assets/ui/`。

---

## 8. 后台设计规格（Element Plus，1440×900，简体中文）

> **2026-12-10 用户终裁（覆盖下述评审裁决）：否决紫色主色，要求「移除紫色系列、去除 AI 味」。后台不做品牌换色，保持 Element Plus 默认蓝；本节的紫色方案与派生色、登录页插画、侧栏换肤、图表配色、空态插画均不再实施，仅作选型记录。仍然有效并已落地的只有语义色与次要文字的对比度修正（`src/admin/src/styles/theme.css`）。设计稿板里后台「改后」各图为按紫色方案画的，不代表最终实现。**

> **T0 评审裁决（2026-12-10，已被上条否决）：后台主色采用紫色 `#7C3AED`。** 理由：① 候选 A 的棕橙 `#9A5B00` 与本规范的警告色 `#b23b0a` 色相、明度都过近（两者对比度仅 1.10:1），主按钮与警告按钮难以区分；② 紫色与登录页品牌紫渐变（`#6D3FE0→#874CFF`）、H5 品牌紫同源，前后台观感一致；③ 白字 / 白底双向 5.70:1，达 AA。派生色按 Element Plus 官方算法（light-N = 与白色按 N/10 混合，dark-2 = 与黑色按 0.2 混合）：light-3/5/7/8/9 = `#A375F2 / #BE9DF6 / #D8C4FA / #E5D8FB / #F2EBFD`，dark-2 = `#632EBE`。下列候选分析保留作选型记录。

对比度性质：白与某色的对比度是同一数值（对称），故只需选 `L(色) ≤ 0.18333`（即对白 ≥4.5）的单色即可同时满足两条件。品牌亮橙 `#FFA933` L=0.4988（1.91:1）不可能达标，必须用深一档，亮橙仅装饰。

- **方案 A（T3 原推荐·T0 否决）`#9A5B00`「烤琥珀」**：与品牌橙同色相（≈35°），CR(白)=**5.43**。light-3/5/7/8/9 = `#B88C4D / #CDAD80 / #E1CEB3 / #EBDECC / #F5EFE6`，dark-2 = `#7B4900`（白字 7.51）。否决原因：与语义警告色 `#b23b0a` 色相、明度都过近（两者对比度仅 1.10:1），主按钮与警告按钮难以区分。
- **方案 B `#B45309`「深琥珀」**：CR=**5.02**。light-3/5/7/8/9 = `#CB8753 / #DAA984 / #E9CBB5 / #F0DDCE / #F8EEE6`，dark-2 = `#904207`（7.08）。略偏红，更"现代棕橙"，但色相偏离品牌 9°。
- **方案 C（否决）`#C2410C`**：CR=5.18 达标但色相 17.5° 偏红橙，远离品牌；紫色 `#7C3AED`（CR=5.70）**经 T0 评审定为最终方案**（见本节开头裁决）。

**最终方案：紫色 `#7C3AED`**（T0 评审裁决）。§8.2 的变量即最终版，T5 直接照搬；候选 A/B 的变量不再使用。

### 8.2 EP 主题变量覆盖清单（新建 `src/admin/src/styles/theme.css`，`main.js` 在 `element-plus/dist/index.css` 后 import；`zh-cn` 锚点不动）

```css
:root {
  /* —— 主色（最终方案：紫 #7C3AED；派生色按 Element Plus 官方算法 mix 计算） —— */
  --el-color-primary: #7C3AED;
  --el-color-primary-light-3: #A375F2;
  --el-color-primary-light-5: #BE9DF6;
  --el-color-primary-light-7: #D8C4FA;
  --el-color-primary-light-8: #E5D8FB;
  --el-color-primary-light-9: #F2EBFD;
  --el-color-primary-dark-2: #632EBE;
  /* —— 语义色（与 H5 --c-solid-* 同源，全部 ≥4.75 白底） —— */
  --el-color-success: #0f7a33;  /* light-3 #57A270 / 5 #87BD99 / 7 #B7D7C2 / 8 #CFE4D6 / 9 #E7F2EB / dark-2 #0C6229 */
  --el-color-warning: #b23b0a;  /* #C97654 / #D99D85 / #E8C4B6 / #F0D8CE / #F7EBE7 / #8E2F08 */
  --el-color-danger:  #c81e1e;  /* #D96262 / #E48F8F / #EFBCBC / #F4D2D2 / #FAE9E9 / #A01818 */
  --el-color-error:   #c81e1e;  /* 同 danger */
  --el-color-info:    #0b5ed7;  /* #548EE3 / #85AFEB / #B6CFF3 / #CEDFF7 / #E7EFFB / #094BAC */
  /* —— 中性 —— */
  --el-text-color-primary: #303133; --el-text-color-regular: #333333;
  --el-text-color-secondary: #606266;        /* 原 #909399 白底 3.08 → 6.11 */
  --el-text-color-placeholder: #646566;      /* 原 #A8ABB2 → 5.84 */
  --el-border-radius-base: 6px;              /* 原 4px */
  --el-bg-color-page: #F6F7F9;
  /* —— 主按钮悬停/按下走 dark-2（EP 默认 light-3 上白字仅 3.29） —— */
}
.el-button--primary:hover, .el-button--primary:focus { background: var(--el-color-primary-dark-2); border-color: var(--el-color-primary-dark-2); }
.el-button--primary:active { background: var(--el-color-primary-dark-2); }
.el-button--primary.is-link:hover, .el-button--primary.is-link:focus,
.el-button--primary.is-text:hover, .el-button--primary.is-text:focus { color: var(--el-color-primary-dark-2); } /* EP 默认悬停字色 light-3 在白底仅 3.29 */
.el-pagination .el-pager li.is-active { background: var(--el-color-primary); } /* 白字 5.70 */
```

### 8.3 主框架（`MainLayout.vue`）

- 侧边栏：底 `#1F2430`（宽 220 保持；折叠 64）；Logo 区高 60 白字 16/700；分组标题 12px `#8A94A6`（5.07，替换现 `#7b8493`）；菜单项高 40、圆角 6、字 14 `#C9D2E0`（10.2）；激活：`rgba(255,169,51,.12)` 底 + 3px 左条 `#FFA933` + 字 `#FFC46B`（9.87）；折叠态：**不实现**（T0 裁决不新增折叠开关，见 §10 S9）。
- 顶栏：白底高 56、底部 1px `--el-border-color-lighter`；右侧现有三元素（用户名 `#303133` 14/600 + 头像圈 28px `#F2EBFD`/字 `#7C3AED`、"修改密码"、"退出登录" text 按钮 `#606266` hover 主色）——不增不删。
- 内容区：`--el-bg-color-page`；页面头统一模式：标题 20/700 `#303133` + 说明 13 `#687386` + 右侧操作（各页现有内容不动，只定规格）。

### 8.4 登录页（`admin Login.vue`）

- 左品牌区：渐变 `linear-gradient(135deg,#6D3FE0,#874CFF)`（替原 `#667eea→#764ba2`，与品牌紫一致）；中央置 `admin-login-art.svg`（宽 ~640）；品牌标题白色 44/700、副语 18 白 92%（白字对渐变最亮端 `#874CFF` 4.66，大字达标）。
- 右表单区：白底；卡片式面板（max-width 400、圆角 16、无边框、阴影 `0 4px 24px rgba(48,49,51,.08)`）；"欢迎回来" 28/700 `#303133`；输入 44px 圆角 8；"在此设备保持登录" checkbox `--el-color-primary`（选中块白勾：EP 勾为白，对 `#7C3AED` 5.70 ✓）；登录按钮 44px 主色白字 5.70；版权行 12 `#606266`。

### 8.5 运营中心 `MxLaunchCenter.vue`

- Hero：eyebrow `#8a5a19` 12/700（5.90，现值保留）→ 标题 30/700 `#243042`（13.3）→ 说明 `#687386`（4.79）；右上总状态 `el-tag` 沿用语义（success/warning 软底新版 AA 达标）。
- "下一步" Alert：warning 软底（light-9 `#F7EBE7`）+ `#b23b0a` 文字（5.11）+ "打开任务" link 主色（4.88 于该底）。
- 任务卡（3 列 gap16、min-height 220）：图标块 44×44 圆角 12——待处理 `#F2EBFD`/字 `#7C3AED`、需检查 `#F7EBE7`/`#b23b0a`、已就绪 `#E7F2EB`/`#0f7a33`；状态徽标右上（软标签同色系）；标题 19/700 `#243042`；描述 14/1.5 `#687386`；缺口提示行 13/600 `#8a5a19` 前置状态点；按钮 primary plain（主色字 4.91 于 light-9 软底）右下。
- 快速概览：块底 `#F7F8FA`、标签 `#606266`（5.70，替换 `#7b8493`）、数值 16/700 `#243042`。

### 8.6 CrudEngine 通用页（六锚点文本原样保留：搜索/新增/导出/暂无数据/上传图片/操作）

- 搜索卡片：标题行省略、表单项 label `#606266`、输入/选择宽保持（200/150）、主"搜索"实底 5.70、"清空"默认描边；卡片圆角 8 + 阴影弱化。
- 工具栏：左组（新增 primary / 删除所选 danger / 批量启用停用 / 导入 / 导出）间距 8；右组 "N 条记录" `#606266`。
- 表格：表头底 `#F5F7FA` 字 `#606266` 600 13px；行字 `#303133`；hover `#F5F7FA`（现状变量已设，保持）；状态列软标签（switch→"启用/停用"映射不变，仅皮肤）；图片列 60×60 圆角 6；操作列 link 按钮（编辑=primary link / 删除=danger link），命中 32px，字色即 §2.3 主色/danger。
- 分页：右对齐（现状）；页码激活主色白字 5.70；"条/页" 文字 `#606266`。
- 表单弹窗：圆角 12（现状 ux-optimizations 已设 12，保持）；标题 16/600；label 120px 右对齐 `#606266`；必填星 danger；底部"取消"描边 + "保存"主色白字。
- 空态：`el-empty` + 主题化插画（可复用 `empty-state.svg` 拷贝至 admin 静态目录；`暂无数据` 锚点文本不动）。
- 全部按钮/标签/链接颜色自动继承 §8.2 变量——90+ 页一次生效。

### 8.7 图表配色（`Dashboard.vue` echarts）

- 趋势三线：开盒 `#B45309`、注册 `#0b5ed7`、充值 `#0f7a33`（白底图形对比 5.02/5.84/5.45，≥3:1 且正文级达标）；网格线 `#E5E7EB`、轴字 `#606266`、图例字 `#606266`。
- 饼图调色板：`['#7C3AED','#0b5ed7','#0f7a33','#8a5a19','#548EE3','#c81e1e','#A375F2','#64748b']`（相邻区分度与亮度阶梯已排；深色位 ≥4.5 于白，`#548EE3` / `#A375F2` 为浅色位，仅作图形对比 ≥3:1，不承载文字）。

---

## 9. 实施清单（按文件；🔒=必须保留的闸门锚点）

### 9.1 H5（T4）

| 文件 | 改什么 | 锚点/注意 |
|---|---|---|
| `src/h5/src/styles/tokens.css` | 追加 §1.2 新令牌（:root + dark 各一段）；不加不删现有变量 | 🔒 全部现有令牌值不变（`h5-contrast-tokens`） |
| `src/h5/src/styles/ux-optimizations.css` | 滚动条隐藏两条；`.pressable` 工具类；`:focus-visible` 色改 `var(--focus-ring)` | 🔒 `prefers-reduced-motion` 段保留 |
| `src/h5/src/styles/vant-theme.css` | **零改动** | 🔒 `--van-primary-color: var(--van-blue)`、五 CTA 变量、44px 两断言 |
| `src/h5/src/components/home/MxBoxCard.vue` | 卡片重排（§3.1）：封面 id 映射、去封面名称（`ImgFallback` 不传 label，破图兜底才显示）、贴纸精修、odds 行修渲染、按压反馈、骨架配套 | 🔒 `name="link-o"`；CTA 规则不涉及；价格仍 `--brand-primary-text` |
| `src/h5/src/components/common/LanguagePicker.vue` | compact 按钮重构（§3.4） | 🔒 popup/picker 与 LOCALES 逻辑不动 |
| `src/h5/src/components/home/TopWinners.vue` | 🏆→`van-icon trophy`/`medal-o`（看 Vant 可用图标名），行样式微调 | 文案键不变；i18n 不动 |
| `src/h5/src/components/home/ActivityBanner.vue` | 💸→`van-icon gold-coin-o`；入口卡样式（软底+图标色） | 三入口路由不动 |
| `src/h5/src/components/home/DailyFreeTimer.vue` | 🎁/⏱→`van-icon gift-o`/`clock-o`；按钮区样式 | 按钮逻辑/频控不动 |
| `src/h5/src/components/AppNavbar.vue` | 返回钮 44px 命中 + 底描边 | — |
| `src/h5/src/layouts/TabBar.vue` | 毛玻璃 + 激活胶囊条（§3.2） | 🔒 5 项路由/文案不动 |
| `src/h5/src/views/Home.vue` | 语言胶囊定位、横幅圆点、区块标题/TODO 胶囊、公告条、骨架贴合、网格 gap | 🔒 `banner_ratio` 绑定、`/fair/list`、路由跳转不动 |
| `src/h5/src/views/BoxDetail.vue` | 头图/价格/标签/奖品行/购买栏（§3.7）；`localPlaceholder` 替换为 id 映射 | 🔒 `/fair/box/:id`、`/fair/open`、`divideBy100:false` 注释、`mx.*` 文案键 |
| `src/h5/src/views/Shop.vue` | 卡片/空态（§3.8） | 🔒 `msrp_mx` 条件渲染、过滤逻辑不动 |
| `src/h5/src/views/Login.vue` | 表单/按钮视觉（§3.10） | 🔒 双 Tab、`LOGIN_ERR` 映射、年龄勾选逻辑 |
| `src/h5/src/views/My.vue` | 渐变头部 + 列表（§3.9） | 🔒 全部 cell 路由与文案键 |
| `src/h5/src/views/Welfare.vue` | 按钮规格 + 空态插画（§3.11） | 🔒 游客不发请求逻辑、`welfare.*` 键 |
| `src/h5/src/components/popup/WelcomeGift.vue` | 皮肤（§3.12），🎁→`popup-gift.svg` | 🔒 `.wg-cta` 类名 + `var(--brand-primary)`/`var(--c-on-light)`；触发逻辑 |
| `src/h5/src/components/popup/ExitRetain.vue` | 同上（`popup-gift.svg`） | 🔒 `.er-cta` 锚点；visibilitychange/popstate 逻辑 |
| `src/h5/src/components/popup/RegisterGate.vue` | 🔒→`popup-lock.svg` | 🔒 `.rg-cta` 锚点；`mx:open-gate` 触发 |
| `src/h5/src/components/onboarding/OnboardingHost.vue` | ✨→插画、浮条配色令牌化 | 🔒 `.ob-btn/.ob-charge` 锚点、placeBar 逻辑 |
| `src/h5/public/assets/mx/**` | 同名替换 §7 表中素材 | 🔒 `banner-ratio`（16:9）、`app-icons`（不动图标素材） |

### 9.2 后台（T5）

| 文件 | 改什么 | 锚点/注意 |
|---|---|---|
| `src/admin/src/main.js` | 仅加一行 `import './styles/theme.css'`（在 element css 之后） | 🔒 `zh-cn`、全量注册不动 |
| `src/admin/src/styles/theme.css`（新建） | §8.2 全量变量 + 按钮悬停覆盖 + 侧栏/顶栏 CSS 变量 + 图表 CSS 变量 | 不删 `ux-optimizations.css` |
| `src/admin/src/layouts/MainLayout.vue` | 侧栏/顶栏（§8.3）；不新增折叠开关（T0 裁决） | 🔒 菜单数据源 `MODULES/PAGES` 与权限 `canSee` 不动 |
| `src/admin/src/views/Login.vue` | §8.4 | 🔒 表单字段/接口/文案不动 |
| `src/admin/src/views/mx/MxLaunchCenter.vue` | §8.5 | 🔒 readiness 数据、6 任务卡内容、路由 |
| `src/admin/src/components/CrudEngine.vue` | §8.6（主要 class 级样式与少量模板类名） | 🔒 六锚点文本、`capabilities` 逻辑、apiPath |
| `src/admin/src/views/Dashboard.vue` | 统计卡 + echarts 调色板（§8.7） | 🔒 接口、`fmtByCurrency` |
| `src/admin/src/styles/ux-optimizations.css` | 与 theme.css 冲突项核对（保留其规则，theme.css 顺序取胜） | — |

---

## 10. 备选方案与取舍（供 T0 选型）

| # | 设计点 | 备选 | 取舍与理由 |
|---|---|---|---|
| S1 | 后台主色 | A `#9A5B00`（同相深橙）/ B `#B45309` / C 紫 `#7C3AED` 或红橙 `#C2410C` | **T0 裁决：紫 `#7C3AED`**（5.70:1 双向达标，hover dark-2 `#632EBE` 7.88，与登录页品牌紫同源）；A 与警告色 `#b23b0a` 过近（1.10:1）否决，B 同为棕橙系，红橙色相偏离。亮橙 `#FFA933` 一律只作装饰与软底。 |
| S2 | 盒封面获取 | ①前端按 id 静态映射（C13 建议）②后端补 cover 字段 | **①**：零接口变更（C13 明确②须报 T0）；构建期即存在、CDN/PWA 可预缓存。 |
| S3 | 卡片名称重复 | ①封面素材去文字 ②CSS 隐藏 ImgFallback label ③封面不传 label | **③**（改 prop）+ 素材去文字双保险：语义上"封面兜底才显示名称"，正常路径只有信息区一个名称；②会连破图兜底的可用性一起杀掉。 |
| S4 | 横幅文案 | ①新增营销副标题 ②仅复用现有字符串 | **②**：硬约束"没有的不要加"；胶囊复用 `SPEI 24/7` 与 `Ver probabilidades`。 |
| S5 | TabBar 激活表达 | ①胶囊指示条 ②整项橙色底块 ③仅变色 | **①**：动静最小、玻璃底上层次清晰；②在毛玻璃上过重且暗色底块对比较差；③即现状。 |
| S6 | 详情价格色 | ①`--brand-primary-text` ②保持 `--danger` | **①**：橙=品牌价格语义（首页/商店一致）；`--danger` 集中用于错误/下架。 |
| S7 | 空态插画载体 | ①换 `van-empty image` ②自绘 empty 组件 | **①**：一行属性、零新组件、文案键不动。 |
| S8 | 弹窗图标 | ①SVG 插画 ②Vant 图标放大 | **①**：任务书明示"插画式图标替代 emoji"；②表现力不足。 |
| S9 | 侧边栏折叠 | ①加折叠开关（el-menu collapse） ②不做 | **②（T0 裁决）**：不新增控件，守住“尽量不改功能”的边界；折叠态设计稿仅作备选保留。 |
| S10 | 后台暗色主题 | ①新增 ②不做 | **②**：现状无暗色，新增属功能面扩大且 EP 暗色变量量大；本次只做浅色（范围控制）。 |
| S11 | 后台语义色 | ①复用 H5 `--c-solid-*` 值 ②EP 默认 | **①**：跨端一致且全部 ≥4.75；EP 默认 success 白字 2.7 不达标。 |
| S12 | EP hover 处理 | ①悬停/按下改 dark-2 ②接受 light-3 悬停（白字 3.29） | **①**：3 行 CSS，AA 达标。 |
