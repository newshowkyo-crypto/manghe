# V6MAX API 文档

## 概述

V6MAX 盲盒娱乐应用 API，基于 Express + better-sqlite3。

## 基础信息

- 基础路径: `/api`
- 响应格式: `{ code: number, msg: string, data: any }`
- 认证: JWT Token (Header: `Authorization: Bearer <token>`)

## 端点列表

### 配置类 (/api/config)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/config/tower | 获取塔配置 |
| GET | /api/config/welfare_pool | 获取福利池配置 |

### 通用类 (/api/common)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/common/get_sys_bank | 获取系统银行配置 |
| GET | /api/common/get_present_list | 获取礼品列表 |

### 排行类 (/api/ranking)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/ranking/tower | 获取塔排行 |
| GET | /api/ranking/index | 获取首页排行 |

### 订单类 (/api/order)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/order/create | 创建订单 |
| POST | /api/order/draw | 开奖 |
| GET | /api/order-ext/get_prize_record | 获取奖品记录 |

### 奖品记录类 (/api/prize_record)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/prize_record/get_prize_records | 获取奖品记录列表 |
| POST | /api/prize_record/redraw_prize | 重抽奖品 |

### 商品类 (/api/goods)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/goods/list | 获取商品列表 |

### 会员类 (/api/original)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/original/member/info | 获取会员信息 |

### 会员扩展类 (/api/member-ext)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/member-ext/address/list | 获取地址列表 |

## 错误码

| 错误码 | 说明 |
|--------|------|
| 200 | 成功 |
| 400 | 请求参数错误 |
| 401 | 未授权 |
| 403 | 禁止访问 |
| 404 | 资源不存在 |
| 500 | 服务器内部错误 |

## 认证

所有需要认证的端点需要在请求头中携带 JWT Token：

```
Authorization: Bearer <token>
```

## 示例

### 创建订单

```bash
curl -X POST http://localhost:3000/api/order/create \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"box_id": 92, "count": 1}'
```

### 开奖

```bash
curl -X POST http://localhost:3000/api/order/draw \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"order_no": "ORDER123"}'
```

### 重抽奖品

```bash
curl -X POST http://localhost:3000/api/prize_record/redraw_prize \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"prize_id": 123}'
```
