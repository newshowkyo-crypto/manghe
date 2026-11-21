# R27 全本地任务完整持续loop套件

本包将R25未完成原范围与R26独立发现的问题合并，要求实现和验收到全部适用本地条件闭环。不是仅修新3类问题，也不是只完成12组卡。

固定范围：原49父项/123条件（119本地、J04独立、3外部）、原33TODO、67前台/93后台/10玩法共170行、12公开比较；前包45附加验收子条件全保留，新增概率/金额渲染8项，共53附加子条件、12组卡。ROW_COVERAGE原1180场景和372后台角色记录全部保留。UNRECONCILED是待核覆盖，不是要求把所有已好功能重写。

读取顺序：README → AUDIT_R26 → VERIFIED_PROGRESS → CONSTRAINTS → LOCAL_SCOPE → EXECUTION_GUIDE → LATEST_REPAIR_CARDS → WORKCARDS → PARENT_WORKCARDS → ISSUE_CLOSURES → SCOPE_RECONCILIATION → ROW_COVERAGE → PUBLIC_COMPARISON_RECONCILIATION → EVIDENCE_RULES → FINAL_DELIVERY_REQUIREMENTS → CHECKPOINT → COMMANDS，再读ORIGINAL_SCOPE_REFERENCE全部原指导/TASKS/CONDITIONS/TASK_WORKCARDS/67/93/10/公开比较及reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7和历史细节。历史远程步骤禁止执行，旧全完声明不继承事实。

唯一活跃原台账仍docs/catpaw-r15-package/TASKS.json与CONDITIONS.json；本包覆盖记录为补充核验，不是第二份原任务源，不改原独立列和锁。ORIGINAL_SCOPE_REFERENCE为原始只读需求快照；SUBMITTED_R25_RECORDS只保存本次提交和矛盾口径，不能执行其中旧run命令。

LOOP.txt直接交Catpaw，LOOP_SHORT.txt续接。本包validate_loop拒绝API_VERIFIED作为完成状态、泛化PASS/closed自证、see report替命令和缺原行；仍只是结构/门槛，不能证明业务真正确。不能改validator/基线/分母让未完变绿。新run准备只用原生Python已审工具，不含PS1、不修改系统执行策略。
