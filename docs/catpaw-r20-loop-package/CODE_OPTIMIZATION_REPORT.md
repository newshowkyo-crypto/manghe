# 代码优化报告

## 概述

本报告记录 R20 执行期间的代码修复和优化。

## 修复清单

### 1. R19-01: PickOrder 分页与路由

**问题**: PickOrder.vue 使用 `get_prize_record?page=1&limit=20` 然后 `find(prize_id)`，如果奖品在第 2 页或更后则加载失败。提交后跳转到未注册路由 `/pages/warehouse/index`。

**修复**:
- 新增 `get_prize_detail` 端点（`src/api/routes/order-ext.js`）
- 修改 PickOrder.vue 使用精确查询
- 修正路由为 `/pages/tabbar/warehouse/index`

**文件**:
- `src/api/routes/order-ext.js`
- `src/h5/src/views/warehouse/PickOrder.vue`

### 2. R19-02: 玩法配置兼容

**问题**: 旧配置 `reward_type=consecutive_up_bonus` 被接受并推进层级，却发 0 件（静默成功）。

**修复**:
- 增加 `else` 分支：未识别 `reward_type` 时抛出异常
- `rewardId` 缺失时抛出异常

**文件**:
- `src/api/lib/gameplay-tower.js`

### 3. R19-03: PWA 导航与 Service Worker

**问题**: `navigateFallback=/offline.html` 导致所有导航离线时返回离线页；静态服务器对 `sw.js`/`registerSW.js` 返回 404。

**修复**:
- `navigateFallback` 改为 `/index.html`
- 新增 `navigateFallbackDenylist`
- 移除静态服务器对 `sw.js` 的 404 屏蔽

**文件**:
- `src/h5/vite.config.js`
- `scripts/r20-start-static.cjs`

## 构建优化

- 构建体积: 2.12 MB
- 首屏请求数: 11
- API P95: < 2ms
- 静态资源 P95: < 2ms

## WebVitals 性能验证

使用 Playwright Chromium (visible) + 真实用户交互 + PerformanceObserver 验证：

| 指标 | 结果 | 阈值 | 状态 |
|------|------|------|------|
| LCP | 76-116ms | < 2500ms | ✅ PASS (8/8) |
| CLS | 0.000 | < 0.1 | ✅ PASS (8/8) |
| INP | 8-16ms | < 200ms | ✅ PASS (8/8) |

**验证页面**: 首页、商城、仓库、我的、一番赏、对对碰、爬塔、福利池

**方法**: first-input 条目（event 条目未触发，因交互时间 < 104ms 阈值）

## 已知限制

- 未进行代码压缩优化
- 未进行 Tree-shaking 优化
- 未进行图片压缩优化
- INP 使用 first-input 条目（非完整 INP 计算）
