# R20 最后阶段完整loop套件

这是一套“实现补缺口＋全部原条件收口”的执行包，不是独立通过证书。剩余至少7组本地工作，不等于仅7个父项或7个新缺陷；原49父项/123条件/原33TODO/67/93/10/12比较项全部保留。

读取顺序：README → AUDIT_R19 → VERIFIED_PROGRESS → CONSTRAINTS → LOCAL_SCOPE → EXECUTION_GUIDE → WORKCARDS → ISSUE_CLOSURES → SCOPE_RECONCILIATION → PUBLIC_COMPARISON_RECONCILIATION → FINAL_DELIVERY_REQUIREMENTS → CHECKPOINT。然后读ORIGINAL_SCOPE_REFERENCE全部原主指导、TASKS/CONDITIONS/TASK_WORKCARDS、H5_67/ADMIN_93/GAMEPLAY_10、PUBLIC_COMPARISON_WORKCARDS与reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7及历史细节。历史远程操作禁止执行。

唯一活跃任务源仍是docs/catpaw-r15-package/TASKS.json和CONDITIONS.json，当前入口保持R15。本包三份reconciliation/closure是新增验收覆盖与返修记录，不能替代原台账、删除原acceptance或修改independent_status。ORIGINAL_SCOPE_REFERENCE是只读提交快照，旧全完声明不是最新事实，也不执行该快照里的脚本。

LOOP.txt可直接发Catpaw；LOOP_SHORT.txt用于会话续接。COMMANDS.md提供只读预检、新run准备和校验命令。准备入口直接使用现有且已只读预检的R15原生Python工具，创建新副本不启动/停止服务；执行前仍须检查来源和工具。不会在生成本包时改变现有服务或台账。

validate_loop.py仅校验不变项、证据引用和完成门槛，不证明业务正确。普通模式可带未完成项通过；--completion必须拒绝任何未关闭本地原条件/新增子条件/未决公开比较项及缺报告。不得把包结构通过称产品通过。
