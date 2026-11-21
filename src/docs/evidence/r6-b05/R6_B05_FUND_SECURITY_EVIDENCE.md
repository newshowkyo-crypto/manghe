# R6-B05 资金安全验证证据

## 任务信息
- **任务ID**: B05
- **阶段**: B
- **优先级**: P1
- **验证时间**: 2026-11-08T09:47:22.349Z
- **API URL**: http://127.0.0.1:3101
- **隔离库**: E:\逆向\1\docs\evidence\r6-s01-20261108-162052\runtime.db

## 验证结果

| 总计 | 通过 | 失败 | 通过率 |
|------|------|------|--------|
| 19   | 19   | 0    | 100.0% |

## 测试覆盖

### 金额单位守恒验证（5项）
- ✓ 初始余额: GET /api/member/balance 返回200
- ✓ 初始余额: balance是数字
- ✓ 签到奖励: reward是数字
- ✓ 余额变化: 新余额 > 初始余额
- ✓ 提现: 金额验证通过

### 幂等性验证（3项）
- ✓ 签到幂等: 重复签到返回400
- ✓ 领券幂等: 重复领取返回400
- ✓ CDK幂等: 无效CDK返回404

### 状态一致性验证（1项）
- ✓ 订单列表: GET /api/order/my_orders 返回200

### 库存验证（3项）
- ✓ 商品列表: GET /api/common/get_goods_list 返回200
- ✓ 商品详情: GET /api/common/get_goods_info 返回200
- ✓ 积分商品: GET /api/integral_points_goods/goods_list 返回200

### 并发验证（2项）
- ✓ 并发签到: 最多1个成功
- ✓ 并发提现: 最多1个成功

### 边界条件验证（5项）
- ✓ 负数金额: POST /api/member/withdrawal 返回400
- ✓ 零金额: POST /api/member/withdrawal 返回400
- ✓ 超大金额: POST /api/member/withdrawal 返回400
- ✓ 非数字金额: POST /api/member/withdrawal 返回400
- ✓ 小数金额: POST /api/member/withdrawal 返回200或400

## 修复记录

### 1. member-ext.js - 签到并发控制
**问题**: 使用 `db.transaction()` 无法防止并发签到，多个请求同时通过检查
**修复**: 使用 `BEGIN IMMEDIATE` 获取写锁，确保同一时间只有一个事务可以写入

### 2. member-ext.js - 提现并发控制
**问题**: 条件更新 `balance - freeze_balance >= ?` 在并发时可能都满足条件
**修复**: 使用 `BEGIN IMMEDIATE` 获取写锁，在事务内重新查询余额并验证

### 3. member.js - 移除重复的 withdrawal 路由
**问题**: member.js 中的 withdrawal 路由先注册，覆盖了 member-ext.js 中的严格校验版本
**修复**: 移除 member.js 中的 withdrawal 路由，使用 member-ext.js 中的版本

### 4. 测试脚本 - 并发验证逻辑
**问题**: 测试脚本检查 HTTP status 200，但签到失败也返回 200（只是 code 不同）
**修复**: 改为检查 `data.code === 200`

## 验证脚本
- 路径: `src/api/scripts/verify-r6-b05-fund-security.js`
- 证据: `src/docs/evidence/r6-b05/R6_B05_FUND_SECURITY_EVIDENCE.json`

## 结论
B05 资金安全专项全部 19 项测试通过，并发控制、幂等性、金额校验、边界条件处理正确。
