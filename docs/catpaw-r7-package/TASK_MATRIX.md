# R7全景剩余任务台账

保留原49个稳定ID；当前48项未完全闭环=45本地+3外部，J04已完成本轮独立审查（FAIL），修复后仍需再复验。
本地：15项有明确反证，30项完整证据不足。此计数不是新增缺陷数或等权工作量。

| ID | 阶段 | 原自验 | 本轮独立 | 完成条件（保留原范围） | 本轮发现/下一步 |
|---|---|---|---|---|---|
| S00 | 0 | TODO | FAIL | 统一历史声明与当前入口、完整台账及分母，保留旧证据 | 报告阶段全完与11个本地TODO矛盾，状态必须重算 |
| S01 | 0 | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 新一致性隔离库、合成fixture、代码hash、实际服务库身份及端口日志 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| S02 | 0 | TODO | FAIL | 67原H5/93原后台/额外实现视图/接口/来源/locale覆盖映射 | 67/93/10细表仍保留初始TODO，未完成逐行验收映射 |
| R6-P1-05 | 0 | TODO | FAIL | 所有写测试显式配置与主库保护，缺配置及断言失败非零，92×10 fixture正常 | getApiUrl缺配置仍默认3000；e2e只调用URL配置，未核验服务库身份 |
| R6-P0-01 | A | PASS | FAIL | 重抽策略、两级概率、库存/资产/版本/hash/关联/审计、重复并发回滚；止损与完整实现分开 | 重抽仍未复用drawOnce；按商品当前rate扁平加权，无库存扣减；version_id被误作已重抽标记 |
| R6-P1-06 | A | PASS | FAIL | 实时角色/组规则，四角色与降级改组禁用改密撤销行为正确 | parseRules将表/动作分别并集，丢失资源与动作配对；本地解析单测确认 |
| R6-P2-03 | A | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 生产调试限制、会话失效、日志脱敏、上传和资源权限，历史来源关联另见D02 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| R6-P1-01 | B | PASS | FAIL | 保险柜同ID往返、真实分页>100条、转赠/地址/发货/收货UI与DB一致 | 普通加载更多重复追加保险柜第一页，40行仅20唯一ID，本地执行实际loader确认 |
| R6-P1-02 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | API方法/路径/参数/响应契约逐项闭环，原8页错误及实际动作，无空200 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| B01 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 十类玩法清单逐个按原证据完成规则/参与/开奖或排行/结算及退出 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| B02 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 商城分类详情/订单/券/支付结果/售后与真实数据状态一致 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| B03 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置全部动作与边界 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| B04 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 签到/VIP/积分商城/礼物/团队/任务/奖励运营规则和产物 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| B05 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| B06 | B | TODO | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 回归已关闭适配器/-1/命名路由/普通仓库/收货兑券/8字段/充值及改密原反例 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| D01 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 500奖品53盒逐值/图片/等级/运营关联，额外实体来源，不仅ID齐全 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| D02 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 源快照与新运行版本转换/关联、不可变hash与订单归属、已知组及玩法验证 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| R6-P1-03 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 全字段来源与发布映射：缺文件/错URL/远程按钮逐项；三服务解码及实体核验 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| C01 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 可复用CLI/README/配置/dry-run/plan-apply/apply，发现来源和实体字段追溯 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| C02 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 本地HTTP异常fixture、双运行缓存/下载计数、resume/损坏恢复、真实转码和派生验证 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| C03 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 全素材状态口径、原图/去重/占位/失败分类；500逐条内容关联与字体音效动画等资源 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| R6-P1-07 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 93页原菜单动作/字段/过滤排序分页/角色/数据证据，不以157抽检代替 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| A01 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 专用统计/版本差异/审计/报表/地区海外风控/权限树/审批投诉/富文本/标签看板真实工作流 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| A02 | C | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| R6-P1-04 | D | PASS | FAIL | 撤回95%及错误配色，67页同状态原图/DOM/样式/差图逐项测量 | 112测试主要源码/基线存在性，没有67页同状态像素/DOM测量，不能宣称视觉通过 |
| R6-P2-02 | D | PASS | FAIL | 有效CSS/rpx、实际组件令牌与原版布局；OpenBox/Warehouse金额一致 | 浏览器CSS.supports(rpx)=false；OpenBox原值与Warehouse除100仍不一致 |
| V01 | D | PASS | FAIL | 67页功能/API/视觉/UX各维度证据，已有后台样本对照且范围准确 | 67/93细表未逐行验收，文件齐全与注册不能代表功能或视觉通过 |
| V02 | D | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 响应式、安全区/键盘、空加载错误提交成功/失效状态、重试返回与防重复 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| V03 | D | PASS | FAIL | 键盘焦点label/错误关联、点击目标、减弱动画/声音；原动画证据边界 | 把56/72rpx直接视为大于44px不成立，且浏览器原生rpx无效 |
| R6-P2-01 | E | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 原五语实际调用键/参数，boxDetails/Warehouse修复，实页无露键 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| L01 | E | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | UI/业务字段/服务端错误/格式三层locale一致，全部页面含Admin硬编码清理 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| L02 | E | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 五语术语与语义审校/参数复数长文案，核心UI链截图和请求lang | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| L03 | E | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 至少5币种/国家绑定/汇率版本/零小数币种/舍入/历史成交及报表一致 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| L04 | E | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | UTC/IANA/跨日夏令时与站点活动日切；年龄地区规则本地验证 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| Q01 | F | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 行为回归保护的服务/适配局部收敛，输入schema/状态/归属/错误统一 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| Q02 | F | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 必要静态检查实际运行、查询/索引/分页/字段审查、依赖与构建产物检查 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| Q03 | F | PASS | FAIL | 同条件性能前后LCP/INP/CLS/请求/包体/API P95，样本与目标差异解释 | 性能验证查WHERE/res.json/cache等关键词，没有LCP/INP/CLS/API P95前后量测 |
| E01 | G | PASS | FAIL | 四扩展locale es-ES/pt-BR/ko-KR/ar-AE加原五语、三层本地化与完整RTL | pt-BR/ko-KR/ar-AE各1177条长文本与英文逐字相同，不能称译文全覆盖 |
| E02 | G | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 暗色模式及5动画配置/持久化/降级/结果一致，不改变原版默认 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| E03 | G | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | PWA安装/图标/更新/离线壳与缓存策略，不缓存私人资产、不伪交易 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| E04 | G | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | 多站点/隔离/自动语言与手动覆盖、地区服务本地适配/fallback | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| E05 | G | PASS | NOT_ACCEPTED_EVIDENCE_INSUFFICIENT | MySQL类型事务索引迁移评估/脚本/回滚，实测条件清楚，不切生产 | 已有实现/局部自测未证明该上层任务全部验收条件；继续补缺口和真实证据，禁止推定模块全失败或全通过 |
| J01 | H | PASS | FAIL | 隔离配置后双构建/相关测试/92×10/两会员四角色/各玩法及完整UI链最终回归 | 最终回归用文件存在替代完整UI链，会员等级计数替代四后台角色，未实际92盒10次开奖 |
| J02 | H | PASS | FAIL | 部署包与同源代理/媒体、配置模板、健康启停、备份恢复迁移回滚本地演练 | 备份配置默认src/data/runtime.db与运行lib/db默认database/v6max.db不一致；stop按端口文本匹配杀PID，未核验归属；未执行恢复演练 |
| J03 | H | PASS | FAIL | 准确重算矩阵、五专项报告与唯一FINAL交付/证据索引，已知差异和依赖齐全 | FINAL仍声称未完成无并残留14页硬编码/格式化/素材223待办，与新报告冲突 |
| J04 | I | NOT_APPLICABLE_CODEX_ONLY | REVIEW_COMPLETE_FAIL | Codex独立复审PASS/CONDITIONAL PASS/FAIL及失败ID返修复验；Catpaw不填独立通过 | 本轮独立审查已执行，整体FAIL；下轮修复后再申请复验 |
| X01 | 外部 | BLOCKED | EXTERNAL_PENDING | 原后台93页完整真实DOM/像素对照；缺有效会话，本轮不尝试取得 | 保留逐项外部条件，不扩大为本地任务阻塞 |
| X02 | 外部 | DEPENDENCY_REVIEW | EXTERNAL_PENDING | 受限原图/外部全来源刷新：逐资源条件与状态，本地缓存和占位继续 | 保留逐项外部条件，不扩大为本地任务阻塞 |
| X03 | 外部 | DEPENDENCY_REVIEW | EXTERNAL_PENDING | 支付/邮件短信/OAuth/地域/承运真实联调逐供应商记条件，本地模拟适配继续 | 保留逐项外部条件，不扩大为本地任务阻塞 |
