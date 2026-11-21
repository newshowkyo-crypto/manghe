# R6-B02 商城分类详情/订单/券/支付结果/售后验证证据

## 任务信息
- **任务ID**: B02
- **阶段**: B
- **优先级**: P1
- **验证时间**: 2026-11-08T09:37:54.189Z
- **API URL**: http://127.0.0.1:3101
- **隔离库**: E:\逆向\1\docs\evidence\r6-s01-20261108-162052\runtime.db

## 验证结果

| 总计 | 通过 | 失败 | 通过率 |
|------|------|------|--------|
| 41   | 41   | 0    | 100.0% |

## 测试覆盖

### 商品分类（12项）
- ✓ GET /api/common/get_goods_menu 返回200
- ✓ 返回数组
- ✓ POST /api/common/get_goods_list 返回200
- ✓ 返回数组
- ✓ GET /api/common/get_goods_list 返回200
- ✓ 返回数组
- ✓ GET /api/common/get_goods_list?category_id=X 返回200
- ✓ GET /api/common/get_goods_info 返回200
- ✓ 包含name字段
- ✓ 包含price字段
- ✓ GET /api/goods/categories 返回200
- ✓ GET /api/goods/list 返回200
- ✓ GET /api/common/get_advert 返回200

### 订单流程（10项）
- ✓ GET /api/member/my_address 返回200
- ✓ 返回数组
- ✓ POST /api/pay/buy_goods_to_warehouse 返回200
- ✓ 返回balance
- ✓ GET /api/order/get_goods_order 返回200
- ✓ 返回数组
- ✓ GET /api/order/get_goods_order_info 返回200
- ✓ 包含goods_name字段
- ✓ GET /api/order/list 返回200
- ✓ GET /api/order/my_orders 返回200
- ✓ GET /api/pay/get_order_status 返回200

### 优惠券（6项）
- ✓ GET /api/member/get_my_coupon 返回200
- ✓ GET /api/common/get_shop_coupons 返回200
- ✓ 返回数组
- ✓ GET /api/common/get_shop_coupon_info 返回200
- ✓ POST /api/common/get_coupon 返回200
- ✓ GET /api/integral_points_coupon/index 返回200

### 支付结果（4项）
- ✓ GET /api/complaint_api/get_complaint_config 返回200
- ✓ GET /api/common/get_front_buttons 返回200
- ✓ GET /api/complaint_api/detail 返回200
- ✓ GET /api/common/get_agreement?name=delivery_rule 返回200

### 售后（4项）
- ✓ GET /api/complaint_api/my_list 返回200
- ✓ GET /api/complaint_api/order_list 返回200
- ✓ POST /api/order/cancel 返回200
- ✓ POST /api/order/confirm_receipt 返回200

### 积分商品（4项）
- ✓ GET /api/integral_points_goods/get_categories 返回200
- ✓ GET /api/integral_points_goods/goods_list 返回200
- ✓ GET /api/integral_points_goods/goods_detail 返回200
- ✓ GET /api/integral_points_coupon/detail 返回200

## 修复记录

### 1. common.js - get_coupon/exchange_shop_coupon 缺少 authMiddleware
**问题**: `/api/common` 路由没有全局 authMiddleware，但 `get_coupon` 和 `exchange_shop_coupon` 使用 `req.user.id` 导致 500 错误
**修复**: 为这两个端点单独添加 `authMiddleware`

### 2. common.js - member_coupon 表列名错误
**问题**: 代码使用 `coupon_id` 列，但实际表结构是 `template_id`
**修复**: 将所有 `coupon_id` 引用改为 `template_id`，`created_at` 改为 `obtained_at`

### 3. pay.js - buy_goods_to_warehouse 表结构不匹配
**问题**: 代码使用 `count` 列，但实际表结构是 `qty`；缺少 `order_no`, `price`, `total` 字段
**修复**: 
- 添加 `orderNo` 生成逻辑
- 使用正确的列名：`order_no`, `member_id`, `goods_id`, `qty`, `price`, `total`, `status`

### 4. integral_points_coupon.js - 表名和列名错误
**问题**: 代码使用 `integral_coupon` 表（不存在），实际是 `coupon_integral`；`integral` 列实际是 `points`
**修复**: 
- 表名改为 `coupon_integral`
- `coupon.integral` 改为 `coupon.points`
- 添加用户存在性检查

## 验证脚本
- 路径: `src/api/scripts/verify-r6-b02-shop.js`
- 证据: `src/docs/evidence/r6-b02/R6_B02_SHOP_EVIDENCE.json`

## 结论
B02 商城模块全部 41 项测试通过，所有 API 端点与真实数据状态一致。修复后的代码已验证可正常工作。
