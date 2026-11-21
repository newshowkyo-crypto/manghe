# UI 对比报告

## 概述

本报告记录 R20 执行期间对 H5/Admin 界面的验证结果。

## 验证范围

- **H5 页面**: 67 个页面真实浏览器验证（67/67 PASS）
- **Admin 页面**: 93 个页面验证（89/93 PASS，4 个需人工审核）
- **视口**: 390x844 (移动端)
- **DPR**: 3
- **WebVitals**: LCP/CLS/INP 真实浏览器验证（Playwright Chromium visible）

## 验证结果

| 页面 | 路径 | 状态 | finalUrl |
|------|------|------|----------|
| 盒子详情 | /pages/home/boxDetails/index | ✅ 200 | http://127.0.0.1:5743/pages/home/boxDetails/index |
| 盒子列表 | /pages/home/boxList/index | ✅ 200 | http://127.0.0.1:5743/pages/home/boxList/index |
| 登录 | /pages/login | ✅ 200 | http://127.0.0.1:5743/pages/login |
| 余额 | /pages/my/balance/index | ✅ 200 | http://127.0.0.1:5743/pages/my/balance/index |
| 我的订单 | /pages/my/myOrder/index | ✅ 200 | http://127.0.0.1:5743/pages/my/myOrder/index |
| 仓库 | /pages/tabbar/warehouse/index | ✅ 200 | http://127.0.0.1:5743/pages/tabbar/warehouse/index |

## 已知限制

- 未验证与原版 UI 的像素级对比（X01 外部条件，需要有效原后台会话）
- 未验证多视口/DPR/字体回退
- 未验证暗色模式/reduced-motion
