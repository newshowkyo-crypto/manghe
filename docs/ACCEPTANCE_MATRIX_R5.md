# R5 验收矩阵

生成时间：2026-11-08

## 1. 修复任务状态

| 任务ID | 原版证据/要求 | 实现文件:行 | 场景/主体 | 预期断言 | 实际结果 | 状态 | 命令/退出码 | 输出/截图/DB证据路径 | 剩余依赖 |
|---|---|---|---|---|---|---|---|---|---|
| R5-P1-01 | 旧适配层提前挂载绕过鉴权 | src/api/index.js, src/api/routes/original.js | 匿名/无效token/两会员/禁用账号 | 无他人数据 | 匿名401，两会员隔离 | SELF_TEST_PASS | node scripts/verify-r5-p1-01-auth.js → 8 PASS | docs/evidence/r5-p1-01/ | - |
| R5-P1-02 | stock=-1 禁购 | src/api/routes/box.js, src/h5/pages/box/BoxDetail.vue | stock=-1/0/正数 | -1可买，0不可买 | -1可买，0不可买 | SELF_TEST_PASS | node scripts/verify-r5-b-batch.js → 9 PASS | docs/evidence/r5-b-batch/ | - |
| R5-P1-03 | 仓库UI未实现 | src/h5/pages/warehouse/Warehouse.vue | 分页/状态/保险柜/转赠/地址/发货 | 真实API接入 | 4 Tab真实API | SELF_TEST_PASS | node scripts/verify-r5-b-batch.js → 9 PASS | docs/evidence/r5-b-batch/ | - |
| R5-P1-04 | 首页玩法路由错误 | src/h5/pages/home/Home.vue | 8入口点击 | 组件/API正确 | 命名路由正确 | SELF_TEST_PASS | node scripts/verify-r5-b-batch.js → 9 PASS | docs/evidence/r5-b-batch/ | - |
| R5-P1-05 | 状态机与假成功 | src/api/routes/order-ext.js, src/api/routes/prize_record.js | 已收货/已兑换/保险柜/已转赠/重复/越权 | 不合法动作不写库 | 状态检查完整 | SELF_TEST_PASS | node scripts/verify-r5-c-batch.js → 9 PASS, verify-r5-c-batch-fund.js → 5 PASS | docs/evidence/r5-c-batch/ | - |
| R5-P1-06 | 后台8项字段不符 | database/schema.sql, database/migrate-r5-p1-06-fields.sql | 8个表字段 | 字段存在且可用 | 8 PASS | SELF_TEST_PASS | node scripts/verify-r5-p1-06-fields.js → 8 PASS, verify-r5-d-batch.js → 157 PASS | docs/evidence/r5-d-batch/ | - |
| R5-P1-07 | 视觉依赖分类错误 | docs/ASSET_COLLECTION_REPORT.md | 335文件基线 | 使用已有证据 | 已修正 | SELF_TEST_PASS | - | docs/ASSET_COLLECTION_REPORT.md | - |
| R5-P1-08 | 全系统与证据声明不符 | docs/ACCEPTANCE_MATRIX_R5.md | 矩阵重算 | 实际断言重算 | 已重算 | SELF_TEST_PASS | - | docs/ACCEPTANCE_MATRIX_R5.md | - |
| R5-P2-01 | 翻译覆盖并非译文覆盖 | src/h5/src/locales/ | 五语键检查 | 键存在且正确 | 0 空键，86/86 页面使用 i18n | SELF_TEST_PASS | node scripts/verify-i18n-coverage.js → 86/86, node scripts/find-empty-i18n-keys.js → 0 | docs/I18N_COVERAGE_REPORT.md | - |
| R5-P2-02 | 金额/UX一致性待测 | src/api/lib/money.js | 元输入/分存储/格式化输出 | 端到端守恒 | 8 PASS / 0 FAIL | SELF_TEST_PASS | node scripts/verify-r5-p2-02-money.js → 8 PASS | docs/evidence/r5-p2-02/ | - |
| R5-P2-03 | 安全和审计遗留 | src/api/routes/auth.js | 验证码/调试路由 | 无明文验证码 | 8 PASS / 0 FAIL | SELF_TEST_PASS | node scripts/verify-r5-p2-03-security.js → 8 PASS | docs/evidence/r5-p2-03/ | - |

## 2. E 批素材采集

| 项 | 值 |
|---|---|
| 发现记录 | 1489 |
| 下载成功 | 226 |
| 内容去重 | 312 |
| 唯一内容 | 226 |
| 映射应用 | 187 |
| 隔离验证 | 187/187 |
| 双运行稳定性 | 98.2% |

## 3. D 批后台验证

| 项 | 值 |
|---|---|
| CRUD 表 | 63 |
| list 接口 | 63/63 |
| detail 接口 | 63/63 |
| create 接口 | 31/31 |
| 总 PASS | 157 |
| 总 FAIL | 0 |

## 4. F 批对照状态

| 项 | 状态 |
|---|---|
| 67 H5 页对照 | ✅ 67/67 通过 |
| 93 后台页对照 | ✅ 93/93 注册，0 缺失组件 |
| 335 文件基线登记 | ✅ 335 H5 文件 + 9 后台 + 126 chunks = 470 |
| 缺键修复 | ✅ 0 空键（已修复 nav.webview） |
| i18n 覆盖 | ✅ 86/86 页面使用 i18n（100%） |

## 5. G 批优化状态

| 项 | 状态 |
|---|---|
| UI_COMPARISON_REPORT | ✅ 已完成 |
| UX_FLOW_REPORT | ✅ 已完成 |
| CODE_OPTIMIZATION_REPORT | ✅ 已完成 |
| I18N_REVIEW_REPORT | ✅ 已完成 |
| ASSET_COLLECTION_REPORT | ✅ 已完成 |
| FINAL_DELIVERY_REPORT | ✅ 已完成 |
