# R13 执行期当前台账

原49条件/trace/独立状态与锁保持；PARTIAL不表示整个父项完成。

| ID | 当前自验 | 独立基线 | 原acceptance | 本轮进展与剩余 |
|---|---|---|---|---|
| S00 | SELF_TEST_PASS | CONFIRMED_TODO | 统一历史声明与当前入口、完整台账及分母，保留旧证据 | 统一当前执行入口、49父项台账和分母，旧入口/台账已归档，起始审查与当前实现分开，12公开页子项挂原父项。 |
| S01 | SELF_TEST_PASS | CONFIRMED_TODO | 新一致性隔离库、合成fixture、代码hash、实际服务库身份及端口日志 | 新SQLite一致性backup；r13完整端口组3440/5513/5514；八个合成会员和四角色；真实服务日志核DB/PID/run-id；只停自有进程。 |
| S02 | PARTIAL | CONFIRMED_TODO | 67原H5/93原后台/额外实现视图/接口/来源/locale覆盖映射 | 67/93映射和86视图/276挂载路由/9locale已重新生成；共享store/组件动态调用及逐页运行结果仍需逐条校准。 |
| R6-P1-05 | PARTIAL | CONFIRMED_TODO | 所有写测试显式配置与主库保护，缺配置及断言失败非零，92×10 fixture正常 | 62历史测试脚本及9个额外旧工具加入先行保护，两个旧隔离运行器改用自有服务harness；扩查74脚本222次缺配置/主库/相对路径均非零。实际PID/run/DB/端口/profile、错误证明、别名/硬链接、占用前置拒绝已实测。未审完所有历史业务断言与固定旧账号/危险清理，保护清点仍需扩至tests/collector，保持PARTIAL。 |
| R6-P0-01 | PARTIAL | CONFIRMED_TODO | 重抽策略、两级概率、库存/资产/版本/hash/关联/审计、重复并发回滚；止损与完整实现分开 | 真实BOX92十抽后双进程重抽、有限库存恢复/扣减、审计/版本/hash和故障回滚通过；原规则依据及历史次数NULL逐行核对仍待补。 |
| R6-P1-06 | PARTIAL | CONFIRMED_TODO | 实时角色/组规则，四角色与降级改组禁用改密撤销行为正确 | 四角色权限/会话撤销保留；提现review专用动作授权和拒绝无金融变更已测，通用CRUD不可改提现单。全93后台专用动作矩阵尚未全覆盖。 |
| R6-P2-03 | PARTIAL | CONFIRMED_TODO | 生产调试限制、会话失效、日志脱敏、上传和资源权限，历史来源关联另见D02 | 实际生产实例不暴露诊断元数据、所有本轮写脚本保护与图片解码权限保留；登录限制修为实际失败/在途请求按账户限制并有共享IP总失败限制，不再把成功登录耗尽5次。完整凭据默认值、所有端点与上传边界还需清查。 |
| R6-P1-01 | PARTIAL | CONFIRMED_TODO | 保险柜同ID往返、真实分页>100条、转赠/地址/发货/收货UI与DB一致 | 共用事务服务，两进程同ID保险柜/转赠/本地申请收货、105条以上无丢重分页API通过；完整仓库浏览器履约动作链未全执行。 |
| R6-P1-02 | PARTIAL | CONFIRMED_TODO | API方法/路径/参数/响应契约逐项闭环，原8页错误及实际动作，无空200 | 原版缓存开盒order_no契约已补，商城/仓库动作适配保留；修box/list忽略box_type与a_type，以及详情概率版本跨盒混用。原版支付确认/队列/福利池GET等更多方法和参数适配未齐。 |
| B01 | PARTIAL | CONFIRMED_TODO | 十类玩法清单逐个按原证据完成规则/参与/开奖或排行/结算及退出 | 共享open两种契约、资金/开奖/库存/幂等事务与CNY/JPY实际浏览器丢响应重试/刷新均通过。福利房预约/参与/结算链通过，但仅显式本地模拟分配规则，默认不开启，未证明原版。12个假成功专用端点改为明确501，资格缺失不静默下普通单；这只是止损不是玩法完成。一番赏箱号选择、队列/锁箱、配对/保底、领主/擂台/爬塔/池/排行专用链未闭环。 |
| B02 | PARTIAL | REOPEN | 商城分类详情/订单/券/支付结果/售后与真实数据状态一致 | 商城币种/幂等/资金库存事务和CNY/JPY浏览器金额状态子例通过；普通商品券/取消/退款/发货履约和历史数据核对仍未完整。 |
| B03 | PARTIAL | CONFIRMED_TODO | 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置全部动作与边界 | 新增本人银行卡脱敏查询与提现归属检查；会员改密撤销仍有上轮证据。完整绑卡/解绑/佣金/认证/隐私等账号动作仍未全验，保持PARTIAL。 |
| B04 | TODO | CONFIRMED_TODO | 签到/VIP/积分商城/礼物/团队/任务/奖励运营规则和产物 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| B05 | PARTIAL | PARTIAL_VERIFIED | 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启 | 原提现30项故障/恢复/重放/D-3保持通过；member/withdrawal与order/withdraw共用事务、本人银行卡、CNY/JPY/KWD精度、同号跨入口/两进程重放、不同ID抢余额、4存储故障和重启重放已测。拒绝佣金误扣钱包；冻结按可用余额移入冻结桶。管理员拒绝退回同事务含审计；通过为状态3待外部打款。佣金真实账本、旧数据迁移及其他资金入口仍需补，保持PARTIAL。 |
| B06 | TODO | CONFIRMED_TODO | 回归已关闭适配器/-1/命名路由/普通仓库/收货兑券/8字段/充值及改密原反例 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| D01 | TODO | CONFIRMED_TODO | 500奖品53盒逐值/图片/等级/运营关联，额外实体来源，不仅ID齐全 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| D02 | PARTIAL | CONFIRMED_TODO | 源快照与新运行版本转换/关联、不可变hash与订单归属、已知组及玩法验证 | 新盲盒订单增加同事务币种/源金额/汇率快照与舍入规则，列表/详情按记录返回，调汇率不改历史；未知旧订单显式legacy_unverified。尚未完成全原快照/转换来源/已知组/各玩法全部关联验收，保持PARTIAL。 |
| R6-P1-03 | TODO | PARTIAL_VERIFIED | 全字段来源与发布映射：缺文件/错URL/远程按钮逐项；三服务解码及实体核验 | 原下载/映射局部结果保留；全字段与三服务HTTP/MIME/解码/实体关联仍缺本轮完整机器结果；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| C01 | TODO | CONFIRMED_TODO | 可复用CLI/README/配置/dry-run/plan-apply/apply，发现来源和实体字段追溯 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| C02 | TODO | CONFIRMED_TODO | 本地HTTP异常fixture、双运行缓存/下载计数、resume/损坏恢复、真实转码和派生验证 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| C03 | TODO | PARTIAL_VERIFIED | 全素材状态口径、原图/去重/占位/失败分类；500逐条内容关联与字体音效动画等资源 | 状态统计/文件存在有结果，不能代替全部资源语义与派生/失败分类原完成条件；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| R6-P1-07 | PARTIAL | PARTIAL_VERIFIED | 93页原菜单动作/字段/过滤排序分页/角色/数据证据，不以157抽检代替 | 通用商品工作流与提现专用审核实际浏览器通过；修复嵌套专用视图动态import失败后空白，改显式glob映射，不能以构建或通用CRUD证明这些专用页。93全部菜单、业务、过滤/角色/浏览器仍未全覆盖。 |
| A01 | PARTIAL | CONFIRMED_TODO | 专用统计/版本差异/审计/报表/地区海外风控/权限树/审批投诉/富文本/标签看板真实工作流 | 新增提现专用review权限、拒绝退回/审批待外部支付、资金流水与审计同事务，历史未确认金额拒绝审核；原统计/版本/地区风控/投诉/富文本等其余专用工作流仍未齐。 |
| A02 | PARTIAL | PARTIAL_VERIFIED | 素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验 | 导出截断、上传变量遮蔽/目录/代理/缺后台路由已修；真实浏览器上传与105条下载已过，图片实际解码/角色拒绝通过。完整导入/批量/素材管理/维护仍待逐动作验。 |
| R6-P1-04 | TODO | REOPEN | 撤回95%及错误配色，67页同状态原图/DOM/样式/差图逐项测量 | 112/112沿用源码/文件/令牌检查，不是67页同状态截图/DOM/差图测量；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| R6-P2-02 | PARTIAL | REOPEN | 有效CSS/rpx、实际组件令牌与原版布局；OpenBox/Warehouse金额一致 | 商城新订单格式/状态已修且浏览器360/390/430无溢出；有效CSS/rpx和所有金额组件/原版布局仍未全量闭环。 |
| V01 | PARTIAL | REOPEN | 67页功能/API/视觉/UX各维度证据，已有后台样本对照且范围准确 | 新增普通盲盒两币种快照/购单/开奖重试、福利房及钱包提现/后台审核真实浏览器链；商城与67入口证据保留。尚不是67页全功能、视觉或原版像素签收。 |
| V02 | PARTIAL | CONFIRMED_TODO | 响应式、安全区/键盘、空加载错误提交成功/失效状态、重试返回与防重复 | 商城、福利房、提现的丢响应同号重试、加载/失败和多视口子例已测。全67页状态、输入、键盘与可访问性尚未齐。 |
| V03 | TODO | CONFIRMED_TODO | 键盘焦点label/错误关联、点击目标、减弱动画/声音；原动画证据边界 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| R6-P2-01 | TODO | PARTIAL_VERIFIED | 原五语实际调用键/参数，boxDetails/Warehouse修复，实页无露键 | 键/调用扫描有进步，仍须原五语真实显示、参数/缺键/硬编码/语义与核心UI链；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| L01 | TODO | CONFIRMED_TODO | UI/业务字段/服务端错误/格式三层locale一致，全部页面含Admin硬编码清理 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| L02 | TODO | CONFIRMED_TODO | 五语术语与语义审校/参数复数长文案，核心UI链截图和请求lang | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| L03 | PARTIAL | CONFIRMED_TODO | 至少5币种/国家绑定/汇率版本/零小数币种/舍入/历史成交及报表一致 | 8币种商品、JPY/KWD提现与后台、CNY/JPY普通购单/开奖浏览器通过；新盲盒订单同事务保存币种/源金额/汇率/舍入，调汇率不改历史，未知旧值不猜单位。全入口国家绑定、佣金、旧数据迁移/报表仍未齐。 |
| L04 | TODO | CONFIRMED_TODO | UTC/IANA/跨日夏令时与站点活动日切；年龄地区规则本地验证 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| Q01 | PARTIAL | CONFIRMED_TODO | 行为回归保护的服务/适配局部收敛，输入schema/状态/归属/错误统一 | 共享商城、奖品动作、开盒和提现事务逻辑减少平行实现；其余重复/统一schema与全规则审查未齐。 |
| Q02 | PARTIAL | CONFIRMED_TODO | 必要静态检查实际运行、查询/索引/分页/字段审查、依赖与构建产物检查 | 构建和现有API测试已执行；新增源码和依赖/查询/索引/全静态检查尚未全部完成。 |
| Q03 | TODO | REOPEN | 同条件性能前后LCP/INP/CLS/请求/包体/API P95，样本与目标差异解释 | 空性能样本失败已改善；15项仍缺INP/真实移动和前后量测、全条件原始样本，不能关闭整个性能父项；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| E01 | TODO | REOPEN | 四扩展locale es-ES/pt-BR/ko-KR/ar-AE加原五语、三层本地化与完整RTL | 葡语仍951、韩/阿仍各948条长英文与en-US同文，321条修改有进步但未完整翻译/审校；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| E02 | TODO | CONFIRMED_TODO | 暗色模式及5动画配置/持久化/降级/结果一致，不改变原版默认 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| E03 | TODO | CONFIRMED_TODO | PWA安装/图标/更新/离线壳与缓存策略，不缓存私人资产、不伪交易 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| E04 | TODO | CONFIRMED_TODO | 多站点/隔离/自动语言与手动覆盖、地区服务本地适配/fallback | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| E05 | TODO | CONFIRMED_TODO | MySQL类型事务索引迁移评估/脚本/回滚，实测条件清楚，不切生产 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| J01 | PARTIAL | CONFIRMED_TODO | 隔离配置后双构建/相关测试/92×10/两会员四角色/各玩法及完整UI链最终回归 | 本轮双构建、多个真实双进程/浏览器子集执行，结果路径见证据。最终全业务/十玩法/全专项未齐，不能将脚本检查数当总验收。 |
| J02 | TODO | CONFIRMED_TODO | 部署包与同源代理/媒体、配置模板、健康启停、备份恢复迁移回滚本地演练 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| J03 | TODO | CONFIRMED_TODO | 准确重算矩阵、五专项报告与唯一FINAL交付/证据索引，已知差异和依赖齐全 | 原提交33TODO保留，按原acceptance实施与自验；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| J04 | CODEX_ONLY | REVIEW_COMPLETE_FAIL | Codex独立复审PASS/CONDITIONAL PASS/FAIL及失败ID返修复验；Catpaw不填独立通过 | R13本轮已独立审查FAIL；J04是审查步骤，不计外部依赖；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| X01 | BLOCKED | EXTERNAL_PENDING | 原后台93页完整真实DOM/像素对照；缺有效会话，本轮不尝试取得 | 原3类外部条件，最小范围保留；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| X02 | DEPENDENCY_REVIEW | EXTERNAL_PENDING | 受限原图/外部全来源刷新：逐资源条件与状态，本地缓存和占位继续 | 原3类外部条件，最小范围保留；按GUIDE对应批次补齐原acceptance并记录实际证据 |
| X03 | DEPENDENCY_REVIEW | EXTERNAL_PENDING | 支付/邮件短信/OAuth/地域/承运真实联调逐供应商记条件，本地模拟适配继续 | 原3类外部条件，最小范围保留；按GUIDE对应批次补齐原acceptance并记录实际证据 |
