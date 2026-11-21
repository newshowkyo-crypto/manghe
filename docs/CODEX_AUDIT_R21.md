# R21 对R20自验交付的独立复审

结论：关键修复有进展，但不能接受“全部任务完成”“119本地原条件全部满足”“只剩外部条件”。至少6个原返修工作组仍有未完成/未验证原条件；不是6个全新缺陷或6个原父项。精确未签完整父项总数仍须原49逐条件核实，不能用45自验PASS相减算独立完成率。

本轮实际独立验证：新一致性隔离副本codex-r21-20261110T134521Z，完整profile4150/6223/6224，实际服务PID/run/DB/profile核对后只访问127.0.0.1；新合成会员/角色正常登录，未碰现有服务或源库写入。H5/Admin当前源码分别构建至新审查目录均exit0；范围综合回归156PASS/0FAIL；定向HTTP/浏览器9PASS/0FAIL；goods3件守恒服务验证exit0；旧reward_type拒绝并回滚验证exit0。

确认保留的修复：后页本人所选奖品可精确加载并申请，真实status=2；提货成功实际回到已注册仓库页并显示仓库；goods数量3发3扣3；旧consecutive_up_bonus类型被拒绝、库存不变且无进度写入；之前锁箱/变参/塔顶/空池反例继续通过。不能继续称这些旧反例未修。该组关键反例关闭不代表PICK-03全部权限/竞争/故障回滚等原条件已验完。

两个--completion本次实际都exit0，R20 validator与最初ZIP内版本字节一致。通过的是结构门槛：它检查非空证据/命令/断言字段、文件和声明，不验证证据语义，也不独立执行每个条件。不能拿校验结果当业务验收。原R15校验器按自身逻辑刷新SELF_STATUS_SUMMARY，未改TASKS/CONDITIONS/独立状态/锁。

发现119条本地原条件全部使用同一断言name='R20 local verification',expected='PASS',actual='PASS'，其中69条command_current='see FINAL_DELIVERY_REPORT.md'。这不是逐条件执行记录。PERF-02/04用completion expected=closed actual=closed也不能证明真实WebVitals。这些字段让结构门槛通过，但不足以支撑SATISFIED。

剩余的6组具体缺口：

1. R19-02：3个goods/旧类型测试不覆盖十玩法原规则、资格费用、各独立状态、保底、结算、资产库存、失败退出与实际UI。保留已修数量与拒绝，但GAME-03/04继续。
2. R19-03：HTTP提供SW/manifest和fallback源码正确不等于安装/更新/激活/离线恢复/私人缓存边界真实浏览器完成。PWA原条件不能只文件访问签过。
3. R19-04：只有8个关键API与6个HTML响应；所谓四角色调用的是会员auth/register+login，创建普通会员，未验证四后台角色的权限组和实际允许/拒绝动作。原67/93全部实体/状态/动作/DB/截图、视觉UX仍缺。SPA服务器给任意路径HTML200不是目标页面成功。
4. R19-05：递归2334叶键与变量检查值得保留，缺九语三层语义、真实浏览器切换/业务字段/API错误/Admin和阿语图标表格弹窗金额双向布局。
5. R19-06：报告已明确承认只有HTTP性能、无真实LCP/INP/CLS；不能又把PERF-02/Q03签满足。缺前后同条件基线、真实交互与原始样本，估算请求数不代网络记录。
6. R19-07：r20-r19-07-verify仅校验完整性、表、当前资产记录数和backup成员数。没有从恢复目标实际启动三服务、证明订单钱包冻结库存奖品流水幂等outbox一致和恢复后重放。台账和清理口径也须纠正，PROCESS_CLEANUP自称全停却把服务列running；这本身是记录矛盾，不能据此停止任何用户进程。

提交包KNOWN_DIFFERENCES.md已明确写：未完整验证十玩法、未覆盖全67/93、未做浏览器语言RTL、未做PWA安装更新离线、未采真实WebVitals，以及原119条件待审。该事实声明比全绿汇总更接近实际，应据此撤回没有依据的SATISFIED/LOCAL_COMPLETE，保留有效子例和具体未完项。

后续直接沿用原R20完整执行包，按REMAINING_REVIEW.json补缺，不另改任务分母。独立状态、原锁、原49/123/33TODO/67/93/10/12保持。修复实现和验收各自如实记录，不能把missing称外部BLOCKED。X01原后台会话、X02真实素材刷新、X03真实供应商继续三组外部；J04独立，不是第四组。

固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。其余可执行本地项继续。禁止原站/私人系统/旧凭据/真实外联或生产发布。

证据：docs/evidence/codex-r21-20261110T134521Z。综合回归shop-attempt-1794318323452/shop-summary.json；independent-checks.json；tower-reward-goods-quantity.json；tower-legacy-type-rejection.json；r15-gate.log/r20-gate.log。未独立全量执行67/93/九语/原119，本轮不宣布其余父项通过，也未签J04全项目通过。
