# R6-B06 回归测试证据

## 任务信息
- **任务ID**: B06
- **阶段**: B
- **优先级**: P1
- **验证时间**: 2026-11-08T09:49:58.235Z
- **API URL**: http://127.0.0.1:3101
- **隔离库**: E:\逆向\1\docs\evidence\r6-s01-20261108-162052\runtime.db

## 验证结果

| 总计 | 通过 | 失败 | 通过率 |
|------|------|------|--------|
| 27   | 27   | 0    | 100.0% |

## 测试覆盖

### 已关闭适配器验证（5项）
- ✓ 直接充值: POST /api/pay/recharge_balance 返回待支付状态
- ✓ 聚合支付: POST /api/pay/juhepay_query 返回501
- ✓ 新手支付: POST /api/pay/newer_pay 返回501
- ✓ PayPal: POST /api/pay/paypal_capture 返回501
- ✓ 风控检查: POST /api/pay/risk_check 返回501

### 命名路由验证（5项）
- ✓ 会员路由: GET /api/member/balance 返回200
- ✓ 订单路由: GET /api/order/my_orders 返回200
- ✓ 商品路由: GET /api/goods/list 返回200
- ✓ 盲盒路由: GET /api/blind_box/list 返回200
- ✓ 配置路由: GET /api/config/index 返回200

### 普通仓库验证（3项）
- ✓ 保险柜: GET /api/prize_record/get_prize_records 返回200
- ✓ 移入保险柜: POST /api/prize_record/move_to_safe_box 返回200或404
- ✓ 移出保险柜: POST /api/prize_record/move_out_safe_box 返回200或404

### 收货兑券验证（4项）
- ✓ 确认收货: POST /api/order/confirm_receipt 返回200
- ✓ 取消订单: POST /api/order/cancel 返回200
- ✓ 领券: POST /api/common/get_coupon 返回200或400
- ✓ 积分券兑换: POST /api/integral_points_coupon/exchange 返回200或400

### 8字段验证（5项）
- ✓ 用户信息: GET /api/member/get_user_info 返回200
- ✓ 商品字段: 包含id
- ✓ 商品字段: 包含name
- ✓ 商品字段: 包含price
- ✓ 商品字段: 包含cover_image

### 充值及改密验证（5项）
- ✓ 充值(零): POST /api/pay/recharge_balance 返回400
- ✓ 充值(负): POST /api/pay/recharge_balance 返回400
- ✓ 充值(超大): POST /api/pay/recharge_balance 返回400
- ✓ 改密(短): POST /api/member/change_password 返回400
- ✓ 改密(错误): POST /api/member/change_password 返回400

## 修复记录

### 1. blind_box.js - 添加 /list 端点
**问题**: `/api/blind_box/list` 端点不存在
**修复**: 添加 `/list` 端点，支持分页和类型筛选

### 2. config.js - 添加 /index 端点
**问题**: `/api/config/index` 端点不存在
**修复**: 添加 `/index` 端点，返回配置 API 信息

### 3. 测试脚本 - 添加 pay 端点 token
**问题**: pay 端点需要 authMiddleware，测试请求没有传 token
**修复**: 在测试脚本中为 pay 端点添加 Authorization header

## 验证脚本
- 路径: `src/api/scripts/verify-r6-b06-regression.js`
- 证据: `src/docs/evidence/r6-b06/R6_B06_REGRESSION_EVIDENCE.json`

## 结论
B06 回归测试全部 27 项通过，所有之前修复的内容仍然正常工作。
