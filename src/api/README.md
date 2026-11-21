# V6MAX API 服务

## 概述

V6MAX API 是基于 Express + better-sqlite3 的后端服务，为H5前端和Admin后台提供数据接口。

## 技术栈

- **运行时**: Node.js 18+
- **框架**: Express 4.x
- **数据库**: SQLite (better-sqlite3)
- **认证**: Session-based
- **跨域**: cors

## 目录结构

```
src/api/
├── index.js          # 服务入口
├── routes/           # 路由模块
│   ├── admin.js      # 后台管理路由
│   ├── box.js        # 盲盒路由
│   ├── common.js     # 公共路由
│   ├── goods.js      # 商品路由
│   ├── integral_points_goods.js  # 积分商品路由
│   ├── member.js     # 会员路由
│   ├── order.js      # 订单路由
│   ├── payment.js    # 支付路由
│   ├── prize.js      # 奖品路由
│   ├── profile.js    # 个人资料路由
│   ├── promotion.js  # 推广路由
│   └── welfare.js    # 福利路由
├── middleware/       # 中间件
│   └── admin-auth.js # 后台认证中间件
├── lib/              # 工具库
│   ├── currency.cjs  # 币种工具
│   ├── idempotency.js # 幂等性工具
│   └── probability.js # 概率工具
├── scripts/          # 脚本
│   ├── seed.js       # 种子数据
│   └── verify-*.js   # 验证脚本
├── tests/            # 测试
├── docs/             # 文档
├── package.json      # 依赖配置
└── README.md         # 本文件
```

## 安装

```bash
cd src/api
npm install
```

## 配置

创建 `.env` 文件（参考 `.env.example`）：

```env
PORT=3300
DB_PATH=./database/v6max.db
SESSION_SECRET=your-secret-key
```

## 运行

```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

## 数据库

### 初始化

```bash
npm run migrate
npm run seed
```

### 备份

```bash
# 备份数据库
sqlite3 database/v6max.db ".backup database/v6max.db.backup"
```

## API 端点

### 前台H5

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/box/list | 盲盒列表 |
| GET | /api/box/detail/:id | 盲盒详情 |
| POST | /api/box/draw | 抽盲盒 |
| GET | /api/goods/list | 商品列表 |
| POST | /api/order/create | 创建订单 |
| GET | /api/member/profile | 会员资料 |
| POST | /api/member/login | 登录 |
| POST | /api/member/register | 注册 |

### 后台管理

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/admin/dashboard | 仪表盘 |
| GET | /api/admin/member/list | 会员列表 |
| POST | /api/admin/member/edit | 编辑会员 |
| GET | /api/admin/order/list | 订单列表 |
| GET | /api/admin/prize/list | 奖品列表 |
| POST | /api/admin/config/update | 更新配置 |

## 验证脚本

```bash
# 验证API契约
node scripts/verify-r6-p1-02-api-contract.js

# 验证数据库表
node scripts/verify-crud-tables.js
```

## 安全

- 所有用户输入都经过参数化查询
- Session认证保护后台接口
- CORS配置限制跨域访问
- 敏感配置通过环境变量管理

## 许可证

MIT
