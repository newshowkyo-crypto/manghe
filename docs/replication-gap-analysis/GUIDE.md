# 复刻补全指导文件

## 1. 代码规范

### 后端

- 框架：Express 5 + better-sqlite3
- 路由：`/api/<controller>/<action>`
- 认证：JWT + authMiddleware
- 权限：RBAC（auth_group.rules）
- 金额：最小货币单位整数（lib/money.js）
- 幂等：request_id + body_hash
- 审计：admin_log 表

### 前端

- 框架：Vue 3 + Vite + Vant
- 路由：Vue Router
- 状态：Pinia
- 国际化：vue-i18n（9 语言）
- PWA：Workbox

### Admin

- 框架：Vue 3 + Vite + Element Plus
- 路由：Vue Router
- 权限：RBAC（resourcePermission）

## 2. 数据库规范

- 主库：`database/v6max.db`
- 迁移：`migrate-v2.js`
- 幂等表：`funds_idempotency`
- 审计表：`admin_log`
- 版本表：`schema_version`

## 3. 测试规范

- 单元测试：`src/api/tests/`
- 隔离库：每个测试独立 DB 文件
- 断言：正常/失败/竞争/幂等/回滚/重启

## 4. 部署规范

- 开发：`npm run dev`
- 构建：`npm run build`
- 测试：`npm test`
- 端口：config/ports.json

## 5. 文档规范

- 规划：`docs/replication-gap-analysis/PLAN.md`
- 指导：本文件
- 约束：`CONSTRAINTS.md`
- 任务：`TASKS.md`
- 历程：`HISTORY.md`
