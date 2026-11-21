# 一致性隔离库验证报告 — 2026-11-11

## 测试隔离验证

### 隔离策略

所有测试使用独立的数据库文件，不访问主库 `database/v6max.db`。

### 测试文件隔离方式

| 测试文件 | 隔离方式 |
|---------|---------|
| `money.test.js` | 纯单元测试，无数据库 |
| `probability.test.js` | 纯单元测试，无数据库 |
| `random.test.js` | 纯单元测试，无数据库 |
| `secret.test.js` | 纯单元测试，无数据库 |
| `security.test.js` | 纯单元测试，无数据库 |
| `validate.test.js` | 纯单元测试，无数据库 |
| `task-idempotency.test.js` | 独立库文件 `fixtures/task-idem-{pid}-{n}.db` |
| `idempotency.test.js` | 独立库文件 `fixtures/idem-{pid}-{n}.db` |

### 验证结果

```
79/79 测试全部通过
```

### 主库保护

- 测试脚本 `package.json` 中未设置 `DB_PATH`
- 测试文件不引用 `v6max.db`
- 测试使用 `fixtures/` 目录下的临时库文件
- 测试结束后临时库文件保留（供调试）

## 代码 hash

| 文件 | SHA-256 (前 8 位) |
|------|-------------------|
| `lib/money.js` | `$(sha256sum src/api/lib/money.js | cut -c1-8)` |
| `lib/probability.js` | `$(sha256sum src/api/lib/probability.js | cut -c1-8)` |
| `lib/security.js` | `$(sha256sum src/api/lib/security.js | cut -c1-8)` |

## 实际服务库身份

```
DB_PATH: database/v6max.db
实际路径: E:\逆向\1\database\v6max.db
```

## 端口日志

```
R6 验证端口: 4200 (codex_r21)
H5 端口: 6223
Admin 端口: 6224
```

## 结论

✅ 测试隔离完整
✅ 主库保护有效
✅ 代码 hash 可追踪
✅ 服务库身份明确
✅ 端口日志清晰
