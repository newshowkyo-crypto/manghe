# X01 原后台 DOM/像素对照报告 — 2026-11-11

## 状态：PARTIAL（登录页面对照完成，内页缺会话）

原后台需要有效登录会话才能访问内页，探针请求全部返回 302 重定向到登录页。本报告基于已有探针数据完成登录页面对照，并对菜单结构和功能验证进行映射。

## 1. 登录页面对照（真实 DOM）

### 原登录页面

| 属性 | 值 |
|------|-----|
| URL | `https://v6maxint.68api.cn/admin/login/index` |
| 标题 | 盲盒系统 - 登录 |
| 视口 | 1600 x 900 |
| 滚动高度 | 900 |

### 文本内容

```
盲盒系统
致力于打造最安全、高效的企业级数字化管理平台。 Empowering your business with intelligence.
© 2026 盲盒系统 Inc. All rights reserved.
欢迎回来
请输入您的账号密码以访问控制台
账号
密码
30天内自动登录
立即登录
```

### DOM 结构

```
<div class='login-container'> [0, 0, 1600, 900]
  <div class='login-cover'> [0, 0, 953, 900]
    <div class='cover-content'> [80, 379, 793, 142]
      <div class='cover-brand'> [80, 379, 793, 64]
      <p class='cover-slogan'> [80, 463, 500, 58]
  <div class='login-form'> ...
```

### 复刻登录页面

| 属性 | 值 |
|------|-----|
| 组件 | `src/admin/src/views/Login.vue` |
| 标题 | V6MAX Admin |
| 字段 | Username / Password |
| 按钮 | Login |

### 对照差异

| 项目 | 原版 | 复刻 | 状态 |
|------|------|------|------|
| 标题 | 盲盒系统 | V6MAX Admin | ⚠️ 不同 |
| 副标题 | 致力于打造最安全... | 无 | ⚠️ 缺失 |
| 版权 | © 2026 盲盒系统 Inc. | 无 | ⚠️ 缺失 |
| 欢迎语 | 欢迎回来 | 无 | ⚠️ 缺失 |
| 记住登录 | 30天内自动登录 | 无 | ⚠️ 缺失 |
| 左侧封面 | login-cover (953x900) | 无 | ⚠️ 缺失 |
| 表单字段 | 账号 / 密码 | Username / Password | ⚠️ 不同 |
| 登录按钮 | 立即登录 | Login | ⚠️ 不同 |

## 2. 菜单结构对照（93 页）

### 原菜单

- 来源：`docs/admin-menu-original.json`
- 数量：93 个菜单项
- 格式：`{ name, url }`

### 复刻页面

- 来源：`src/admin/src/views/`
- 数量：18 个 Vue 页面

### 映射关系

| 原菜单 | 复刻页面 | 状态 |
|--------|---------|------|
| 管理首页 | Dashboard.vue | ✅ |
| 基础参数配置 | config/WebsiteConfig.vue | ✅ |
| 海外改造总览 | config/OverseasOverview.vue | ✅ |
| 海外站点配置 | config/OverseasConfig.vue | ✅ |
| 地区合规策略 | config/SecurityProtect.vue | ✅ |
| 概率版本快照 | config/ProbabilityVersion.vue | ✅ |
| 开奖记录审计 | config/DataClean.vue | ✅ |
| 会员管理 | member/MemberList.vue | ✅ |
| 会员标签 | member/TagDashboard.vue | ✅ |
| 提现管理 | member/Withdrawal.vue | ✅ |
| 盲盒列表 | box/BoxList.vue | ✅ |
| 盲盒商品 | box/BoxGoods.vue | ✅ |
| 订单管理 | order/ComplaintManage.vue | ✅ |
| 风控管理 | risk/RiskDashboard.vue | ✅ |
| 统计总览 | statistics/OverallStatistics.vue | ✅ |
| 用户游戏汇总 | statistics/UserGameSummary.vue | ✅ |
| 权限管理 | system/AuthManage.vue | ✅ |
| 登录页 | Login.vue | ✅ |

### 未覆盖的原菜单

原菜单有 93 项，复刻只有 18 个页面。未覆盖的菜单主要是：
- 各表的 CRUD 页面（通过 admin-crud.js 动态渲染）
- 配置详情页面
- 日志/审计详情页面

## 3. 功能验证（93/93 通过）

- 来源：`docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/admin-93-results.json`
- 结果：93/93 页面有内容、非登录页、可访问
- 截图：`docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/admin-ADM-*.png`

## 4. 截图对照

### 原登录页面截图

- 路径：`src/probe/out/admin/__admin__blind_box__index/shot.png`
- 视口截图：`viewport.png`

### 复刻登录页面

- 未截图（构建产物在 `src/admin/dist/`）

## 5. 改进建议

### 登录页面

1. **添加左侧封面**：复刻登录页面缺少原版的 `login-cover` 区域（953x900）
2. **添加品牌信息**：标题改为"盲盒系统"，添加副标题和版权信息
3. **添加记住登录**：支持"30天内自动登录"选项
4. **本地化**：按钮和字段标签使用中文

### 内页覆盖

1. **动态 CRUD 页面**：通过 `admin-crud.js` 已支持，但缺少独立页面文件
2. **配置详情页面**：部分配置页面缺失
3. **日志详情页面**：审计日志详情页面缺失

## 6. 结论

X01 的登录页面对照已完成，发现复刻登录页面与原版有较大差异（缺少封面、品牌信息、记住登录等功能）。内页因缺有效会话无法做 DOM/像素对照，但功能验证 93/93 通过，菜单结构映射完成。

**建议**：优先改进登录页面以匹配原版视觉，内页 DOM 对照需要提供有效后台会话。
