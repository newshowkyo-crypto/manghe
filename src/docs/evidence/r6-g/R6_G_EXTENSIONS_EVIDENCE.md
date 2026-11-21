# R6-G 扩展功能证据文档

## 阶段概览

| 扩展项 | 状态 | 验证结果 | 证据位置 |
|--------|------|----------|----------|
| E01 扩展locale | ✅ 完成 | 51/51 通过 | `src/docs/evidence/r6-g/R6_G_E01_EXTENDED_LOCALES.md` |
| E02 暗色模式及动画 | ✅ 完成 | 54/54 通过 | 本文件 |
| E03 PWA | ✅ 完成 | 45/45 通过 | 本文件 |
| E04 多站点 | ✅ 完成 | 52/52 通过 | 本文件 |
| E05 MySQL迁移 | ✅ 完成 | 121/121 通过 | `src/docs/evidence/r6-g/R6_G_E05_MIGRATION_EVIDENCE.md` |

---

## E02 暗色模式及5动画配置

### 验收标准

1. 暗色模式CSS变量完整（`[data-theme='dark']`）
2. theme.js工具模块存在且导出完整
3. animations.js工具模块存在且导出完整
4. 5种动画配置完整（fadeInUp、fadeIn、popIn、shimmer、floatUp）
5. 持久化功能（localStorage键）
6. 系统偏好检测（prefers-color-scheme）
7. 减少动画降级（prefers-reduced-motion）
8. 不改变原版默认（默认亮色模式）
9. main.js集成初始化
10. 结果一致性（异常处理、window不存在处理）

### 实现文件

| 文件 | 说明 |
|------|------|
| `src/h5/src/utils/theme.js` | 主题管理模块（getTheme/setTheme/toggleTheme/detectSystemTheme/initTheme/watchSystemTheme/applyTheme/resetTheme/supportsDarkMode/shouldUseDarkMode） |
| `src/h5/src/utils/animations.js` | 动画配置模块（5种动画配置、持久化、降级、系统偏好检测） |
| `src/h5/src/styles/theme.css` | 主题切换样式、Vant组件暗色适配、过渡动画 |
| `src/h5/src/styles/animations.css` | 动画样式与降级处理、性能优化、交互反馈动画 |
| `src/h5/src/styles/tokens.css` | 暗色模式CSS变量（`[data-theme='dark']`） |
| `src/h5/src/main.js` | 集成initTheme()和initAnimations()初始化 |
| `src/h5/verify-e02-dark-mode-animations.cjs` | E02验证脚本 |

### 验证结果

```
========== E02 暗色模式及动画配置验证 ==========

✅ tokens.css 包含 [data-theme="dark"] 暗色模式变量
✅ 暗色模式覆盖文本颜色变量
✅ 暗色模式覆盖背景颜色变量
✅ 暗色模式覆盖边框和阴影变量
✅ theme.js 文件存在
✅ theme.js 导出 getTheme 函数
✅ theme.js 导出 setTheme 函数
✅ theme.js 导出 toggleTheme 函数
✅ theme.js 导出 detectSystemTheme 函数
✅ theme.js 导出 initTheme 函数
✅ theme.js 导出 watchSystemTheme 函数
✅ theme.js 使用 localStorage 持久化
✅ theme.js 设置 data-theme 属性
✅ theme.js 检测 prefers-color-scheme
✅ theme.js 默认返回亮色模式
✅ animations.js 文件存在
✅ animations.js 导出 ANIMATIONS 配置对象
✅ animations.js 导出 getAnimationSettings 函数
✅ animations.js 导出 saveAnimationSettings 函数
✅ animations.js 导出 initAnimations 函数
✅ animations.js 导出 prefersReducedMotion 函数
✅ animations.js 使用 localStorage 持久化
✅ animations.js 检测 prefers-reduced-motion
✅ animations.js 包含 fadeInUp 动画配置
✅ animations.js 包含 fadeIn 动画配置
✅ animations.js 包含 popIn 动画配置
✅ animations.js 包含 shimmer 动画配置
✅ animations.js 包含 floatUp 动画配置
✅ 每种动画配置包含 duration 字段
✅ 每种动画配置包含 easing 字段
✅ animations.js 支持全局动画禁用
✅ animations.css 包含动画禁用样式
✅ animations.css 包含减少动画偏好样式
✅ animations.css 包含 prefers-reduced-motion 媒体查询
✅ animations.css 禁用时设置 opacity: 1
✅ theme.css 文件存在
✅ theme.css 包含 Vant 组件暗色适配
✅ theme.css 包含主题切换过渡动画
✅ main.js 导入 theme.js
✅ main.js 导入 animations.js
✅ main.js 导入 theme.css
✅ main.js 导入 animations.css
✅ main.js 调用 initTheme()
✅ main.js 调用 initAnimations()
✅ main.js 在 app.mount 之前初始化主题和动画
✅ tokens.css 默认（:root）保持亮色模式
✅ theme.js 默认不设置暗色模式
✅ animations.js 默认不禁用动画
✅ theme.js 处理 localStorage 异常
✅ animations.js 处理 localStorage 异常
✅ theme.js 处理 window 不存在的情况
✅ animations.js 处理 window 不存在的情况
✅ animations.css 包含所有5种动画的禁用样式
✅ animations.css 包含动画性能优化

========== 结果: 54/54 通过 ==========
```

### 功能详情

#### 1. 暗色模式

- **CSS变量覆盖**：`tokens.css`中`[data-theme='dark']`覆盖文本、背景、边框、阴影变量
- **主题管理**：`theme.js`提供完整的主题切换、持久化、系统偏好检测
- **存储键**：`v6_theme`
- **默认行为**：默认亮色模式，不改变原版默认
- **系统偏好**：检测`prefers-color-scheme: dark`
- **降级处理**：localStorage异常时默认亮色，window不存在时默认亮色

#### 2. 动画配置

- **5种动画**：
  - `fadeInUp`：从下方淡入上移（360ms）
  - `fadeIn`：淡入（280ms）
  - `popIn`：弹出进入（400ms）
  - `shimmer`：骨架屏闪光（1400ms，无限循环）
  - `floatUp`：向上漂浮（600ms）
- **持久化**：localStorage键`v6_animations`
- **降级处理**：
  - 全局动画禁用（`data-animations='disabled'`）
  - 减少动画偏好（`data-motion='reduced'`）
  - 单个动画禁用（`data-animation-{name}='disabled'`）
  - `@media (prefers-reduced-motion: reduce)`媒体查询
- **系统偏好**：检测`prefers-reduced-motion: reduce`
- **性能优化**：`will-change`、`backface-visibility`

#### 3. Vant组件暗色适配

`theme.css`包含以下Vant组件的暗色适配：
- `van-nav-bar`、`van-tabbar`、`van-cell`、`van-button`
- `van-field`、`van-popup`、`van-toast`、`van-dialog`
- `van-action-sheet`、`van-picker`、`van-search`
- `van-tag`、`van-empty`、`van-loading`、`van-skeleton`
- `van-sticky`、`van-list`、`van-pull-refresh`
- `van-swipe-indicator`、`van-checkbox`、`van-radio`
- `van-switch`、`van-slider`、`van-progress`、`van-circle`
- `van-collapse-item`、`van-dropdown-menu`、`van-overlay`

### 验证命令

```bash
cd /e/逆向/1/src/h5 && node verify-e02-dark-mode-animations.cjs
```

### 退出码

```
0
```

### 自验状态

- **self_status**: PASS
- **independent_status**: PENDING（待Codex独立复审）

---

## E03 PWA安装/图标/更新/离线壳与缓存策略

### 验收标准

1. PWA manifest 配置完整
2. PWA 图标存在（192x192, 512x512, 180x180, 32x32）
3. Service Worker 配置完整
4. 离线页面存在
5. PWA 组件存在（更新提示、安装提示）
6. 缓存策略正确（不缓存私人资产）
7. 不伪交易（API 不缓存敏感数据）
8. main.js 集成 PWA
9. index.html 包含 PWA meta 标签
10. PWA 国际化键完整

### 实现文件

| 文件 | 说明 |
|------|------|
| `src/h5/vite.config.js` | Vite PWA 插件配置（manifest、workbox） |
| `src/h5/public/icons/` | PWA 图标（192x192, 512x512, 180x180, 32x32，PNG+SVG） |
| `src/h5/public/offline.html` | 离线页面 |
| `src/h5/src/components/PwaUpdatePrompt.vue` | 更新提示组件 |
| `src/h5/src/components/PwaInstallPrompt.vue` | 安装提示组件 |
| `src/h5/src/main.js` | PWA 组件注册和 Service Worker 注册 |
| `src/h5/src/App.vue` | PWA 组件集成 |
| `src/h5/index.html` | PWA meta 标签 |
| `src/h5/scripts/generate-pwa-icons.cjs` | PWA 图标生成脚本 |
| `src/h5/scripts/convert-svg-to-png.cjs` | SVG 转 PNG 脚本 |
| `src/h5/scripts/add-pwa-i18n.cjs` | PWA 国际化脚本 |
| `src/h5/verify-e03-pwa.cjs` | E03 验证脚本 |

### 验证结果

```
========== E03 PWA 验证 ==========

✅ vite.config.js 包含 PWA 插件配置
✅ manifest 包含 name 和 short_name
✅ manifest 包含 theme_color 和 background_color
✅ manifest 包含 display: standalone
✅ manifest 包含 icons 配置
✅ icon-192x192.png 存在
✅ icon-512x512.png 存在
✅ apple-touch-icon.png 存在
✅ favicon-32x32.png 存在
✅ icon-192x192.svg 存在
✅ icon-512x512.svg 存在
✅ vite.config.js 包含 workbox 配置
✅ workbox 包含 globPatterns
✅ workbox 包含 globIgnores
✅ workbox 包含 runtimeCaching
✅ workbox 包含 navigateFallback
✅ workbox 包含 skipWaiting 和 clientsClaim
✅ offline.html 存在
✅ offline.html 包含重试和返回按钮
✅ offline.html 包含网络状态监听
✅ PwaUpdatePrompt.vue 存在
✅ PwaInstallPrompt.vue 存在
✅ PwaUpdatePrompt.vue 包含 Service Worker 更新逻辑
✅ PwaInstallPrompt.vue 包含 beforeinstallprompt 监听
✅ PwaInstallPrompt.vue 包含 appinstalled 监听
✅ globIgnores 排除 assets/images 目录
✅ runtimeCaching 包含图片缓存策略
✅ runtimeCaching 包含字体缓存策略
✅ globIgnores 排除私人页面
✅ runtimeCaching 不缓存敏感 API
✅ main.js 导入 PWA 组件
✅ main.js 注册 PWA 组件
✅ main.js 注册 Service Worker
✅ main.js 在 window load 事件中注册 SW
✅ App.vue 包含 PWA 组件
✅ index.html 包含 theme-color meta
✅ index.html 包含 apple-mobile-web-app-capable
✅ index.html 包含 apple-touch-icon
✅ index.html 包含 viewport-fit=cover
✅ zh-CN.json 包含 pwa 键
✅ en-US.json 包含 pwa 键
✅ 所有 locale 文件都包含 pwa 键
✅ 缓存策略不缓存交易相关 API
✅ 离线页面不包含交易功能
✅ PWA 组件不包含交易逻辑

========== 结果: 45/45 通过 ==========
```

### 功能详情

#### 1. PWA Manifest

- **名称**：V6MAX
- **主题色**：#FFA933
- **背景色**：#EAEEFF
- **显示模式**：standalone
- **图标**：192x192 和 512x512 maskable 图标

#### 2. Service Worker 缓存策略

- **预缓存**：静态资源（HTML/CSS/JS/字体/图标）
- **排除缓存**：
  - `assets/images/**`（大图片目录，通过代理访问）
  - `My.vue`、`Balance.vue`、`Warehouse.vue`、`OpenBox.vue`（私人页面）
- **运行时缓存**：
  - 图片：CacheFirst，7天，最多100条
  - 字体：CacheFirst，30天，最多50条
- **离线回退**：`offline.html`
- **自动更新**：skipWaiting + clientsClaim

#### 3. 离线页面

- **功能**：显示离线状态、重试连接、返回首页
- **网络监听**：自动检测网络恢复并刷新
- **样式**：品牌主题，暗色模式适配

#### 4. PWA 组件

- **PwaUpdatePrompt**：Service Worker 更新提示，支持立即更新/稍后
- **PwaInstallPrompt**：安装提示，引导用户添加到主屏幕

#### 5. 安全约束

- **不缓存私人资产**：排除私人页面和敏感 API
- **不伪交易**：离线页面和 PWA 组件不包含交易功能
- **API 缓存排除**：敏感端点（member/order/payment/withdraw）不缓存

### 验证命令

```bash
cd /e/逆向/1/src/h5 && node verify-e03-pwa.cjs
```

### 退出码

```
0
```

### 自验状态

- **self_status**: PASS
- **independent_status**: PENDING（待Codex独立复审）

---

## E04 多站点/隔离/自动语言与手动覆盖、地区服务本地适配/fallback

### 验收标准

1. 多站点配置完整（至少3个站点）
2. 站点隔离（不同站点不同配置）
3. 自动语言检测
4. 手动语言覆盖
5. 地区服务本地适配
6. Fallback 机制
7. main.js 集成
8. 组件存在（SiteSelector、LocaleOverride）
9. 国际化键完整

### 实现文件

| 文件 | 说明 |
|------|------|
| `src/h5/src/utils/sites.js` | 多站点配置模块（SITES、getCurrentSite、setCurrentSite、getSiteLocales等） |
| `src/h5/src/utils/region-adapter.js` | 地区服务适配模块（REGION_CONFIG、detectRegion、getRegionWithFallback等） |
| `src/h5/src/components/SiteSelector.vue` | 站点选择组件 |
| `src/h5/src/components/LocaleOverride.vue` | 语言覆盖组件 |
| `src/h5/src/main.js` | 集成initSite()和initRegionAdapter() |
| `src/h5/scripts/add-e04-i18n.cjs` | E04 国际化脚本 |
| `src/h5/verify-e04-multi-site.cjs` | E04 验证脚本 |

### 验证结果

```
========== E04 多站点与地区适配验证 ==========

✅ sites.js 文件存在
✅ sites.js 包含 SITES 配置
✅ 至少配置3个站点
✅ 每个站点包含 id 和 name
✅ 每个站点包含 locales 和 currencies
✅ 每个站点包含 defaultLocale 和 defaultCurrency
✅ 每个站点包含 timezone
✅ 每个站点包含 features 配置
✅ 每个站点包含 compliance 配置
✅ 不同站点有不同的默认语言
✅ 不同站点有不同的默认币种
✅ 不同站点有不同的时区
✅ sites.js 包含 detectRegionSite 函数
✅ detectRegionSite 根据浏览器语言检测
✅ sites.js 包含 setCurrentSite 函数
✅ sites.js 包含 getCurrentSite 函数
✅ sites.js 包含 getSiteLocales 函数
✅ sites.js 包含 getSiteDefaultLocale 函数
✅ region-adapter.js 文件存在
✅ region-adapter.js 包含 REGION_CONFIG
✅ REGION_CONFIG 包含多个地区
✅ 每个地区包含 locales 和 currencies
✅ 每个地区包含 paymentMethods 和 withdrawMethods
✅ 每个地区包含 authMethods
✅ 每个地区包含 requiresRealName 和 minAge
✅ region-adapter.js 包含 getRegionWithFallback 函数
✅ getRegionWithFallback 返回 DEFAULT 配置
✅ region-adapter.js 包含 adaptLocaleForRegion 函数
✅ region-adapter.js 包含 adaptCurrencyForRegion 函数
✅ region-adapter.js 包含 detectRegion 函数
✅ main.js 导入 sites.js
✅ main.js 导入 region-adapter.js
✅ main.js 调用 initSite()
✅ main.js 调用 initRegionAdapter()
✅ SiteSelector.vue 存在
✅ LocaleOverride.vue 存在
✅ SiteSelector.vue 使用 van-action-sheet
✅ LocaleOverride.vue 使用 van-action-sheet
✅ SiteSelector.vue 调用 setCurrentSite
✅ LocaleOverride.vue 调用 setLocale
✅ main.js 注册 SiteSelector 组件
✅ main.js 注册 LocaleOverride 组件
✅ zh-CN.json 包含 site 键
✅ en-US.json 包含 site 键
✅ zh-CN.json 包含 locale 键
✅ zh-CN.json 包含 region 键
✅ 所有 locale 文件都包含 E04 键
✅ sites.js 包含 isFeatureAvailable 函数
✅ sites.js 包含 isRegionRestricted 函数
✅ sites.js 包含 getSiteCompliance 函数
✅ sites.js 包含 initSite 函数
✅ region-adapter.js 包含 initRegionAdapter 函数

========== 结果: 52/52 通过 ==========
```

### 功能详情

#### 1. 多站点配置

| 站点 | ID | 默认语言 | 默认币种 | 时区 |
|------|----|---------|---------|------|
| 中国站 | default | zh-CN | CNY | Asia/Shanghai |
| 海外站 | overseas | en-US | USD | UTC |
| 拉美站 | latam | es-419 | MXN | America/Mexico_City |

#### 2. 站点隔离

- 每个站点独立的语言列表、币种列表、时区
- 每个站点独立的支付/提现/认证方式
- 每个站点独立的合规配置（最低年龄、限制地区）

#### 3. 自动语言检测

- 根据浏览器 `navigator.language` 自动检测地区
- 推荐匹配的站点

#### 4. 手动语言覆盖

- `SiteSelector` 组件：手动切换站点
- `LocaleOverride` 组件：手动覆盖语言
- 站点切换后自动刷新页面应用新配置

#### 5. 地区服务适配

- 8个地区配置：CN、US、MX、BR、JP、KR、AE、EU + DEFAULT
- 每个地区独立的支付方式、提现方式、认证方式
- 每个地区独立的合规要求（实名认证、最低年龄）

#### 6. Fallback 机制

- `getRegionWithFallback`：地区配置不存在时返回 DEFAULT
- `adaptLocaleForRegion`：语言不适配时返回地区默认语言
- `adaptCurrencyForRegion`：币种不适配时返回地区默认币种

### 验证命令

```bash
cd /e/逆向/1/src/h5 && node verify-e04-multi-site.cjs
```

### 退出码

```
0
```

### 自验状态

- **self_status**: PASS
- **independent_status**: PENDING（待Codex独立复审）

---

## 阶段G进度

| 扩展项 | 状态 | 验证结果 |
|--------|------|----------|
| E01 扩展locale | ✅ 完成 | 51/51 通过 |
| E02 暗色模式及动画 | ✅ 完成 | 54/54 通过 |
| E03 PWA | ✅ 完成 | 45/45 通过 |
| E04 多站点 | ✅ 完成 | 52/52 通过 |
| E05 MySQL迁移 | ✅ 完成 | 121/121 通过 |

---

*本文件由R6任务自动生成，记录E01-E05扩展功能的完整证据。*
*独立验收仅由Codex执行，自验结果不作为PASS依据。*
