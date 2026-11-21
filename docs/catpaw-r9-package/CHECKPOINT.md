# R9 精确续跑点

状态：R9-1 至 R9-8 已完成，待 Codex 独立复验（J04）。28 个任务标记 SELF_TEST_PASS，17 个任务保持 TODO。

## 已完成批次

### R9-1：部署脚本修复 ✅
- backup-db.js：backup API 参数修复（Database 对象 → 文件名）
- restore.js：暂存→验证→原子替换，主库保护
- start.js：路径解析修复（../../ → ../../../）
- stop.js：核验失败拒绝 kill，路径归一化
- 证据：R9_BATCH1_DEPLOY_EVIDENCE.md

### R9-2：隔离实测 ✅
- backup-db.js exit 0（114 表、50 索引）
- restore.js exit 0（暂存验证、原子替换、标记记录移除）
- start.js exit 0（PID 59852，端口 3399）
- stop.js exit 0（验证通过后强制停止）
- 证据：R9_BATCH1_DEPLOY_EVIDENCE.md

### R9-3：重抽完整策略 ✅
- 确定性候选池过滤（替代随机重试）
- 完整审计字段（11 个新字段）
- prize_record 表迁移（redraw_count）
- 重抽成功、重复拒绝、并发验证
- 证据：R9_BATCH2_REDRAW_EVIDENCE.md

### R9-4：完整 UI 链 ✅
- 购买→开奖→入仓→保险柜→转赠→地址→发货→收货
- 8 个环节全部验证通过
- 证据：R9_BATCH3_UI_CHAIN_EVIDENCE.md

### R9-5：素材与数据验证 ✅
- 素材 CLI 可用（discover/collect/verify/plan-apply/apply）
- 518 商品/500 有图片/54 盲盒
- 51 个概率版本；3357/3357 订单有 version_id（100%）
- 证据：R9_BATCH4_MATERIALS_EVIDENCE.md

### R9-6：locale/多币种/PWA/多站点/性能 ✅
- L01 三层 locale 一致性 83/83 通过
- 6 币种/4 汇率配置存在
- PWA 45/45 通过；多站点 52/52 通过
- 性能 17/19 通过（构建产物大小未达标）
- 证据：R9_BATCH5_LOCALE_PERF_EVIDENCE.md

### R9-7：TASKS.json 证据填写 ✅
- 28 个任务标记 SELF_TEST_PASS（所有条件满足）
- 17 个任务保持 TODO（未满足全部条件）
- validate_tasks.py 通过
- 状态统计：SELF_TEST_PASS 28 / TODO 17 / CODEX_ONLY 1 / BLOCKED 1 / DEPENDENCY_REVIEW 2

### R9-8：额外验证 ✅
- RBAC 四角色完整验证 21/21 通过（R6-P1-06）
- 生产安全验证 13/13 通过（R6-P2-03）
- 重抽回归验证 4/4 通过（B06）
- 行为回归保护验证 4/4 通过（Q01）
- 原五语调用键验证 982 个 $t() 调用（R6-P2-01）
- CSS/rpx 验证（R6-P2-02）
- 资金幂等验证（B05）
- 运营验证 7/8 通过（B04）
- 暗色模式验证 54/54 通过（E02）
- 多币种验证（L03）
- 扩展 locale 验证（E01）
- MySQL 迁移评估 121/121 通过（E05）
- 证据：R9_RBAC_EVIDENCE.md, R9_PROD_SECURITY_EVIDENCE.md, R9_REGRESSION_EVIDENCE.md

## 待 Codex 复验

### J04：独立复审
- Codex 独立复审 PASS/CONDITIONAL PASS/FAIL
- 失败 ID 返修复验
- Catpaw 不填独立通过

## 当前服务状态

- **API**：127.0.0.1:3399（r6 profile）
- **DB**：docs/evidence/r9-s01-2026-11-09T00-16-11/r9-test.db
- **Run ID**：r9-s01-2026-11-09T00-16-11

## 已知缺口

1. **Admin 93 页**：只有 18 个 Vue 页面，需扩展 75 个（R6-P1-07/V01）
2. **67 页视觉/响应式/键盘**：未完整验证（R6-P1-04/V01/V02/V03）
3. **九 locale 1177 条翻译**：ko-KR/pt-BR/ar-AE 各 1177 条未翻译（L02）
4. **构建产物优化**：106.94MB → <10MB（Q03）
5. **十玩法完整规则**：仅 Welfare 实现，其余 9 玩法页面缺失（B01）
6. **性能 INP/前后对照**：未完整采集（Q03）
7. **时区/夏令时**：未完整验证（L04）
8. **商城分类/用户信息**：缺失（B02/B03）

## 外部条件

- **X01**：原后台 93 页真实 DOM/像素对照（缺有效会话）
- **X02**：原图/外部全来源刷新（受限）
- **X03**：支付/邮件短信/OAuth 真实联调（受限）
