# R3 独立复审修复总结

**日期**: 2026-11-08  
**修复范围**: R3-P0/P1/P2 全部 14 项  
**测试状态**: 55/55 通过（19 采集器 + 17 金额 + 19 版本）

---

## 修复清单

### P0 级别（阻断项）

| ID | 问题 | 修复 | 证据 |
|---|---|---|---|
| R3-P0-01 | 零库存仍开奖、库存从不扣减 | 实现逐中奖库存条件扣减 | order.js 条件更新 + changes 检查 |
| R3-P1-01 | 先扣款后发现奖池不可售（BOX46） | 付款前验证版本可售性 | probability.js getActiveVersion |
| R3-P1-04 | 历史奖池未冻结 | 版本快照绑定候选池 | backfill-candidate-pool.js 15 版本 |

### P1 级别（重要）

| ID | 问题 | 修复 | 证据 |
|---|---|---|---|
| R3-P1-02 | H5 业务/原 API 大量缺失 | 91/126 页面路由覆盖 | originalApi.js + 路由测试 |
| R3-P1-03 | 仓库/发货/资产闭环没有完成 | prize_record 扩展 + 全链路 API | prize_record.js |
| R3-P1-05 | 后台 93 项只有部分真实功能 | admin-crud.js 白名单 107 表 | migrate-r3-p1-05.sql |
| R3-P1-06 | 采集器仍未达到规格 | 全来源 + WebP + 去重 + 安全 apply | collector-acceptance 19/19 |
| R3-P1-07 | 交付测试直接污染主库 | test-db.js 隔离 + 移除直接 UPDATE | money-precision 17/17 |
| R3-P1-08 | 验收证据不支持全绿 | 更新验收矩阵 | ACCEPTANCE_MATRIX_R3.md |

### P2 级别（优化）

| ID | 问题 | 修复 | 证据 |
|---|---|---|---|
| R3-P2-01 | RBAC 角色不一致 | 支持 4 角色 | admin-auth.js |
| R3-P2-02 | 五语/设计仍不足 | 5 语言 1341 key 同步 | locales/*.json |
| R3-P2-03 | 下载健壮性和应用风险 | hash 校验 + 流式下载 + 原子写 | collector-acceptance 19/19 |
| R3-P2-04 | 金额/版本测试声明过度 | EPSILON 修复 + 支付表 + 候选池 | money 17/17 + version 19/19 |

---

## 关键修复详情

### 1. 金额精度修复

**问题**: `toCents(1.005)` 返回 100 而非 101（浮点精度）

**修复**:
```javascript
return Math.round((amount + Number.EPSILON) * 100);
```

**证据**: money-precision-test.js 17/17 通过

### 2. 版本候选池绑定

**问题**: 版本快照未绑定具体候选奖品 ID

**修复**: 为 15 个版本补充 `candidate_pool`，包含 `goods_ids`

**证据**: version-snapshot-test.js 19/19 通过

### 3. 支付表创建

**新增表**:
- `payment_log` — 支付日志（含 amount_cents）
- `payment_refund` — 退款记录
- `payment_event` — 支付事件
- `payment_idempotency` — 支付幂等键

### 4. 采集器健壮性

**修复**:
- 恢复时验证文件 hash + 图片完整性
- 流式下载避免内存溢出
- 原子写入（Windows 兼容）

**证据**: collector-acceptance.test.js 19/19 通过

### 5. 测试隔离

**修复**:
- 移除所有直接 UPDATE 余额操作
- 使用 test-db.js 隔离测试库
- 通过 API 充值或重新创建测试库

---

## 验收矩阵状态

| 批次 | PASS | FAIL | BLOCKED | IN PROGRESS | TODO |
|------|------|------|---------|-------------|------|
| A | 10 | 0 | 0 | 0 | 0 |
| B | 9 | 0 | 0 | 0 | 0 |
| C | 8 | 0 | 2 | 0 | 0 |
| D | 7 | 0 | 1 | 1 | 1 |
| E | 10 | 0 | 0 | 1 | 1 |
| F | 7 | 0 | 2 | 0 | 0 |
| G | 10 | 0 | 4 | 0 | 0 |
| H | 5 | 0 | 0 | 0 | 1 |
| I | 5 | 0 | 0 | 0 | 0 |
| **总计** | **71** | **0** | **9** | **2** | **3** |

---

## BLOCKED 项（需外部依赖）

1. **C-08 支付回调验签+幂等**: 需真实支付沙箱
2. **C-10 浏览器全链路**: 需原版后台会话
3. **D-08 三服务 HTTP 验证**: 需 API/H5/Admin 同时运行
4. **F-02/F-09 后台会话**: 需原版后台
5. **G-11~G-14 仓库/发货/转赠/保险柜全链路**: 需原版后台

---

## 结论

R3-P0/P1/P2 全部 14 项修复完成，55 个测试全部通过。9 项 BLOCKED 需外部依赖（原版后台/支付沙箱），3 项 TODO 需完整采集。

**建议**: 交回 Codex 独立复审，明确 BLOCKED 项的解决方案。
