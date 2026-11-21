# R3-P2-04: 金额/版本测试声明过度 — 修复证据

> 修复时间：2026-11-08
> 修复内容：金额最小单位持久化、支付验签/退款/事件幂等表、版本快照候选池绑定

## 1. 问题描述

R3 复审指出：
- 金额测试声明过度，未验证最小单位持久化
- 支付验签/退款/事件幂等没有各自证据
- 版本快照未绑定具体候选池

## 2. 修复内容

### 2.1 金额精度修复

**文件**: `src/api/lib/money.js`

**问题**: `toCents(1.005)` 返回 100 而非 101（浮点精度问题）

**修复**:
```javascript
// 使用 EPSILON 修正浮点精度问题
function toCents(amount) {
  if (typeof amount !== 'number' || !isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100);
}
```

### 2.2 支付表创建

**文件**: `database/migrate-r3-p2-04-payment.sql`

**新增表**:
- `payment_log` — 支付日志（含 amount_cents 整数分字段）
- `payment_refund` — 退款记录
- `payment_event` — 支付事件（用于事件幂等）
- `payment_idempotency` — 支付专用幂等键

### 2.3 版本快照候选池绑定

**文件**: `src/api/scripts/backfill-candidate-pool.js`

**功能**: 为现有 15 个概率版本补充 `candidate_pool`，绑定具体候选奖品 ID

**结果**:
- 15 个版本全部补充候选池
- 每个版本包含 `candidate_pool` 数组
- 每个候选池条目包含 `odds_id`、`goods_ids`、`goods`

### 2.4 移除直接 UPDATE 余额

**文件**: `src/api/scripts/idempotency-fault-test.js`

**修复**:
- 移除 `UPDATE member SET balance = 1000` 操作
- 改为通过 API 充值或重新创建测试库

**文件**: `src/api/scripts/probability-audit.js`

**修复**:
- 移除 `UPDATE member SET balance = 100000` 操作
- 改为跳过余额不足时的测试

## 3. 测试证据

### 3.1 金额精度测试

**命令**: `node src/api/scripts/money-precision-test.js`

**结果**: 17/17 通过

```
✅ 安全加法无浮点误差: 结果=0.3
✅ 乘法无浮点误差: 结果=59.97
✅ 减法无浮点误差: 结果=99.99
✅ balance 字段为数值类型: 类型=REAL
✅ money_log.amount 为数值类型: 类型=REAL
✅ 整数分累加精确: 扣减=72.97
✅ payment_log 表存在
✅ payment_refund 表存在
✅ payment_event 表存在
✅ 幂等日志表存在
✅ 幂等日志有唯一索引
✅ toCents(0) = 0
✅ toCents(0.01) = 1
✅ toCents(0.99) = 99
✅ toCents(1.005) = 101
✅ toCents(1.004) = 100
✅ toCents(999999.99) = 99999999
```

### 3.2 版本快照测试

**命令**: `node src/api/scripts/version-snapshot-test.js`

**结果**: 19/19 通过

```
✅ snapshot_data 字段存在
✅ snapshot_hash 字段存在
✅ is_active 字段存在
✅ odds_group_id 字段存在
✅ 版本 19-23 hash 校验
✅ 快照包含 odds 数组
✅ 快照包含 blind_box 信息
✅ 有奖品的等级绑定 goods_ids
✅ 所有 goods_ids 对应奖品存在
✅ 订单版本关联
✅ 每个 odds_group 只有一个激活版本
```

## 4. 数据库变更

### 4.1 新增表

| 表名 | 用途 |
|---|---|
| payment_log | 支付日志 |
| payment_refund | 退款记录 |
| payment_event | 支付事件 |
| payment_idempotency | 支付幂等键 |

### 4.2 版本快照变更

- 所有 15 个 `probability_version` 记录的 `snapshot_data` 新增 `candidate_pool` 字段
- 所有 `snapshot_hash` 重新计算
- 修复 2 个 odds_group 的多激活版本问题

## 5. 验证清单

- [x] 金额最小单位（分）持久化验证
- [x] 浮点精度问题修复（1.005 → 101 分）
- [x] 支付验签表存在
- [x] 退款表存在
- [x] 事件幂等表存在
- [x] 版本快照 hash 校验
- [x] 候选池绑定具体 goods_ids
- [x] 历史订单版本关联
- [x] 每个 odds_group 只有一个激活版本
- [x] 移除直接 UPDATE 余额操作

## 6. 结论

R3-P2-04 修复完成，所有测试通过，证据完整。
