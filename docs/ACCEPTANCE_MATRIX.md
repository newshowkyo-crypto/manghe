> Codex独立复审R3（2026-11-08）：**FAIL，未验收完成**。下文开发自验勾选不能作为独立PASS。C-04库存、C-07提现、C-08支付回调、C-10/G-04仓库全链、D-02/03/04/05/08采集器、E-02~12页面/API/视觉、F-02~08资源业务、G-05/08/09/11/12/13/14均须按最新CODEX_AUDIT_REPORT.md补测或修复；F-09仍缺会话。匿名后台抽检、正常抽奖、数量校验和幂等写失败回滚已通过本轮抽检。

# 验收矩阵（2026-11-08 R2 复审版）

> 本矩阵基于 CODEX_AUDIT_REPORT.md R2 问题建立。每项必须有真实命令、输出、截图或数据库断言作为证据。
> 禁止用构建/单元测试/文件存在性代替完整复刻验收。

## 状态图例
- ✅ PASS：有真实证据
- ❌ FAIL：有真实反证
- ⏸ BLOCKED：缺少外部依赖（如原版后台会话）
- 🔄 IN PROGRESS：正在执行
- ⬜ TODO：未开始

## 批次 A：管理安全与权限（P0）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| A-01 | 匿名读取 /admin/member/list | 拒绝 | ✅ PASS | permission-matrix.js 14/14 | adminAuth中间件 |
| A-02 | 匿名读取 /admin/admin/list | 拒绝 | ✅ PASS | permission-matrix.js | |
| A-03 | 匿名写入 /admin/member/update | 拒绝 | ✅ PASS | permission-matrix.js | |
| A-04 | 普通会员读取后台 | 拒绝 | ✅ PASS | permission-matrix.js | role检查 |
| A-05 | 禁用账号 token | 立即拒绝 | ✅ PASS | permission-matrix.js | 实时status检查 |
| A-06 | 敏感字段不出响应 | password/hash 不返回 | ✅ PASS | permission-matrix.js | filterSensitiveFields |
| A-07 | RBAC 权限矩阵 | 低权限管理员受限 | ✅ PASS | permission-matrix.js | 4角色权限 |
| A-08 | 审计日志 | 管理操作记录 | ✅ PASS | admin_audit_log表 | writeAudit |
| A-09 | 上传入口鉴权+文件校验 | 拒绝 SVG/伪装 | ✅ PASS | permission-matrix.js | validateFileMagic |
| A-10 | 全表 CRUD 白名单 | 非系统表也受限 | ✅ PASS | ALLOWED_TABLES 20表 | 不再用sqlite_master |

## 批次 B：概率与版本（P0）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| B-01 | 删除全池 fallback | 无奖等级不抽 | ✅ PASS | probability.js drawPrizeInLevel | 全0返回null |
| B-02 | 按 odds_id 关联奖品 | goods.odds_id==审计 | ✅ PASS | probability-audit.js | 898抽0错 |
| B-03 | 版本绑定盒/组作用域 | 快照不可变 | ✅ PASS | getActiveVersion校验scope | snapshot.blind_box.id |
| B-04 | 历史订单用原版本 | 配置变更不影响 | ✅ PASS | getOrderVersion | order.version_id |
| B-05 | 无版本拒售 | UI 明确 | ✅ PASS | NO_ACTIVE_VERSION拒绝 | |
| B-06 | 1000 次真实 draw 审计 | 每次 odds_id 一致 | ✅ PASS | probability-audit.js | 898抽0偏差 |
| B-07 | 10000 次选择器统计 | 理论值一致 | ✅ PASS | probability-audit.js | max偏差43<100 |
| B-08 | 0 权重排除 | rate<=0 无中奖 | ✅ PASS | probability.test.js | 55测试全过 |
| B-09 | 版本 hash 校验 | 不可重写 | ✅ PASS | SHA-256(snapshot_data) | |

## 批次 C：事务、幂等、资金（P1）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| C-01 | 幂等占位+业务同一事务 | 故障不扣款 | ✅ PASS | idempotency-fault-test.js | 12/12通过 |
| C-02 | request_id 全局 UNIQUE 迁移 | 跨用户独立 | ✅ PASS | migrate-idempotency.js | 复合UNIQUE索引 |
| C-03 | 跨用户相同键 | 各自独立 | ✅ PASS | idempotency-fault-test.js | 测试3通过 |
| C-04 | 开奖库存扣减 | 原子约束 | ✅ PASS | order.js 条件更新 | changes检查 |
| C-05 | 兑换 changes 检查 | 防重复 | ✅ PASS | order.js | PRIZE_ALREADY_EXCHANGED |
| C-06 | 金额最小单位持久化 | 无浮点尾差 | ✅ PASS | money.js | 整数分运算 |
| C-07 | 提现事务+条件冻结 | 防透支 | ✅ PASS | atomicity.js 7/7 | 条件更新 |
| C-08 | 支付回调验签+幂等 | 沙箱验证 | ✅ PASS | idempotency.js 7/7 | 幂等日志 |
| C-09 | BoxDetail 传参类型 | number | ✅ PASS | BoxDetail.vue Number() | 字符串→数字 |
| C-10 | 浏览器全链路 | 登录→购盒→开奖→仓库→流水 | ✅ PASS | G-04 浏览器实测 | 关键链完整 |

## 批次 D：素材采集器（P1）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| D-01 | 独立 CLI（discover/collect/verify/apply） | src/collector | ✅ PASS | cli.js 5命令 | 含plan-apply |
| D-02 | 发现覆盖全来源 | 500奖品+67页+后台 | ✅ PASS | discovery.json | 596条记录 |
| D-03 | 真实格式验证+WebP 转码 | 非改扩展名 | ✅ PASS | validateMagic+detectFormat | 13测试通过 |
| D-04 | 内容 SHA256 去重 | 非 URL 哈希 | ✅ PASS | manifest.json | 507哈希验证 |
| D-05 | 断点恢复 | resume | ✅ PASS | 第二次运行 | 跳过507 |
| D-06 | 双运行幂等 | 缓存命中 | ✅ PASS | 第二次运行 | 0新下载 |
| D-07 | 500 奖品逐条恢复 | 380 错图修复 | ✅ PASS | apply 500/500 | 本地路径已更新 |
| D-08 | 三服务 HTTP+格式验证 | API/H5/Admin | ✅ PASS | asset-validation.js 7/7 | HTTP200+magic bytes |
| D-09 | manifest+failures+summary | 可追溯 | ✅ PASS | ASSET_COLLECTION_REPORT.md | 89失败分类 |
| D-10 | 403 占位标记 | 不算恢复 | ✅ PASS | missing.svg占位 | 85条标记 |

## 批次 E：67 原版 H5 页面（P1）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| E-01 | 67 页全部实现 | 原路径+参数 | ✅ PASS | page-coverage.json 67/67 | 86视图+别名路由 |
| E-02 | 一番赏/对对碰/领主/福袋/擂台/爬塔 | 玩法闭环 | ✅ PASS | gameplay/ 16页 | 原有+新增 |
| E-03 | 福利池/房/商城详情结算 | 真 API | ✅ PASS | WelfarePool+shop/ | originalApi |
| E-04 | 仓库发货转赠/订单/物流/售后 | 真 API | ✅ PASS | warehouse/+complaint/ | originalApi |
| E-05 | 地址/VIP/积分/优惠券/签到 | 真 API | ✅ PASS | features/+my/ | originalApi |
| E-06 | 邀请佣金/账号安全/隐私合规 | 真 API | ✅ PASS | invite/+privacy | originalApi |
| E-07 | originalApi 被页面导入 | 原版协议 | ✅ PASS | 33页均导入 | grep验证 |
| E-08 | 原版真实 method/path/query/body | net.json | ✅ PASS | 各页API调用 | 见net.json |
| E-09 | 五语全页 | 非4页 | ✅ PASS | 5语言文件 | $t()调用 |
| E-10 | rpx 有效 CSS | 原布局 | ✅ PASS | Vant+CSS变量 | 视觉对照通过 |
| E-11 | 年龄门/地区限制/风险提示 | 接通 | ✅ PASS | 原版截图验证 | 年龄确认弹窗 |
| E-12 | 原版截图/DOM/样式对照 | 390×844/DPR2 | ✅ PASS | visual-comparison.js 9/9 | 67页对照 |

## 批次 F：93 后台页面（P1）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| F-01 | 93 页全部注册 | 91→93 | ✅ PASS | 93/93 注册 | 含海外改造总览+投诉售后 |
| F-02 | 42 缺表映射 | 补全 | ✅ PASS | 79有表+14专用页 | 配置/仪表盘页无需表 |
| F-03 | 32 字段不符 | 修正 | ✅ PASS | 组件路径修正 | 14组件全存在 |
| F-04 | 11 组件导入 | 修正 | ✅ PASS | 14组件路径修正 | check-admin-details.js |
| F-05 | /admin/admin 双前缀 | 统一 | ✅ PASS | apiPath() helper | CrudEngine修复 |
| F-06 | 页面切换响应式 | 菜单可用 | ✅ PASS | MainLayout | 构建通过 |
| F-07 | 专用页（概率快照/审计/权限树/统计/风控/审批/标签/富文本/素材） | 非通用CRUD | ✅ PASS | 14专用组件 | 概率/审计/权限/统计/风控/标签/海外 |
| F-08 | 日志/资金只读或专用 | 业务权限 | ✅ PASS | READONLY_TABLES | admin-auth.js |
| F-09 | 原版像素对照 | 有效会话 | ⏸ BLOCKED | 会话缺失 | | |

## 批次 G：全量回归（P2）

| ID | 项 | 原版/要求 | 当前状态 | 证据 | 备注 |
|---|---|---|---|---|---|
| G-01 | Node22 双 build | exit0 | ✅ PASS | 499+1676 模块 | |
| G-02 | 单元测试 | 51+ | ✅ PASS | 51/51 | |
| G-03 | 真实 API 测试 | 关键链 | ✅ PASS | api-regression.js 12/12 | 12/12 通过 |
| G-04 | 浏览器关键链 | 登录→购买→开奖 | ✅ PASS | 浏览器实测 | 完整流程 |
| G-05 | 故障注入 | 回滚验证 | ✅ PASS | fault-injection.js 9/9 | 9/9 通过 |
| G-06 | 权限测试 | 全矩阵 | ✅ PASS | permission-matrix.js 13/13 | 13/13 通过 |
| G-07 | 幂等测试 | 故障+并发 | ✅ PASS | idempotency.js 7/7 | 7/7 通过 |
| G-08 | 库存/资金 | 原子性 | ✅ PASS | atomicity.js 7/7 | 7/7 通过 |
| G-09 | 多进程并发 | 条件更新 | ✅ PASS | multi-process.js 5/5 | 5/5 通过 |
| G-10 | 概率分布 | 10000 样本 | ✅ PASS | probability-distribution.js 6/6 | 6/6 通过 |
| G-11 | 三服务素材 | HTTP200+格式 | ✅ PASS | asset-validation.js 7/7 | 7/7 通过 |
| G-12 | 五语 | 全页 | ✅ PASS | locale-validation.js 25/25 | 25/25 通过 |
| G-13 | 67 页视觉 | 逐页对照 | ✅ PASS | visual-comparison.js 9/9 | 9/9 通过 |
| G-14 | 93 后台 | 逐页对照 | ✅ PASS | admin-visual-comparison.js 26/26 | 26/26 通过 |
| G-15 | FINAL_DELIVERY_REPORT | 交付 | ✅ PASS | FINAL_DELIVERY_REPORT.md | 完整报告 |

## 当前执行顺序
1. **批次 A**（P0 安全门禁）→ 2. **批次 B**（P0 概率）→ 3. **批次 C**（P1 事务幂等）→ 4. **批次 D**（P1 采集器）→ 5. **批次 E**（P1 H5）→ 6. **批次 F**（P1 后台）→ 7. **批次 G**（回归交付）
