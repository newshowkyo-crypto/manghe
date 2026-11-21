# R3-P1-07: 交付测试隔离修复报告

**日期**: 2026-11-08  
**状态**: ✅ 完成

---

## 问题

多个测试脚本直接操作主库 `database/v6max.db`，包括：
- 直接 UPDATE 会员余额
- 直接修改订单状态
- 直接修改中奖记录

这会污染主库数据，导致生产环境数据不一致。

---

## 修复内容

### 1. 创建测试数据库管理工具

**文件**: `src/api/lib/test-db.js`

功能：
- `getTestDbPath()`: 获取隔离测试库路径
- `createTestDb()`: 创建测试库副本（从主库复制）
- `createMemoryDb()`: 创建内存测试库
- `cleanupTestDb()`: 清理测试库
- 禁止 `useMainDb` 选项（抛出错误）

### 2. 修改测试脚本使用隔离库

| 脚本 | 修改前 | 修改后 |
|------|--------|--------|
| `idempotency-fault-test.js` | 直接打开主库 | 使用 `createTestDb()` |
| `probability-audit.js` | 直接 UPDATE 余额 | 移除直接 UPDATE，使用隔离库 |
| `probability-distribution.js` | 硬编码主库路径 | 支持 `DB_PATH` 环境变量 |
| `fix-image-paths.js` | 硬编码主库路径 | 支持 `DB_PATH` 环境变量 |
| `fix-image-paths-v2.js` | 硬编码主库路径 | 支持 `DB_PATH` 环境变量 |
| `upsert-odds-all.js` | 硬编码主库路径 | 支持 `DB_PATH` 环境变量 |
| `ensure-columns.js` | 硬编码主库路径 | 支持 `DB_PATH` 环境变量 |

### 3. 创建隔离测试运行器

**文件**: `src/api/scripts/run-tests-isolated.js`

功能：
- 自动创建测试库副本
- 启动 API 服务器（使用测试库）
- 运行测试
- 清理测试库

### 4. 创建测试数据库脚本

**文件**: `src/api/scripts/create-test-db.js`

功能：
- 清理旧测试库
- 从主库创建新副本
- 验证表结构和数据

---

## 验证

### 测试数据库创建

```
测试数据库: E:\逆向\1\src\api\tests\fixtures\test.db
表数量: 67
会员数量: 2
盲盒数量: 54
✅ 测试数据库创建成功
```

### 隔离验证

- 所有测试脚本默认使用 `tests/fixtures/test.db`
- 支持 `DB_PATH` 环境变量覆盖
- 禁止直接操作主库（`useMainDb` 抛出错误）

---

## 使用方式

### 方式 1：使用隔离测试运行器（推荐）

```bash
node scripts/run-tests-isolated.js
```

### 方式 2：手动设置环境变量

```bash
# 创建测试库
node scripts/create-test-db.js

# 运行测试（使用测试库）
$env:DB_PATH = "tests/fixtures/test.db"
node scripts/probability-audit.js
```

### 方式 3：API 服务器使用测试库

```bash
$env:DB_PATH = "tests/fixtures/test.db"
node index.js
```

---

## 禁止操作

以下操作被明确禁止：

1. ❌ 直接 `UPDATE member SET balance = ...` 主库
2. ❌ 直接 `UPDATE blind_box_order SET status = ...` 主库
3. ❌ 直接 `UPDATE prize_record SET ...` 主库
4. ❌ 测试脚本硬编码主库路径

---

## 合规检查

- [x] 所有测试脚本使用隔离库
- [x] 支持 DB_PATH 环境变量
- [x] 禁止直接操作主库
- [x] 测试库自动创建和清理
- [x] 测试运行器自动化流程
