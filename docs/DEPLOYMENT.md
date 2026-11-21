# V6MAX 部署文档

## 概述

本文档描述V6MAX项目的部署流程、配置要求和运维操作。

## 系统要求

- Node.js 18+
- SQLite 3+
- MySQL 8.0+（可选，用于迁移）
- Redis 6+（可选，用于缓存）

## 部署步骤

### 1. 环境准备

```bash
# 安装依赖
cd src/api && npm install
cd src/h5 && npm install

# 配置环境变量
cp src/api/.env.example src/api/.env
cp src/h5/.env.example src/h5/.env
```

### 2. 数据库初始化

```bash
# 创建数据库目录
mkdir -p src/api/data

# 初始化数据库
cd src/api && npm run init-db
```

### 3. 构建前端

```bash
cd src/h5 && npm run build
```

### 4. 启动服务

```bash
# 启动API服务
cd src/api && npm run start

# 启动H5服务
cd src/h5 && npm run dev
```

### 5. 健康检查

```bash
# 检查API健康状态
node src/api/scripts/health-check.js

# 检查服务状态
curl http://127.0.0.1:3300/api/health
```

## 配置说明

### 端口配置

- API服务：3300（dev）/ 3301（audit）
- H5服务：5383（dev）/ 5384（audit）
- Admin服务：3101（audit）

### 环境变量

```env
# API配置
PORT=3300
DB_PATH=./data/runtime.db
JWT_SECRET=your-secret-key
NODE_ENV=production

# H5配置
VITE_API_BASE_URL=http://127.0.0.1:3300
```

## 备份与恢复

### 备份

```bash
# 备份数据库
node src/api/scripts/backup.js

# 备份数据库（使用better-sqlite3）
node src/api/scripts/backup-db.js
```

### 恢复

```bash
# 恢复数据库
node src/api/scripts/restore.js

# 回滚数据库
node src/api/scripts/rollback.js
```

## 迁移

### SQLite到MySQL迁移

```bash
# 评估迁移
node src/api/scripts/evaluate-mysql-migration.cjs

# 执行迁移
mysql -u root -p v6max < src/api/scripts/migrate-sqlite-to-mysql/mysql-migration.sql

# 回滚迁移
mysql -u root -p v6max < src/api/scripts/migrate-sqlite-to-mysql/mysql-rollback.sql
```

## 监控

### 健康检查端点

- `/api/health`：健康状态
- `/api/ready`：就绪状态
- `/api/live`：存活状态

### 日志

- API日志：`src/api/logs/api.log`
- 错误日志：`src/api/logs/error.log`

## 故障排除

### 服务无法启动

1. 检查端口占用：`netstat -ano | findstr :3300`
2. 检查数据库文件：`ls -la src/api/data/runtime.db`
3. 检查环境变量：`cat src/api/.env`

### 数据库连接失败

1. 检查数据库文件权限
2. 检查数据库路径配置
3. 检查磁盘空间

### 构建失败

1. 清除缓存：`rm -rf src/h5/node_modules/.vite`
2. 重新安装依赖：`npm install`
3. 检查Node版本：`node -v`

## 安全建议

1. 定期备份数据库
2. 使用HTTPS
3. 限制API访问频率
4. 定期更新依赖
5. 监控日志异常

## 联系支持

如有问题，请联系技术支持团队。
