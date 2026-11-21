# v6max 复刻系统操作说明

## 1. 系统概述

v6max 复刻系统是一个完整的盲盒商城全栈复刻，包含：

- **后端 API**：Express 5 + better-sqlite3（37 路由文件，296+ API）
- **H5 前端**：Vue 3 + Vite + Vant（86 页面，120 路由）
- **Admin 后台**：Vue 3 + Vite + Element Plus（20 视图，94 注册页面）
- **数据库**：SQLite（147 表）

## 2. 环境要求

| 组件 | 版本 |
|------|------|
| Node.js | 18+ |
| npm | 9+ |
| Python | 3.11+（仅用于脚本） |

## 3. 快速启动

### 3.1 安装依赖

```bash
# 后端
cd src/api
npm install

# H5 前端
cd src/h5
npm install

# Admin 后台
cd src/admin
npm install
```

### 3.2 配置环境变量

```bash
# 后端
cp src/api/.env.example src/api/.env
# 编辑 src/api/.env 设置 DB_PATH、JWT_SECRET、PORT 等
```

### 3.3 初始化数据库

```bash
cd src/api
node migrate-v2.js --execute --target=../../database/v6max.db
```

### 3.4 启动服务

```bash
# 后端（端口 3650）
cd src/api
DB_PATH=../../database/v6max.db PORT=3650 node index.js

# H5 前端（端口 5723）
cd src/h5
VITE_API_BASE_URL=http://127.0.0.1:3650 npm run dev -- --port 5723

# Admin 后台（端口 5724）
cd src/admin
VITE_API_BASE_URL=http://127.0.0.1:3650 npm run dev -- --port 5724
```

### 3.5 访问

- H5 前端：http://localhost:5723
- Admin 后台：http://localhost:5724
- API：http://localhost:3650

## 4. 测试

```bash
cd src/api
npm test
```

**预期结果**：79/79 通过

## 5. 构建

```bash
# H5 构建
cd src/h5
npm run build

# Admin 构建
cd src/admin
npm run build
```

## 6. 端口配置

端口配置文件：`config/ports.json`

| Profile | API | H5 | Admin |
|---------|-----|-----|-------|
| default | 3000 | 5173 | 5174 |
| r15 | 3650 | 5723 | 5724 |
| codex_r22 | 4250 | 6323 | 6324 |

## 7. 数据库

### 7.1 表结构

- 主库：`database/v6max.db`
- Schema：`database/schema.sql`
- 迁移：`src/api/migrate-v2.js`

### 7.2 关键表

| 表 | 说明 |
|------|------|
| member | 会员 |
| blind_box | 盲盒 |
| blind_box_goods | 盲盒商品 |
| blind_box_order | 盲盒订单 |
| prize_record | 奖品记录 |
| money_log | 资金流水 |
| funds_idempotency | 资金幂等 |
| payment_log | 支付日志 |
| schema_version | Schema 版本 |

## 8. 安全

### 8.1 环境变量

| 变量 | 说明 |
|------|------|
| DB_PATH | 数据库路径 |
| JWT_SECRET | JWT 密钥 |
| CALLBACK_SECRET | 回调签名密钥 |
| PORT | 服务端口 |
| NODE_ENV | 运行环境 |
| CORS_ORIGIN | 允许的跨域来源 |

### 8.2 权限

- 后台四角色：super_admin / admin / operator / viewer
- 权限树：auth_group.rules
- RBAC：resourcePermission 中间件

## 9. 常见问题

### 9.1 端口占用

```bash
# 查看端口占用
netstat -ano | grep :3650

# 使用其他端口
PORT=3651 node index.js
```

### 9.2 数据库锁定

```bash
# 删除 WAL 文件
rm database/v6max.db-shm database/v6max.db-wal
```

### 9.3 CORS 错误

```bash
# 设置允许的来源
CORS_ORIGIN=http://localhost:5723,http://localhost:5724 node index.js
```

## 10. 目录结构

```
E:\逆向\1\
├── src/
│   ├── api/              # 后端
│   │   ├── routes/       # 路由（37 文件）
│   │   ├── lib/          # 库（probability/money/security 等）
│   │   ├── middleware/   # 中间件
│   │   ├── tests/        # 测试（79 个）
│   │   └── index.js      # 入口
│   ├── h5/               # H5 前端
│   │   ├── src/
│   │   │   ├── views/    # 页面（86 文件）
│   │   │   ├── router/   # 路由
│   │   │   ├── styles/   # 样式
│   │   │   └── main.js   # 入口
│   │   └── public/       # 静态资源
│   └── admin/            # Admin 后台
│       ├── src/
│       │   ├── views/    # 视图（20 文件）
│       │   ├── registry/ # 页面注册
│       │   ├── components/ # 组件
│       │   └── main.js   # 入口
│       └── public/       # 静态资源
├── database/             # 数据库
├── assets/               # 素材（2661 图片）
├── docs/                 # 文档
├── config/               # 配置
└── scripts/              # 脚本
```

## 11. 维护

### 11.1 日志

- 后端日志：`src/api/logs/`
- 运行记录：`docs/evidence/`

### 11.2 备份

```bash
# 备份数据库
cp database/v6max.db backups/v6max-$(date +%Y%m%d).db
```

### 11.3 升级

```bash
# 运行迁移
node migrate-v2.js --execute --target=../../database/v6max.db

# 验证
node migrate-v2.js --dry-run --target=../../database/v6max.db
```

## 12. 联系

**项目**：v6max 盲盒商城复刻
**开发**：CatPaw AI Assistant
**日期**：2026-11-11
