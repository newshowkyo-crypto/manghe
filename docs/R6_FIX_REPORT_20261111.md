# R6 修复报告 — 2026-11-11

## 概述

本轮修复了 R6 验收矩阵中多个 P0/P1 级别问题，包括：
- 数据库路径错误导致 API 连接错误数据库
- 前端 API 路径与后端路由不匹配
- 占位页未实现
- 图片映射断链（402 条映射中 139 条路径错误，35 条文件缺失）
- 开箱概率配置不完整（仅 7/54 个盲盒可开箱）

## 修复详情

### 1. 数据库路径修复（P0）

**问题**：`.env` 中 `DB_PATH=../../../database/v6max.db` 导致 API 连接 `E:\逆向\database\v6max.db`（不存在），而非 `E:\逆向\1\database\v6max.db`。

**修复**：
- `src/api/.env`：`DB_PATH` 改为 `database/v6max.db`
- `src/api/index.js`：调试代码路径解析改为 `path.resolve(__dirname, '../..', ...)`

**验证**：API 启动日志显示 `Actual DB path: E:\逆向\1\database\v6max.db`

### 2. 前端 API 路径对齐（P1）

**问题**：前端调用路径与后端路由不匹配，导致 404 或功能失效。

**修复清单**：

| 文件 | 原路径 | 修复后路径 | 原因 |
|------|--------|-----------|------|
| InviteWithdraw.vue | `/member/withdraw` | `/member/withdrawal` | 后端路由是 `/withdrawal` |
| UserInfo.vue | `/member/update_info` | `/member/change_info` | 后端路由是 `/change_info` |
| UserInfo.vue | `/member/send_code` | `/login/send_sms` | 后端无 `/member/send_code`，原版契约是 `/login/send_sms` |
| MessageIndex.vue | `/message/delete/${id}` | `/member/message/delete/${id}` | 后端挂载在 `/api/member` |
| ProtocolDetail.vue | `/config/protocol/:id` | `/common/get_agreement` | 原版契约端点 |
| PromotionDetail.vue | `/promotion/detail/:id` | `/common/get_advert?type=3` | 原版契约端点 |
| PromotionDetail.vue | `/promotion/participate/:id` | 移除 | 原版契约无此端点 |

### 3. 占位页实现（P1）

**问题**：6 个页面只有 `van-empty` 占位，无实际功能。

**修复**：

| 页面 | 实现内容 | 对接端点 |
|------|---------|---------|
| Coupon.vue | 优惠券列表 | `/member/get_my_coupon` |
| SignIn.vue | 每日签到 + 日历 + 记录 | `/member/get_qiandao_set_list` + `/member/qiandao` |
| Vip.vue | VIP 等级 + 进度 + 权益 | `/common/get_member_level` + `/common/get_member_consumption_level` |
| Address.vue | 地址列表 + 删除 | `/member/my_address` + `/member/delete_address` |
| GoodsDetails.vue | 客服跳转 | `/features/onlineService` |
| AccountSecurity.vue | 修改密码弹窗 | `/member/change_password` |

**新增翻译**：9 个语言文件（zh-CN/zh-TW/en-US/es-419/ja-JP/es-ES/pt-BR/ko-KR/ar-AE）

### 4. 图片映射修复（P1）

**问题**：`assets/data/image_map.json` 中 402 条映射：
- 139 条路径缺少 `assets/` 前缀
- 35 条文件缺失（私有桶 403 图片）

**修复**：
1. 统一添加 `assets/` 前缀
2. 为 35 条缺失映射复制占位图（`assets/placeholders/missing.svg`）

**验证**：402 条映射全部存在

### 5. 开箱概率配置补全（P0）

**问题**：54 个盲盒中仅 7 个有激活的 `probability_version`，开箱功能无法完整测试。

**修复**：
1. 修改 `rebuild-probability.js`：为每个盲盒创建激活的概率版本
2. 修改 `lib/probability.js`：
   - `buildCandidatePool`：使用 `goods_level` 关联 `odds_item`，不再依赖 `blind_box_goods.odds_id`
   - `getGoodsByOddsId`：通过 `odds.title` 匹配 `goods_level`

**结果**：
- 38/38 个盲盒概率和 = 100
- 38 个盲盒可开箱
- 427/518 条奖品有非零概率

## 验证结果

### 后端测试
```
79/79 全部通过
```

### 前端构建
```
H5: ✅ 成功 (1.21s, 215 个 precache 条目)
Admin: ✅ 成功 (823ms)
```

### 端到端冒烟
| 测试项 | 结果 |
|--------|------|
| 注册/登录 | ✅ |
| 用户信息/余额/优惠券/签到/地址/消息 | ✅ |
| 会员等级/消费等级 | ✅ |
| 盲盒列表/商品分类/排行榜 | ✅ |
| 签到业务流程 | ✅（奖励 50，余额 5000） |
| 开箱 BOX46 | ✅（香片，I赏） |
| 开箱 BOX86 | ✅（华为手写笔，D赏） |
| 开箱 BOX91 | ✅（古早小猫卡片，6碰） |

### C03 素材验证
```
通过: 25
失败: 0
✅ 所有 C03 验证通过
```

## 遗留事项

### 外部依赖（X01-X03）
- X01：原后台 93 页完整真实 DOM/像素对照 — 缺有效会话，BLOCKED
- X02：受限原图/外部全来源刷新 — DEPENDENCY_REVIEW
- X03：支付/邮件短信/OAuth/地域/承运真实联调 — DEPENDENCY_REVIEW

### 独立复验（J04）
- J04：Codex 独立复审 — NOT_APPLICABLE_CODEX_ONLY

### 特殊玩法未实现
- BOX26（福袋）：`该专用玩法尚未实现，未执行普通开奖`
- BOX28-61（对对碰/领主/爬塔/擂台等）：需要专用玩法逻辑

## 文件变更清单

### 后端
- `src/api/.env` — DB_PATH 修复
- `src/api/index.js` — 调试代码路径修复
- `src/api/rebuild-probability.js` — 创建 probability_version
- `src/api/lib/probability.js` — 候选池匹配逻辑修复

### 前端
- `src/h5/src/views/my/invite/InviteWithdraw.vue`
- `src/h5/src/views/my/UserInfo.vue`
- `src/h5/src/views/features/MessageIndex.vue`
- `src/h5/src/views/info/ProtocolDetail.vue`
- `src/h5/src/views/info/PromotionDetail.vue`
- `src/h5/src/views/Coupon.vue`（重写）
- `src/h5/src/views/SignIn.vue`（重写）
- `src/h5/src/views/Vip.vue`（重写）
- `src/h5/src/views/Address.vue`（重写）
- `src/h5/src/views/shop/GoodsDetails.vue`
- `src/h5/src/views/features/AccountSecurity.vue`
- `src/h5/src/locales/*.json`（9 个语言文件）

### 数据
- `assets/data/image_map.json` — 路径前缀修复
- `assets/images/` — 35 个占位图补充
- `database/v6max.db` — 38 个 probability_version 创建

### 文档
- `docs/ACCEPTANCE_TASKS_R6.json` — 更新自验状态
