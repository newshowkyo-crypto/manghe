# R10原49项全景验收台账

当前明确未闭环22本地父项（17原TODO+5重开），另23自验父项待完整独立确认，3外部，J04本轮已审FAIL。不按文件/断言数量折算工作量百分比。

| ID | 提交自验 | 本轮独立 | 原完成条件 | 下一步/理由 |
|---|---|---|---|---|
| S00 | TODO | CONFIRMED_TODO | 统一历史声明与当前入口、完整台账及分母，保留旧证据 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| S01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 新一致性隔离库、合成fixture、代码hash、实际服务库身份及端口日志 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| S02 | TODO | CONFIRMED_TODO | 67原H5/93原后台/额外实现视图/接口/来源/locale覆盖映射 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| R6-P1-05 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 所有写测试显式配置与主库保护，缺配置及断言失败非零，92×10 fixture正常 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| R6-P0-01 | SELF_TEST_PASS | REOPEN | 重抽策略、两级概率、库存/资产/版本/hash/关联/审计、重复并发回滚；止损与完整实现分开 | 原费用/次数及原奖去向仍未确认；所谓并发中一个请求401，不能证明两个有效同主体请求的并发/事务；普通重抽进展保留 |
| R6-P1-06 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 实时角色/组规则，四角色与降级改组禁用改密撤销行为正确 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| R6-P2-03 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 生产调试限制、会话失效、日志脱敏、上传和资源权限，历史来源关联另见D02 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| R6-P1-01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 保险柜同ID往返、真实分页>100条、转赠/地址/发货/收货UI与DB一致 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| R6-P1-02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | API方法/路径/参数/响应契约逐项闭环，原8页错误及实际动作，无空200 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| B01 | TODO | CONFIRMED_TODO | 十类玩法清单逐个按原证据完成规则/参与/开奖或排行/结算及退出 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| B02 | TODO | CONFIRMED_TODO | 商城分类详情/订单/券/支付结果/售后与真实数据状态一致 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| B03 | TODO | CONFIRMED_TODO | 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置全部动作与边界 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| B04 | SELF_TEST_PASS | REOPEN | 签到/VIP/积分商城/礼物/团队/任务/奖励运营规则和产物 | 提交actual_current明确7/8通过且签到字段缺失，不能父项完整通过 |
| B05 | SELF_TEST_PASS | REOPEN | 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启 | 仅单次购买/重复开奖正常路径；引用证据明确资金幂等/并发回滚未测试，未满足全入口守恒及故障边界 |
| B06 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 回归已关闭适配器/-1/命名路由/普通仓库/收货兑券/8字段/充值及改密原反例 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| D01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 500奖品53盒逐值/图片/等级/运营关联，额外实体来源，不仅ID齐全 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| D02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 源快照与新运行版本转换/关联、不可变hash与订单归属、已知组及玩法验证 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| R6-P1-03 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 全字段来源与发布映射：缺文件/错URL/远程按钮逐项；三服务解码及实体核验 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| C01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 可复用CLI/README/配置/dry-run/plan-apply/apply，发现来源和实体字段追溯 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| C02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 本地HTTP异常fixture、双运行缓存/下载计数、resume/损坏恢复、真实转码和派生验证 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| C03 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 全素材状态口径、原图/去重/占位/失败分类；500逐条内容关联与字体音效动画等资源 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| R6-P1-07 | TODO | CONFIRMED_TODO | 93页原菜单动作/字段/过滤排序分页/角色/数据证据，不以157抽检代替 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| A01 | TODO | CONFIRMED_TODO | 专用统计/版本差异/审计/报表/地区海外风控/权限树/审批投诉/富文本/标签看板真实工作流 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| A02 | TODO | CONFIRMED_TODO | 素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| R6-P1-04 | TODO | CONFIRMED_TODO | 撤回95%及错误配色，67页同状态原图/DOM/样式/差图逐项测量 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| R6-P2-02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 有效CSS/rpx、实际组件令牌与原版布局；OpenBox/Warehouse金额一致 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| V01 | TODO | CONFIRMED_TODO | 67页功能/API/视觉/UX各维度证据，已有后台样本对照且范围准确 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| V02 | TODO | CONFIRMED_TODO | 响应式、安全区/键盘、空加载错误提交成功/失效状态、重试返回与防重复 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| V03 | TODO | CONFIRMED_TODO | 键盘焦点label/错误关联、点击目标、减弱动画/声音；原动画证据边界 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| R6-P2-01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 原五语实际调用键/参数，boxDetails/Warehouse修复，实页无露键 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| L01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | UI/业务字段/服务端错误/格式三层locale一致，全部页面含Admin硬编码清理 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| L02 | TODO | CONFIRMED_TODO | 五语术语与语义审校/参数复数长文案，核心UI链截图和请求lang | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| L03 | SELF_TEST_PASS | REOPEN | 至少5币种/国家绑定/汇率版本/零小数币种/舍入/历史成交及报表一致 | 提交actual_current明确零小数币种待验证；配置表存在不等于舍入/历史成交/报表全正确 |
| L04 | TODO | CONFIRMED_TODO | UTC/IANA/跨日夏令时与站点活动日切；年龄地区规则本地验证 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| Q01 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 行为回归保护的服务/适配局部收敛，输入schema/状态/归属/错误统一 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| Q02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 必要静态检查实际运行、查询/索引/分页/字段审查、依赖与构建产物检查 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| Q03 | TODO | CONFIRMED_TODO | 同条件性能前后LCP/INP/CLS/请求/包体/API P95，样本与目标差异解释 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| E01 | SELF_TEST_PASS | REOPEN | 四扩展locale es-ES/pt-BR/ko-KR/ar-AE加原五语、三层本地化与完整RTL | 仍各1177长英文值（pt-BR/ko-KR/ar-AE），与扩展locale翻译缺口0矛盾；RTL也未完整实页验收 |
| E02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 暗色模式及5动画配置/持久化/降级/结果一致，不改变原版默认 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| E03 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | PWA安装/图标/更新/离线壳与缓存策略，不缓存私人资产、不伪交易 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| E04 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 多站点/隔离/自动语言与手动覆盖、地区服务本地适配/fallback | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| E05 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | MySQL类型事务索引迁移评估/脚本/回滚，实测条件清楚，不切生产 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| J01 | TODO | CONFIRMED_TODO | 隔离配置后双构建/相关测试/92×10/两会员四角色/各玩法及完整UI链最终回归 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| J02 | SELF_TEST_PASS | PARTIAL_OR_EVIDENCE_REVIEW | 部署包与同源代理/媒体、配置模板、健康启停、备份恢复迁移回滚本地演练 | 保留已有自测和独立正常路径进展，尚未全部按原acceptance独立签完整通过；补实际动作/数据与机器证据 |
| J03 | TODO | CONFIRMED_TODO | 准确重算矩阵、五专项报告与唯一FINAL交付/证据索引，已知差异和依赖齐全 | 提交方也保留TODO，按原acceptance继续；纠正页数/文件数和API/UI口径错误 |
| J04 | CODEX_ONLY | REVIEW_COMPLETE_FAIL | Codex独立复审PASS/CONDITIONAL PASS/FAIL及失败ID返修复验；Catpaw不填独立通过 | R10本轮独立审查已完成FAIL，修复后复验 |
| X01 | BLOCKED | EXTERNAL_PENDING | 原后台93页完整真实DOM/像素对照；缺有效会话，本轮不尝试取得 | 对应外部条件保留，不扩大为本地任务阻塞 |
| X02 | DEPENDENCY_REVIEW | EXTERNAL_PENDING | 受限原图/外部全来源刷新：逐资源条件与状态，本地缓存和占位继续 | 对应外部条件保留，不扩大为本地任务阻塞 |
| X03 | DEPENDENCY_REVIEW | EXTERNAL_PENDING | 支付/邮件短信/OAuth/地域/承运真实联调逐供应商记条件，本地模拟适配继续 | 对应外部条件保留，不扩大为本地任务阻塞 |
