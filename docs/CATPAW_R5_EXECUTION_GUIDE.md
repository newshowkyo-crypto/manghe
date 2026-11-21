# R5 修复与后续优化执行指导

版本：2026-11-08。事实基线：CODEX_AUDIT_REPORT.md的R5独立报告，FAIL。配套约束：CATPAW_HANDOFF_CONSTRAINTS.md。

## 1. 先读取与校准

完整读取本指导、约束、R5报告，然后读取ORIGINAL_REFERENCE、CODEX_AUDIT_HANDOFF、CONTEXT、PROGRESS、ARCHITECTURE、PLAN_FULL及spec/design/tokens.md、spec/api/h5_real_endpoints.md、spec/backend/admin_menu.md、spec/frontend/h5_pages.md、spec/assets/harvest.md。

POST_FUNCTION_OPTIMIZATION_PLAN.md用于阶段参考，其中R4当前问题、旧键数按R5和实际代码校准，不能照抄为新事实。旧充值/无验证码重置反例本轮已关闭，保留回归，不无依据重开。

原版证据入口：

- E:/逆向/github/v6max-probe/h5.js、chunks/、admin_menu.json、admin_pages/。
- E:/逆向/1/src/probe/out/h5/<页面>/viewport.png、shot.png、dom.json、net.json、tokens.json。
- E:/逆向/1/src/probe/locales/、assets/data/source_goods.json。
- docs/audit-evidence-r5-20261108/为独立复现证据，只读复核，不覆盖旧结果。

记录代码版本（非Git则关键文件hash）、工具版本、当前服务和只读主库路径；创建docs/evidence/<run-id>/与隔离库。列出已读文件、基线差异和任务表，然后立即实施，不停在计划。

## 2. 批次与门槛

| 批次 | 任务 | 必需验收 |
|---|---|---|
| A | R5-P1-01，适配器身份旁路 | 枚举私有路由与实际挂载链；匿名、伪造/过期Token、禁用会员、两会员、四种实际后台角色；资料/订单/流水隔离，无他人数据，不只测一条新接口 |
| B | R5-P1-02/03/04，购买/仓库/8入口 | stock=-1/0/正数的API与按钮一致；浏览器登录→BOX92买→开奖→同prize_id入仓；仓库分页/状态/保险柜/转赠/地址/发货真接API；首页8入口逐个真实点击并核对组件/请求/内容 |
| C | R5-P1-05、P2-02/03，状态/资金/概率/安全 | 已收货/已兑换/保险柜/已转赠/重复/越权动作矩阵；兑换真实产券或明确不可用，不可空success；并发、幂等、回滚、金额守恒；概率/版本/hash/审计；日志脱敏 |
| D | R5-P1-06，字段与93页 | 修currency.sort、country.status、member_level.status、member_tag.status、notice.status、red_packet.status、short_link.status、risk_alert.status；逐页字段/筛选/分页/允许动作/权限/DB结果 |
| E | 采集器与素材发布 | discovery→规范URL→manifest→原图/去重/失败/占位/派生/发布可追溯；500奖品、53盲盒、等级及运营关联；可复用CLI、双运行/恢复、HTTP与解码 |
| F | R5-P1-07/08、P2-01，对照与报告纠偏 | 重开被反例推翻的PASS；67H5/93后台分项矩阵；修缺键；335份基线逐项登记，不能全报缺失 |
| G | UI/UX/代码/五语优化 | 按第5节分别量测和交付，不以优化之名搁置必需功能 |

A须在新增私有业务放行前关闭。B/C核心闭环通过才能称系统通顺；D/E/F不依赖A的任务可穿插，但不能漏做。新P0/P1先复现登记再优先修复，不能赶批次忽略回归。

## 3. 真实命令和运行验证

以下必须实际执行，记录工具绝对路径、命令、退出码和输出。先使脚本可配置隔离API/DB与合法fixture，并确认实际库身份，禁止硬编码误打主服务。

```powershell
cd E:/逆向/1/src/h5
npm run build
cd E:/逆向/1/src/admin
npm run build
cd E:/逆向/1/src/api
node --test "tests/**/*.test.js"
node scripts/e2e-draw.js 92 10
cd E:/逆向/1/src/collector
npm test
```

curl/Invoke-WebRequest真实验证health、登录、列表、详情、订单、开奖、余额、资金日志及拒绝路径。敏感参数从受控测试环境读取，不写入命令记录，结果脱敏。脚本凭据不同步修fixture配置，不猜原站密码。

必须补充：

1. API/H5/Admin同时指向本轮隔离环境；浏览器填写登录表单、点击购买/开奖，核对订单、奖品、金额、流水、库存。不用注入Token或API代替全部登录/UI验收。
2. 两会员跑保险柜、转赠、地址、发货申请、收货，UI/API/DB三方核对。真实支付/承运履约另列，不用写状态代替。
3. 概率用确定性反例核对同组多个具体奖品、零/负权重、不同库存、无候选、版本更新后旧订单、重复开奖；频次只是辅助，不能证明零权重绝不中奖。
4. 并发/故障使用真实请求和隔离库；宣称多进程必须确有多个服务进程共享测试库。幂等覆盖同/不同主体与参数，失败无多扣款/奖品/流水。
5. 93后台按菜单树建表，资源无删除或需专用审批则依原证据登记动作，不能硬套通用CRUD或用注册表遮盖专用工作流。
6. 采集器给实际CLI、配置示例、适配来源、可恢复manifest、安全发布流程；受控故障小样与全量采集分开。双运行检查稳定引用、下载增量、无重复、损坏恢复。1489/643等为R5观察值，重新实测并解释多对一，不以数量相等为标准。

## 4. 证据、矩阵和循环

创建docs/ACCEPTANCE_MATRIX_R5.md为当前执行矩阵，旧R3保留并索引。每行至少包含：

`任务ID | 原版证据/要求 | 实现文件:行 | 场景/主体 | 预期断言 | 实际结果 | 状态 | 命令/退出码 | 输出/截图/DB证据路径 | 剩余依赖`。

循环：最高优先级未闭环项→复现保存→局部修复→针对性与相关链回归→证据→矩阵/批次日志→下一项。仅有新变更/失败/未解风险才扩大或重复测试，不机械重跑全部。

证据满足断言才标SELF_TEST_PASS；独立FAIL保留历史，由后续独立复审记关闭。API、UI、视觉分开，不以减少分母或合并失败制造100%。

持续维护docs/CATPAW_R5_CHECKPOINT.md：已完成/证据、当前任务、下一命令、隔离库/端口/进程、未解决问题、外部阻塞。上下文或会话限制时写“未完成续跑”，不写全部完成。

## 5. 功能基线后继续优化

- 视觉：同视口/DPR/语言/登录/数据状态对照viewport、shot、DOM、盒模型和计算样式，记录rpx、色彩、字体/字号、间距/圆角、uView布局与动画差异。遮罩说明理由，不裁差异达标；覆盖率与相似度分开，无可比证据不填像素率。
- UX：加载/空/错误/提交/成功/过期/禁用/越权分别检查，防重复提交、保留输入/安全重试；360/390/430px及后台1280/1440px检查溢出、安全区、键盘、焦点、点击目标和减弱动画。
- 代码：用行为回归保护局部收敛鉴权/钱包/订单/抽奖/仓库服务，不同时大换框架/数据库。查询、拆包、图片、缓存优化给同条件前后指标，无量测不宣称性能达标；依赖升级单列。
- 五语：zh-CN、zh-TW、en-US、es-419、ja-JP核对原词条、术语、实际键/参数、币种/日期/数字和API lang；实跑核心链与长文案布局。2189键是R5观察值，不能照抄旧计划1360键。缺键、硬编码、误译分开报告。
- 分别交付UI_COMPARISON_REPORT、UX_FLOW_REPORT、CODE_OPTIMIZATION_REPORT、I18N_REVIEW_REPORT、ASSET_COLLECTION_REPORT；保真、优化、已知差异和未验证分开记录。

## 6. 交回条件

所有本地可执行任务有证据，无未关闭P0/P1；构建、相关测试、浏览器核心链通过；数据/素材、概率版本、93页动作、67页对照、五语和优化分别明确状态。缺证据就是未完成，不是通过。

外部会话/沙箱仅按最小范围BLOCKED并写解除方式，本地TODO/FAIL继续做。会话限制必须交接时标题写“未完成续跑”，不报全完成。

统一入口docs/FINAL_DELIVERY_REPORT.md，根目录同名文件指向它并保留旧版。写“自验结果，待Codex独立复审”，含准确计数、证据索引、改动清单、迁移/回滚、遗留风险和启停说明，不改独立报告FAIL为自己的PASS。
