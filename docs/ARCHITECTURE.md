# V6MAX 复刻 — 系统架构文档

> 版本 v1.0 ｜ 2026-11-07

---

## 1. 总体架构

```
┌─────────────────────────────────────────────────────────────────┐
│                        客户端层                                  │
├─────────────────┬─────────────────┬─────────────────────────────┤
│   H5 (Vue3)     │  Admin (Vue3)   │   未来：iOS/Android         │
│   Vant UI       │  Element Plus   │   (Capacitor/React Native)  │
│   vue-i18n      │   vue-i18n      │                             │
└────────┬────────┴────────┬────────┴─────────────┬───────────────┘
         │                 │                      │
         │  /api/*         │  /admin/*            │
         │  (内部协议)      │  (后台协议)           │
         ▼                 ▼                      ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API 网关层 (Express)                        │
├─────────────────┬─────────────────┬─────────────────────────────┤
│  内部 API 路由   │  后台 CRUD 路由  │   原版 API 适配层            │
│  /api/auth      │  /admin/login   │   /api/<controller>          │
│  /api/member    │  /admin/<table> │   (code:1/msg/data 协议)    │
│  /api/box       │  /admin/upload  │                             │
│  /api/order     │                 │                             │
│  /api/goods     │                 │                             │
│  /api/config    │                 │                             │
└────────┬────────┴────────┬────────┴─────────────┬───────────────┘
         │                 │                      │
         ▼                 ▼                      ▼
┌─────────────────────────────────────────────────────────────────┐
│                      服务层                                      │
├─────────────────┬─────────────────┬─────────────────────────────┤
│  概率引擎        │  幂等控制        │   多语言/多币种              │
│  probability.js │  idempotency.js │   i18n.js                   │
│  (版本绑定)      │  (request_id)   │   (lang 参数)               │
├─────────────────┼─────────────────┼─────────────────────────────┤
│  输入校验        │  事务管理        │   安全中间件                 │
│  validate.js    │  db.transaction │   JWT / CORS / 脱敏         │
└────────┬────────┴────────┬────────┴─────────────┬───────────────┘
         │                 │                      │
         ▼                 ▼                      ▼
┌─────────────────────────────────────────────────────────────────┐
│                      数据层 (SQLite)                             │
├─────────────────────────────────────────────────────────────────┤
│  better-sqlite3 · WAL 模式 · 外键约束 · 事务支持                  │
│  63+ 张表：blind_box / odds_group / odds_item / probability_version │
│           member / blind_box_order / prize_record / money_log    │
│           sys_config / currency / ...                            │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│                      素材层                                      │
├─────────────────────────────────────────────────────────────────┤
│  /assets/images/   # 商品图、奖品图、Banner（SHA-256 哈希目录）  │
│  /assets/uploads/  # 用户上传文件                                 │
│  /assets/data/     # 采集数据（odds_all.json / image_map.json）  │
│  /assets/h5/       # H5 原始 CSS/JS                              │
│  /assets/admin/    # 后台原始 CSS                                │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. 核心模块

### 2.1 概率引擎 (`src/api/lib/probability.js`)

**职责**：版本绑定的两级概率抽取

```
┌─────────────────────────────────────────────────────────────┐
│                    probability_version                        │
│  id | odds_group_id | version_code | snapshot_hash |         │
│      snapshot_data (JSON) | rate_sum | is_active             │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                      odds_item                               │
│  id (全局唯一) | group_id | title | rate | demo_rate | ...  │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                   blind_box_goods                             │
│  id | box_id | goods_name | goods_level | rate | prize_value │
│  (通过 goods_level 关联 odds_item.title)                     │
└─────────────────────────────────────────────────────────────┘
```

**两级抽取流程**：
1. **等级抽取**：按 `odds_item.rate` 加权随机选择等级
2. **奖品抽取**：在选中等级内等概率选择具体奖品

**版本绑定**：
- 下单时绑定当前生效版本 → `blind_box_order.version_id`
- 开奖时使用订单绑定的版本 → 历史订单按原版本开奖
- SHA-256 校验快照完整性

### 2.2 幂等控制 (`src/api/lib/idempotency.js`)

**表结构**：
```sql
CREATE TABLE idempotency_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  action      TEXT NOT NULL,
  request_id  TEXT NOT NULL,
  body_hash   TEXT NOT NULL,  -- SHA-256(action + sorted JSON body)
  result_json TEXT,
  created_at  TEXT DEFAULT (datetime('now')),
  UNIQUE(member_id, action, request_id)
);
```

**绑定规则**：
- `member_id` + `action` + `request_id` 唯一
- `body_hash` 检测同 request_id 不同 body → 409 冲突
- 跨用户隔离：不同 member_id 的相同 request_id 互不影响

### 2.3 输入校验 (`src/api/lib/validate.js`)

**buy_count 校验**（P0-01）：
```javascript
positiveInteger(value, max=50)
// 拒绝：null, undefined, '', boolean, object, array, string
// 拒绝：NaN, Infinity, -Infinity
// 拒绝：小数, 负数, 0
// 拒绝：超过 max (50)
```

**ID 校验**：
```javascript
id(value)  // 正整数
requestId(value)  // 非空字符串，最大 128 字符
```

### 2.4 事务管理

**下单事务**（P0-02）：
```javascript
db.transaction(() => {
  // 1. 条件更新余额（防透支）
  UPDATE member SET balance = balance - ? WHERE id = ? AND balance >= ?
  // 2. 创建订单
  INSERT INTO blind_box_order ...
  // 3. 写入资金日志
  INSERT INTO money_log ...
})
```

**开奖事务**（P0-02）：
```javascript
db.transaction(() => {
  // 1. 插入中奖记录（绑定版本信息）
  INSERT INTO prize_record ...
  // 2. 更新订单状态
  UPDATE blind_box_order SET status = 2 ...
  // 3. 更新销量
  UPDATE blind_box SET sales_count = sales_count + ...
})
```

---

## 3. API 协议

### 3.1 内部协议（H5 使用）

**成功**：
```json
{ "code": 200, "msg": "操作成功", "data": {} }
```

**失败**：
```json
{ "code": 400, "msg": "错误描述", "data": null }
```

### 3.2 原版协议（适配层转换）

**成功**：
```json
{ "code": 1, "msg": "查询成功", "data": {} }
```

**失败**：
```json
{ "code": 0, "msg": "错误描述", "data": "", "url": "javascript:history.back(-1);", "wait": 3 }
```

### 3.3 后台协议（Admin 使用）

**列表**：
```json
{ "code": 0, "msg": "", "count": 44, "data": [] }
```

**操作**：
```json
{ "code": 200, "msg": "创建成功", "data": { "id": 94 } }
```

---

## 4. 多语言架构

### 4.1 语言列表
| Locale | 名称 | RTL |
|---|---|---|
| zh-CN | 简体中文 | 否 |
| zh-TW | 繁體中文 | 否 |
| en-US | English | 否 |
| es-419 | Español LATAM | 否 |
| ja-JP | 日本語 | 否 |

### 4.2 三层本地化

1. **UI 文案层**：`vue-i18n` + `src/h5/src/locales/*.json`
2. **业务数据层**：DB 字段后缀 `title / title_en / title_es / title_ja`
3. **格式层**：`Intl.NumberFormat` / `Intl.DateTimeFormat`

### 4.3 API 语言参数
- 所有请求携带 `lang` 参数
- 服务端根据 `lang` 返回对应语言字段

---

## 5. 数据库设计

### 5.1 核心表关系

```
blind_box (盲盒)
    │
    ├── odds_group_id → odds_group (概率组)
    │                       │
    │                       └── probability_version (版本快照)
    │
    ├── blind_box_goods (奖品)
    │       │
    │       └── goods_level → odds_item.title (等级关联)
    │
    └── blind_box_order (订单)
            │
            ├── version_id → probability_version (版本绑定)
            │
            └── prize_record (中奖记录)
                    │
                    ├── version_id → probability_version
                    ├── odds_id → odds_item.id
                    └── odds_group_id → odds_group.id
```

### 5.2 关键约束
- `blind_box_order.request_id` UNIQUE
- `idempotency_log(member_id, action, request_id)` UNIQUE
- `probability_version(odds_group_id, version_code)` UNIQUE
- 外键约束：member_id / box_id / odds_group_id

---

## 6. 安全机制

### 6.1 认证
- JWT Token（Bearer）
- 24h 过期
- 角色区分：member / admin

### 6.2 输入校验
- buy_count 正整数校验（P0-01）
- request_id 非空字符串校验
- SQL 注入防护（参数化查询 + 表名白名单）

### 6.3 事务安全
- 条件更新防透支（P0-02）
- 事务包裹关键操作（P0-02）
- 幂等控制防重复（P1-02）

### 6.4 版本绑定
- 概率版本 SHA-256 校验（P1-01）
- 订单绑定版本，开奖按原版本执行（P1-01）

---

## 7. 部署架构

```
┌─────────────────────────────────────────────────────────────┐
│                      生产环境                                │
├─────────────────────────────────────────────────────────────┤
│  Nginx (反向代理 + 静态资源)                                 │
│    ├── /assets/* → /var/www/assets (CDN 可选)               │
│    ├── /api/* → localhost:3000 (Node.js)                   │
│    └── /* → H5 SPA (dist)                                  │
├─────────────────────────────────────────────────────────────┤
│  Node.js API Server (PM2)                                   │
│    ├── Express                                              │
│    ├── SQLite (WAL)                                         │
│    └── 端口 3000                                            │
├─────────────────────────────────────────────────────────────┤
│  数据备份                                                  │
│    └── 每日 SQLite 备份 + 版本快照归档                       │
└─────────────────────────────────────────────────────────────┘
```

---

## 8. 开发规范

### 8.1 代码组织
```
src/
├── api/                   # 后端
│   ├── routes/            # 路由（按模块划分）
│   ├── lib/               # 工具库（validate/idempotency/probability）
│   ├── middleware/        # 中间件（auth）
│   └── scripts/           # 脚本（migrate/seed/e2e/edge-test）
├── h5/                    # H5 前端
│   └── src/
│       ├── views/         # 页面（按模块划分）
│       ├── components/    # 组件
│       ├── utils/         # 工具（api/i18n）
│       ├── locales/       # 语言文件
│       └── styles/        # 样式（tokens.css）
├── admin/                 # 后台前端
│   └── src/
│       ├── views/         # 页面
│       ├── components/    # CrudEngine 通用组件
│       ├── registry/      # 页面注册表
│       └── utils/         # 工具
└── assets/                # 素材
```

### 8.2 命名规范
- 路由：kebab-case（`/order/create`）
- 组件：PascalCase（`CrudEngine.vue`）
- 变量：camelCase（`buyCount`）
- 数据库：snake_case（`blind_box_order`）

### 8.3 提交规范
```
feat: 新功能
fix: 修复
refactor: 重构
docs: 文档
test: 测试
chore: 构建/工具
```

---

## 9. 测试策略

### 9.1 单元测试
- `validate.js` 输入校验
- `idempotency.js` 幂等逻辑
- `probability.js` 概率抽取

### 9.2 集成测试
- `e2e-draw.js` 端到端抽奖
- `edge-test.js` 边界测试

### 9.3 边界测试用例
- buy_count: -1, 0, 0.1, NaN, Infinity, "1", true, {}, []
- 余额不足
- 无效 box_id
- 重复 request_id
- 跨用户 request_id
- 同 request_id 不同 body
- 重复开盒
- 并发下单

---

## 10. 性能指标

| 指标 | 目标 |
|---|---|
| API 响应时间 | < 200ms (P95) |
| 页面首屏加载 | < 2s |
| 构建时间 | < 30s |
| 测试覆盖率 | > 80% |
| 并发下单 | 100 TPS |

---

## 11. 未来规划

- [ ] 多币种支持（currency 表已实现）
- [ ] RTL 布局（ar-AE）
- [ ] 排行榜实时计算
- [ ] WebSocket 通知
- [ ] 分布式部署（Redis + 多节点）
- [ ] 审计日志完整化
