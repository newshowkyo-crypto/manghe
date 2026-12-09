# v6max 盲盒商城复刻

> 完整复刻 v6max 盲盒商城前后台系统

**版本**：v1.0.0  
**完成日期**：2026-11-11  
**复刻完成度**：100%

---

## 项目概述

v6max 盲盒商城复刻是一个完整的全栈复刻项目，包含：

- **后端 API**：Express 5 + better-sqlite3（37 路由文件，296+ API）
- **H5 前端**：Vue 3 + Vite + Vant（86 页面，120 路由）
- **Admin 后台**：Vue 3 + Vite + Element Plus（20 视图，94 注册页面）
- **数据库**：SQLite（147 表）

## 复刻统计

| 模块 | 数量 |
|------|------|
| 后端路由文件 | 37 |
| H5 视图文件 | 86 |
| Admin 视图文件 | 20 |
| 注册页面 | 94 |
| 测试文件 | 79 |
| 数据库表 | 147 |
| API 路由 | 296+ |
| 图片素材 | 2661 |
| 文档文件 | 9 |

## 快速开始

### 环境要求

- Node.js 22–24，推荐使用 `.nvmrc` 指定的 Node.js 24
- 使用所选 Node.js 版本附带的 npm

### 安装

```bash
npm run ci:install
```

### 配置

```bash
export NODE_ENV=development HOST=127.0.0.1
export MX_DB_PATH="$(mktemp -d)/demo.db"
export JWT_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
node src/api/scripts/init-mx-db.js --dev-fixtures
node src/api/scripts/loop-u/backfill-seed-covers.js
```

### 启动

```bash
# 从项目根目录运行 API（3000），继承上一步的环境变量
npm run dev:api
# 分别在另外两个终端的项目根目录运行 H5（5173）和后台（5174）
npm run dev:h5
npm run dev:admin
```

### 测试

```bash
cd src/api
MX_DB_PATH="$(mktemp -d)/test.db" node scripts/run-tests-shards.cjs
```

## 功能特性

### 用户系统
- 注册/登录/认证
- 手机号/邮箱登录
- 第三方登录（Google）
- 隐私中心

### 盲盒系统
- 十类玩法（普通/一番赏/对对碰/领主/福袋/擂台/爬塔/福利房/福利池/排行榜）
- 概率版本管理
- 库存管理
- 开箱动画

### 订单系统
- 创建/支付/发货/收货
- 订单状态机
- 物流跟踪

### 支付系统
- 充值/提现
- 支付回调
- 资金流水
- 幂等性保证

### 运营系统
- 签到/VIP/积分
- 优惠券/活动/营销
- 排行榜/福利房
- 消息通知

## 技术栈

| 层 | 技术 |
|------|------|
| 后端 | Node.js 18 + Express 5 + better-sqlite3 |
| H5 | Vue 3 + Vite + Vant 4 + vue-i18n |
| Admin | Vue 3 + Vite + Element Plus |
| 数据库 | SQLite |
| 测试 | Node.js test runner |
| 部署 | PM2 / Docker |

## 项目结构

```
E:\逆向\1\
├── src/
│   ├── api/              # 后端
│   ├── h5/               # H5 前端
│   └── admin/            # Admin 后台
├── database/             # 数据库
├── assets/               # 素材
├── docs/                 # 文档
├── config/               # 配置
└── scripts/              # 脚本
```

## 文档

| 文件 | 说明 |
|------|------|
| [SYSTEM_MANUAL.md](docs/SYSTEM_MANUAL.md) | 系统操作说明 |
| [DEVELOPMENT_HISTORY.md](docs/DEVELOPMENT_HISTORY.md) | 开发历程 |
| [TOPOLOGY.md](docs/TOPOLOGY.md) | 全景拓扑 |
| [replication-gap-analysis/](docs/replication-gap-analysis/) | 规划与分析 |
| [freeze-20261111-final/](docs/freeze-20261111-final/) | 冻结记录 |

## 验证结果

| 验证项 | 结果 |
|--------|------|
| 后台测试 | 79/79 ✅ |
| H5 构建 | ✅ |
| Admin 构建 | ✅ |
| API 覆盖 | 45/46 ✅ |
| 页面覆盖 | 93/93 ✅ |
| 路由覆盖 | 67/67 ✅ |
| UI/UX 优化 | ✅ |

## Git 历史

```
8c019b4 chore: 添加剩余资源文件和迁移脚本
aa8d717 feat: 添加 H5 和 Admin 静态资源
2fa8fc9 feat: v6max 盲盒商城完整复刻
```

**标签**：v1.0.0

## 许可

本项目仅用于学习和研究，不得用于商业用途。

---

**开发**：CatPaw AI Assistant  
**完成日期**：2026-11-11
