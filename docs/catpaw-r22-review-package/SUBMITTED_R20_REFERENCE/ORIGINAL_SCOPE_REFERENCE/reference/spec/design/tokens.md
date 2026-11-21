# 设计系统规格（Design Tokens）

> 来源：目标站 H5 67 页浏览器实测，逐元素 `getComputedStyle` 全量统计。
> 复刻时以此为唯一视觉基准。

## 一、色彩

### 1.1 品牌色
| 令牌 | 值 | 出现次数 | 用途 |
|---|---|---|---|
| `--brand-primary` | `#FFA933` | 141 | 主按钮、价格、选中态、强调数字 |
| `--brand-primary-light` | `rgba(255,169,51,0.12)` | — | 主色浅底 |
| `--brand-secondary` | `#B2A8FF` | 120 | 辅色标签、次级强调 |
| `--brand-tertiary` | `#A478FF` | 35 | 渐变端、VIP 标识 |
| `--brand-deep` | `#874CFF` | 27 | 深色渐变、特殊徽章 |
| `--brand-gradient` | `linear-gradient(135deg,#FFA933,#FF7A45)` | — | 主按钮渐变 |

### 1.2 中性色
| 令牌 | 值 | 用途 |
|---|---|---|
| `--text-primary` | `#303133` (713 次) | 正文主色 |
| `--text-regular` | `#333` (399 次) | 标题 |
| `--text-secondary` | `#606266` (32) | 次要说明 |
| `--text-placeholder` | `#999` (149) | 占位符 |
| `--text-disabled` | `#C0C4CC` (25) | 禁用 |
| `--text-inverse` | `#FFFFFF` | 反白文字 |

### 1.3 背景色
| 令牌 | 值 | 用途 |
|---|---|---|
| `--bg-page` | `#EAEEFF` | 页面底色（带蓝紫调） |
| `--bg-card` | `rgba(245,247,255,0.8)` (60) | 卡片（半透明毛玻璃） |
| `--bg-card-solid` | `#FFFFFF` | 实心卡片 |
| `--bg-muted` | `#F5F7FF` | 次级区块 |
| `--bg-subtle` | `#F9F9F9` / `#FDFDFD` | 列表项 |
| `--bg-purple-soft` | `#F4F3FF` / `#F7F4FF` | 紫色系浅底 |
| `--overlay` | `rgba(17,17,17,0.7)` | 弹窗遮罩 |

### 1.4 状态色
| 令牌 | 值 |
|---|---|
| `--success` | `#07C160` |
| `--danger` | `#F56C6C` |
| `--warning` | `#FFA933`（同主色） |
| `--info` | `#007AFF` (66 次) |

## 二、尺寸（uni-app rpx，设计稿宽 750）

实测换算：1rpx = 0.104px（375px 视口下 1rpx = 0.5px × 2）

| 令牌 | rpx | 实测 px | 用途 |
|---|---|---|---|
| `--fs-2xs` | 20 | 10.4 | 角标 |
| `--fs-xs` | 22 | 11.44 | 辅助文字 |
| `--fs-sm` | 24 | 12.48 | 标签、次要 |
| `--fs-md` | 26 | 13.52 | **正文默认**（出现 563 次） |
| `--fs-base` | 28 | 14.56 | 正文 |
| `--fs-lg` | 30 | 15.6 | 列表项 |
| `--fs-xl` | 32 | 16.64 | 卡片标题 |
| `--fs-2xl` | 34 | 17.68 | 小标题 |
| `--fs-3xl` | 36 | 18.72 | 区块标题 |
| `--fs-4xl` | 40 | 20.8 | 大标题 |

### 圆角
| 令牌 | rpx | 实测 px |
|---|---|---|
| `--radius-xs` | 6 | 3.12 (实测 3px) |
| `--radius-sm` | 8 | 4.16 (4px) |
| `--radius-md` | 12 | 6.24 (6px) |
| `--radius-lg` | 16 | 8.32 (8px) |
| `--radius-xl` | 20 | 10.4 (10px) |
| `--radius-2xl` | 24 | 12.48 (12px) |
| `--radius-3xl` | 30 | 15.6 (15px) |
| `--radius-4xl` | 36 | 18.72 (18px) |
| `--radius-5xl` | 40 | 20.8 (20px) |
| `--radius-full` | 999 | 100% (胶囊/头像) |

## 三、字体

```
font-family: "Microsoft YaHei", -apple-system, "PingFang SC", sans-serif;
```

- 图标字体：`uvicon-iconfont`（uView Plus 内置）
- 衬线变体：`"Times New Roman"`（出现在 1651 处，多为活动/幸运袋文案）

## 四、间距

基于 4rpx 基准栅格：8 / 12 / 16 / 24 / 32 / 40 / 48 rpx

| 令牌 | rpx | 用途 |
|---|---|---|
| `--space-xs` | 8 | 图标与文字 |
| `--space-sm` | 12 | 紧凑内边距 |
| `--space-md` | 16 | 卡片内边距 |
| `--space-lg` | 24 | 卡片间距 |
| `--space-xl` | 32 | 区块间距 |
| `--space-2xl` | 40 | 页面分节 |
| `--space-3xl` | 48 | 大留白 |

## 五、阴影与层级

| 令牌 | 值 | 用途 |
|---|---|---|
| `--shadow-card` | `0 4rpx 16rpx rgba(48,49,51,0.06)` | 卡片 |
| `--shadow-float` | `0 8rpx 32rpx rgba(48,49,51,0.12)` | 悬浮/弹层 |
| `--shadow-nav` | `0 -2rpx 12rpx rgba(48,49,51,0.08)` | 底部导航上边 |
| `--z-nav` | 100 | TabBar |
| `--z-float` | 900 | 吸顶/悬浮按钮 |
| `--z-popup` | 1000 | 弹窗 |
| `--z-toast` | 2000 | 提示 |

## 六、页面骨架（实测）

```
┌─────────────────────────┐
│  StatusBar / 导航栏      │  白底 or 渐变，随页面
├─────────────────────────┤
│                         │
│   滚动内容区             │  底色 #EAEEFF
│   卡片 rgba(245,247,255,.8)│  圆角 24rpx
│                         │
├─────────────────────────┤
│  TabBar (5 项)          │  home / shop / welfare / warehouse / my
└─────────────────────────┘
```

TabBar 顺序由 i18n `tabbar` 命名空间确认：`home, shop, welfare, warehouse, my`

## 七、暗色模式

目标站**实测无暗色模式**（67 页无 `prefers-color-scheme` 适配、无主题切换）。
复刻要求中提到暗色，本项目**自行扩展**：在令牌层加 `[data-theme="dark"]` 覆盖，
色板反转：页面底 `#1A1B2E`、卡片 `rgba(30,32,52,0.85)`、主色保持 `#FFA933`。

## 八、国际化

| 语言 | locale | 状态 |
|---|---|---|
| 简体中文 | `zh-CN` | 完整 |
| 繁體中文 | `zh-TW` | 完整 |
| English | `en-US` | 完整 |
| Español LATAM | `es-419` | 完整 |
| 日本語 | `ja-JP` | 完整 |

- 每种语言 **50 命名空间 / 1318 键**，五语完全对齐
- 词表文件：`src/probe/locales/{locale}.json`
- RTL：目标站无阿拉伯语，暂不实现 RTL
- 数字/货币：按 `currency` 配置格式化（见海外配置 `default_currency` / `currency_symbol`）

## 九、组件清单（uView Plus 映射）

| 目标站 | 复刻用 |
|---|---|
| `uv-navbar` | 自建 `AppNavbar` |
| `uv-tabs` / `uv-tabs-item` | 自建 `AppTabs` |
| `uv-swiper` / `uv-swiper-item` | 自建 `AppSwiper` |
| `uv-popup` | 自建 `AppPopup` |
| `uv-toast` | 自建 `AppToast` |
| `uv-loading` | 自建 `AppLoading` |
| `uv-button` | 自建 `AppButton` |
| `uv-icon` | 图标字体或 SVG |
| `uv-avatar` | 自建 |
| `uv-badge` | 自建 |
| `uv-empty` | 自建 |
| `uv-cell` / `uv-cell-group` | 自建 `AppCell` |
| `uv-form` / `uv-form-item` | 自建 |
| `uv-search` | 自建 |
| `uv-checkbox` / `uv-radio` | 自建 |
| `uv-count-down` | 自建 |
| `uv-number-box` | 自建 |
| `uv-calendar` | 自建 |
| `uv-upload` | 自建 |
| `uv-line-progress` / `uv-circle-progress` | 自建 |
| `uv-sticky` | 自建 |
| `mescroll` | 自建 `useScrollList` |
| renderjs | 图表/动画 |

**复刻策略**：不引入 uView Plus 依赖（其为 uni-app 专用），而是把其视觉规范落地为
一套 Vue 3 组件库 `src/h5/src/components/`，保持类名与设计令牌一致。
