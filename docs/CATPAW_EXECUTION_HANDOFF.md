# V6MAX 复刻项目 — Catpaw 执行交接文档

> Catpaw 负责实际开发与修复。
> Codex 负责独立审查与验收。
> 项目目录：`E:\逆向\1`

## 必读文件

```text
E:\逆向\1\docs\CONTEXT.md
E:\逆向\1\docs\PROGRESS.md
E:\逆向\1\docs\ARCHITECTURE.md
E:\逆向\1\docs\PLAN_FULL.md
E:\逆向\1\docs\CODEX_AUDIT_HANDOFF.md
```

如果存在：

```text
E:\逆向\1\docs\CODEX_AUDIT_REPORT.md
```

当前 Codex 报告结论是：**FAIL**。Catpaw 不得把项目当作已完成，必须先处理以下阻断项。

### Codex 已确认的 P0/P1/P2 优先级

#### P0：必须先修，未修不得继续扩展页面

1. **数量操纵**：`src/api/routes/order.js`
   - 当前 `buy_count` 允许负数、0、小数等异常输入。
   - 必须只接受正整数，并设置合理最大批量。
   - 负数、0、小数、NaN、Infinity、字符串都必须拒绝。
   - 余额、订单、奖品、资金日志不得被异常输入改变。

2. **资金/订单/开奖事务不原子**：`src/api/routes/order.js`
   - 下单、扣款、资金日志必须在同一个事务内完成。
   - 开奖、中奖记录、库存、销量、订单状态必须在同一个事务内完成。
   - 日志写入失败时，余额和订单必须回滚。
   - 余额条件更新必须防止透支。
   - 提现冻结和奖品兑换也必须检查事务与账户归属。

#### P1：P0 后立即处理

3. **概率版本未绑定实际开奖**
   - 当前开奖直接读取 `blind_box_goods.rate`，没有严格绑定实际生效 snapshot。
   - 必须绑定 `probability_version_id`、`snapshot_hash`、`odds_group_id`、`odds_id`。
   - 概率修改后，历史订单仍按旧版本开奖。
   - 没有有效版本的盲盒必须拒绝开奖，不能静默使用当前数据。

4. **幂等隔离错误**
   - `request_id` 必须绑定 `member_id + 操作类型 + 请求摘要`。
   - 同用户同请求重放返回原结果。
   - 不同用户相同 request_id 不得拿到他人订单。
   - 相同 request_id 但 body 不同必须返回冲突。
   - draw 重试必须返回已持久化结果，不得重复发奖。

5. **H5 组件未真正渲染**
   - Codex 已确认大量 `van-*` 未解析。
   - 必须实际注册组件或替换为可用自研组件。
   - 重点先修登录、返回、Tab、购买按钮、弹窗、数量控件、开盒按钮。
   - 不得以“build 成功”代替组件可用验收。

6. **H5 原版路径/API 不兼容**
   - 原版使用 `#/pages/...` 路径，复刻必须提供兼容别名或明确适配层。
   - 原版使用 `GET /api/common/...`，复刻不能只用自定义 `/api/box/...` 后宣称协议兼容。
   - `lang` 参数、HTTP 方法、参数名、响应 code 和 data 结构必须对齐，或在适配层明确转换。

7. **后台 CRUD 实际未接通**
   - 当前 `admin.js` 只有 login/menu，缺少 93 页资源 CRUD。
   - 必须实现资源白名单、列表、筛选、分页、新增、编辑、删除、状态切换、审计。
   - `CrudEngine` 不能只渲染壳，必须有真实接口和错误态。
   - 先完成核心资源：blind_box、blind_box_goods、odds_group、odds_item、member、goods、orders、sys_config。

8. **素材路径部署不一致**
   - Codex 发现部分 `/assets/...` 在 API 服务下 404，H5 dist 和 API 静态根不一致。
   - 必须统一 `/assets` 根路径。
   - 同时验证 API、H5 dev、H5 dist、Admin dist 四种访问路径。
   - 不能删除旧素材或覆盖原始映射。

9. **i18n 只是复制词表，页面未真正使用**
   - 5 语言 JSON 本身正确，但页面没有充分使用 `$t`/`useI18n`。
   - 必须清理关键页面硬编码文案。
   - API 请求传 `lang`。
   - 关键流程至少抽检 5 语言：登录、首页、详情、下单、开盒、仓库、设置。

#### P2：P0/P1 之后处理

10. rpx 目前是无效 CSS 单位，需实现有效转换并核对 390px 盒模型。
11. 后台 CRUD 引擎分页、枚举显示、导出、上传、响应式配置需要修复。
12. 清理测试盒、group0 哨兵和缺失概率数据，明确可售/不可售状态。
13. 创建 `docs/ARCHITECTURE.md`（Codex 报告确认该文件当时不存在）。
14. 建立真实测试套件，修复 `npm test` 当前 “no test specified”。
15. 金额改用最小货币单位或明确 Decimal 策略，修复浮点误差。
16. 限制 CORS、错误脱敏、JWT secret 缺失拒绝启动、富文本净化。

所有上述问题都来自：
`E:\逆向\1\docs\CODEX_AUDIT_REPORT.md`

不要跳过 P0 直接继续堆玩法页面。

## 角色边界

- Catpaw：实现功能、修复缺陷、补齐页面、接 API、写测试、更新文档。
- Codex：独立审查、验证真实输出、发现缺陷、给出 PASS/CONDITIONAL PASS/FAIL。
- 用户：决定下一批工作范围。

每批工作必须遵循：

```text
Catpaw 修改
→ 构建/测试/E2E
→ 更新 PROGRESS.md
→ Codex 审查
→ Catpaw 修复 Codex 报告
```

## 不可破坏的架构约束

1. 数据库主库固定为：`E:\逆向\1\database\v6max.db`。
2. 不得把 `src/database/v6max.db` 当主库。
3. 概率模型固定为：`odds_group → odds_item → blind_box_goods`。
4. `odds_item.id` 全局唯一，不得按盲盒复制等级行。
5. 具体奖品使用 `odds_id` 关联等级。
6. 抽奖只使用 `rate > 0` 的有效奖品。
7. 抽奖保留概率版本、快照哈希和审计信息。
8. 不得把一番赏的 `rate_sum != 100` 错误改成固定百分比模型。
9. 不得删除素材、截图、DOM、net.json、原始 JSON 或数据库。
10. 不得把远程私有 OSS URL 作为最终展示资源。
11. 不得提交 cookie、密码、API key、支付密钥。
12. 不得用静态假数据永久替代真实 API。
13. 不得静默吞掉数据库导入错误。
14. 所有改动必须有真实构建/测试输出。

## 当前最重要任务

### 任务 1：完成概率数据接入

优先读取并执行：

```text
src/api/scripts/fetch-all-odds.js
src/api/rebuild-probability.js
src/api/rebuild-probability-v5.js（如果存在）
src/api/import-source-goods.js
assets/data/source_goods.json
```

目标：

- 全量盲盒都有正确 odds_group_id 或明确记录缺失原因。
- odds_item 覆盖源站实际等级。
- blind_box_goods 的 odds_id 正确。
- 具体奖品的 rate 正确且不为 0。
- 每个有源数据的盲盒概率分布可验证。

验收：

```bash
cd E:/逆向/1/src/api
node scripts/e2e-draw.js 92 10
```

### 任务 2：完成 H5 前台

优先顺序：

1. 一番赏
2. 对对碰
3. 领主赏
4. 福袋
5. 擂台赏
6. 爬塔
7. 福利池/福利房
8. 排行榜
9. 商城完整流程
10. 订单/仓库/个人中心剩余页面

每页必须：

- 有真实路由
- 有加载态、空态、错误态
- 接真实 API
- 接 5 语言 i18n
- 使用设计令牌
- 使用本地素材
- 不产生控制台错误
- 构建通过

视觉参考：

```text
src/probe/out/h5/<页面slug>/dom.json
src/probe/out/h5/<页面slug>/viewport.png
src/probe/out/h5/<页面slug>/net.json
spec/design/tokens.md
```

### 任务 3：完成后台 93 页

保持：

```text
registry + CrudEngine + 动态路由 + 动态菜单
```

不要复制 93 套页面逻辑。

每个通用 CRUD 页至少支持：

- 列表
- 分页
- 筛选
- 新增
- 编辑
- 删除或批量删除
- 状态切换
- 导出（若资源适用）

专用页面必须单独实现：

- Dashboard
- 概率版本快照
- 开奖审计
- 风控大屏
- 报表
- 权限树
- 协议富文本
- 审批流
- 海外配置
- 系统配置

## 技术栈锁定

### 后端

```text
Node.js 22
Express
better-sqlite3（开发）
mysql2（生产适配）
JWT
bcryptjs
sharp
```

### H5

```text
Vue 3
Vite
vue-router 4
Pinia
vue-i18n 9
axios
自研 uView Plus 风格组件
```

### Admin

```text
Vue 3
Vite
Element Plus
Pinia
vue-router
ECharts
```

## 验收命令

```bash
# API
cd E:/逆向/1/src/api
npm run build 2>/dev/null || true
node scripts/e2e-draw.js 92 10

# H5
cd ../h5
npm run build

# Admin
cd ../admin
npm run build

# 服务
curl http://localhost:3000/health
curl "http://localhost:3000/api/box/list?box_type=all&limit=10"
```

如果命令失败：

1. 保存完整错误。
2. 定位根因。
3. 修复。
4. 重新执行同一个命令。
5. 不得把失败命令省略出报告。

## 每个任务的交付格式

```markdown
### Task N

目标：

修改文件：

数据库变更：

API 变更：

实际验证命令：

实际输出：

结果：PASS / FAIL

未完成项：
```

## Catpaw 禁止行为

- 不得删除 `database/v6max.db`。
- 不得删除 `assets/`。
- 不得删除 `src/probe/out/`。
- 不得重写概率模型而不先更新文档并让 Codex 复审。
- 不得用“已经完成”替代实际命令输出。
- 不得宣称像素级相似，除非有截图对比证据。
- 不得猜后台密码或使用过期 cookie 绕过登录。
- 不得将目标站私有图片直接当最终线上资源。

## 完成后的必须动作

更新：

```text
E:\逆向\1\docs\PROGRESS.md
E:\逆向\1\docs\CONTEXT.md
```

内容至少包含：

- 新增页面和路由数量
- 新增 API
- 数据库迁移
- 构建结果
- E2E 结果
- 未完成问题
- 下一轮 Codex 审查重点

然后通知用户让 Codex 重新审查。

## Catpaw 执行提示词

```text
你现在负责实际开发 E:\逆向\1 中的 V6MAX 复刻项目。

先读：
- docs/CONTEXT.md
- docs/PROGRESS.md
- docs/ARCHITECTURE.md
- docs/PLAN_FULL.md
- docs/CODEX_AUDIT_HANDOFF.md
- docs/ORIGINAL_REFERENCE.md（原版对照基准，必须读取）
- 如果存在 docs/CODEX_AUDIT_REPORT.md，也必须读取

先做基线：
- git status
- API health
- H5 npm run build
- Admin npm run build
- node src/api/scripts/e2e-draw.js 92 10

按 Codex 报告 P0→P1→P2 顺序执行；没有 Codex 报告时按 CATPAW_EXECUTION_HANDOFF.md 的任务顺序执行。

必须遵守概率模型：odds_group → odds_item → blind_box_goods。
必须使用 odds_id，不得仅靠字符串猜测等级。
不得删除数据库、素材或探查证据。
不得使用静态假数据冒充真实 API。
每个任务都必须给出真实命令和真实输出。
失败就停下定位，不得用“应该可以”跳过。
完成一批后更新 docs/PROGRESS.md 和 docs/CONTEXT.md，并要求 Codex 重新审查。
```

---

**Catpaw 文档版本：v1.0**

---

## 额外说明

当前项目的“高相似度”必须由 Codex 分成五项验收：

- 数据相似度
- 视觉相似度
- 交互相似度
- 后台覆盖度
- 工程质量

不能只看 H5 或只看 API 构建结果下结论。
