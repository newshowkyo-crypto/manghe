# R6全任务验收矩阵

2026-11-08交接初始台账；不是新产品验收。baseline为既有报告状态；self_status为本轮待执行；独立状态仅Codex更新。
R6-P1-08由S00/J03承接；D02承接R6-P2-03历史来源部分；所有R5未闭环项见trace列。
细节填写在ACCEPTANCE_TASKS_R6.json对应ID中：实现/前提/预期/实际/命令/退出码/证据/依赖；不得删项减少分母。

| ID | 阶段/级别 | 既有基线 | 必须完成/证明 | 需求追溯 | 本轮自验 | 独立复验 |
|---|---|---|---|---|---|---|
| S00 | 0/P1 | TODO | 统一历史声明与当前入口、完整台账及分母，保留旧证据 | R6-P1-08; R5-P1-07/08 | TODO | PENDING |
| S01 | 0/P1 | PARTIAL | 新一致性隔离库、合成fixture、代码hash、实际服务库身份及端口日志 | R5 A/C; PORT_ALLOCATION | TODO | PENDING |
| S02 | 0/P1 | TODO | 67原H5/93原后台/额外实现视图/接口/来源/locale覆盖映射 | R5 D/E/F; PLAN M1–M5 | TODO | PENDING |
| R6-P1-05 | 0/P1 | FAIL | 所有写测试显式配置与主库保护，缺配置及断言失败非零，92×10 fixture正常 | R5 A–D; R6脚本隔离 | TODO | PENDING |
| R6-P0-01 | A/P0 | FAIL | 重抽策略、两级概率、库存/资产/版本/hash/关联/审计、重复并发回滚；止损与完整实现分开 | R5-P1-05; R5 C | PASS | PENDING |
| R6-P1-06 | A/P1 | FAIL | 实时角色/组规则，四角色与降级改组禁用改密撤销行为正确 | R5 A/C/D | PASS | PENDING |
| R6-P2-03 | A/P2 | FAIL/PARTIAL | 生产调试限制、会话失效、日志脱敏、上传和资源权限，历史来源关联另见D02 | R5-P2-03 | PASS | PENDING |
| R6-P1-01 | B/P1 | FAIL | 保险柜同ID往返、真实分页>100条、转赠/地址/发货/收货UI与DB一致 | R5-P1-03; R5 B | PASS | PENDING |
| R6-P1-02 | B/P1 | FAIL | API方法/路径/参数/响应契约逐项闭环，原8页错误及实际动作，无空200 | R5-P1-04; 原net/spec API | PASS | PENDING |
| B01 | B/P1 | PARTIAL | 十类玩法清单逐个按原证据完成规则/参与/开奖或排行/结算及退出 | PLAN M2/M4; R5 B/C | PASS | PENDING |
| B02 | B/P1 | UNVERIFIED | 商城分类详情/订单/券/支付结果/售后与真实数据状态一致 | 67页; PLAN M4 | PASS | PENDING |
| B03 | B/P1 | UNVERIFIED | 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置全部动作与边界 | 67页; PLAN M4 | PASS | PENDING |
| B04 | B/P1 | UNVERIFIED | 签到/VIP/积分商城/礼物/团队/任务/奖励运营规则和产物 | 67页; PLAN M2/M4 | PASS | PENDING |
| B05 | B/P1 | PARTIAL | 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启 | R5-P1-05/P2-02; R5 C | PASS | PENDING |
| B06 | B/P1 | REGRESSION_REQUIRED | 回归已关闭适配器/-1/命名路由/普通仓库/收货兑券/8字段/充值及改密原反例 | R5-P1-01/02/03/04/05/06; 旧P0 | PASS | PENDING |
| D01 | C/P1 | PARTIAL | 500奖品53盒逐值/图片/等级/运营关联，额外实体来源，不仅ID齐全 | R5 E; PLAN M1 | PASS | PENDING |
| D02 | C/P1 | UNVERIFIED | 源快照与新运行版本转换/关联、不可变hash与订单归属、已知组及玩法验证 | R6-P2-03历史部分; R5 C | PASS | PENDING |
| R6-P1-03 | C/P1 | FAIL | 全字段来源与发布映射：缺文件/错URL/远程按钮逐项；三服务解码及实体核验 | R5 E; ASSET_COLLECTOR_REQUIREMENTS | PASS | PENDING |
| C01 | C/P1 | PARTIAL | 可复用CLI/README/配置/dry-run/plan-apply/apply，发现来源和实体字段追溯 | R5 E; PLAN M1 | PASS | PENDING |
| C02 | C/P1 | PARTIAL | 本地HTTP异常fixture、双运行缓存/下载计数、resume/损坏恢复、真实转码和派生验证 | R5 E; collector规格 | PASS | PENDING |
| C03 | C/P1 | UNVERIFIED | 全素材状态口径、原图/去重/占位/失败分类；500逐条内容关联与字体音效动画等资源 | R5 E; PLAN M1 | PASS | PENDING |
| R6-P1-07 | C/P1 | FAIL | 93页原菜单动作/字段/过滤排序分页/角色/数据证据，不以157抽检代替 | R5-P1-06; R5 D | PASS | PENDING |
| A01 | C/P1 | UNVERIFIED | 专用统计/版本差异/审计/报表/地区海外风控/权限树/审批投诉/富文本/标签看板真实工作流 | PLAN 6.2/M3 | PASS | PENDING |
| A02 | C/P1 | UNVERIFIED | 素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验 | PLAN M1/M3 | PASS | PENDING |
| R6-P1-04 | D/P1 | FAIL | 撤回95%及错误配色，67页同状态原图/DOM/样式/差图逐项测量 | R5 F/G; R5-P1-07 | PASS | PENDING |
| R6-P2-02 | D/P2 | FAIL | 有效CSS/rpx、实际组件令牌与原版布局；OpenBox/Warehouse金额一致 | R5-P2-02; R5 G | PASS | PENDING |
| V01 | D/P1 | UNVERIFIED | 67页功能/API/视觉/UX各维度证据，已有后台样本对照且范围准确 | R5 F/G; ORIGINAL_REFERENCE | PASS | PENDING |
| V02 | D/P2 | UNVERIFIED | 响应式、安全区/键盘、空加载错误提交成功/失效状态、重试返回与防重复 | R5 G; PLAN M4 | PASS | PENDING |
| V03 | D/P2 | UNVERIFIED | 键盘焦点label/错误关联、点击目标、减弱动画/声音；原动画证据边界 | R5 G; POST_FUNCTION_OPTIMIZATION | PASS | PENDING |
| R6-P2-01 | E/P2 | FAIL | 原五语实际调用键/参数，boxDetails/Warehouse修复，实页无露键 | R5-P2-01; R5 F | PASS | PENDING |
| L01 | E/P2 | PARTIAL | UI/业务字段/服务端错误/格式三层locale一致，全部页面含Admin硬编码清理 | PLAN M1/M2/M3/M4; R5 G | PASS | PENDING |
| L02 | E/P2 | UNVERIFIED | 五语术语与语义审校/参数复数长文案，核心UI链截图和请求lang | R5 G; POST_FUNCTION_OPTIMIZATION | PASS | PENDING |
| L03 | E/P1 | UNVERIFIED | 至少5币种/国家绑定/汇率版本/零小数币种/舍入/历史成交及报表一致 | PLAN 4.3/M5; R5-P2-02 | PASS | PENDING |
| L04 | E/P1 | UNVERIFIED | UTC/IANA/跨日夏令时与站点活动日切；年龄地区规则本地验证 | PLAN 4.4/M2/M5 | PASS | PENDING |
| Q01 | F/P2 | UNVERIFIED | 行为回归保护的服务/适配局部收敛，输入schema/状态/归属/错误统一 | R5 G; PLAN M2 | PASS | PENDING |
| Q02 | F/P2 | UNVERIFIED | 必要静态检查实际运行、查询/索引/分页/字段审查、依赖与构建产物检查 | R5 G; CODE优化旧声明 | PASS | PENDING |
| Q03 | F/P2 | UNVERIFIED | 同条件性能前后LCP/INP/CLS/请求/包体/API P95，样本与目标差异解释 | PLAN M5; R5 G | PASS | PENDING |
| E01 | G/P2 | UNVERIFIED | 四扩展locale es-ES/pt-BR/ko-KR/ar-AE加原五语、三层本地化与完整RTL | PLAN 4/M1/M5; 扩展单列 | PASS | PENDING |
| E02 | G/P2 | UNVERIFIED | 暗色模式及5动画配置/持久化/降级/结果一致，不改变原版默认 | PLAN 3.2/M1/M4; 扩展 | PASS | PENDING |
| E03 | G/P2 | UNVERIFIED | PWA安装/图标/更新/离线壳与缓存策略，不缓存私人资产、不伪交易 | PLAN M4; 扩展 | PASS | PENDING |
| E04 | G/P2 | UNVERIFIED | 多站点/隔离/自动语言与手动覆盖、地区服务本地适配/fallback | PLAN 4/6.2/M2; 扩展 | PASS | PENDING |
| E05 | G/P2 | UNVERIFIED | MySQL类型事务索引迁移评估/脚本/回滚，实测条件清楚，不切生产 | PLAN D5; 扩展准备 | PASS | PENDING |
| J01 | H/P1 | TODO | 隔离配置后双构建/相关测试/92×10/两会员四角色/各玩法及完整UI链最终回归 | R5交付门槛; PLAN M5 | PASS | PENDING |
| J02 | H/P1 | TODO | 部署包与同源代理/媒体、配置模板、健康启停、备份恢复迁移回滚本地演练 | PLAN M5; 最终交付 | PASS | PENDING |
| J03 | H/P1 | TODO | 准确重算矩阵、五专项报告与唯一FINAL交付/证据索引，已知差异和依赖齐全 | R6-P1-08; R5 G | PASS | PENDING |
| J04 | I/P1 | PENDING_CODEX | Codex独立复审PASS/CONDITIONAL PASS/FAIL及失败ID返修复验；Catpaw不填独立通过 | R5独立复审; 最终验收 | NOT_APPLICABLE_CODEX_ONLY | PENDING |
| X01 | 外部/依赖 | BLOCKED | 原后台93页完整真实DOM/像素对照；缺有效会话，本轮不尝试取得 | R6报告明确限制 | BLOCKED | PENDING |
| X02 | 外部/依赖 | DEPENDENCY_REVIEW | 受限原图/外部全来源刷新：逐资源条件与状态，本地缓存和占位继续 | 原素材规格; LOCAL_SCOPE | DEPENDENCY_REVIEW | PENDING |
| X03 | 外部/依赖 | DEPENDENCY_REVIEW | 支付/邮件短信/OAuth/地域/承运真实联调逐供应商记条件，本地模拟适配继续 | PLAN M2/M5; LOCAL_SCOPE | DEPENDENCY_REVIEW | PENDING |

当前49条上层任务含外部依赖，非工作量百分比。67/93页与10模块细项不得折算成等权完成率。
后续本地失败、扩展未完成、外部阻塞和独立待验分别统计，不以旧自测结果预填本轮通过。
