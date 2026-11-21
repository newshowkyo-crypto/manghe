# R25 全部本地任务持续续跑套件

目标：当前剩余问题＋全部原本地条件真正闭环，再交自验待独立复审。不能仅修最新3组，也不能仅签10组工作卡就省略原49。

范围完整保留：49父项、123原条件（119本地/1独立/3外部）、原33TODO、67前台/93后台/10玩法共170行、12公开比较，另有原31项及最新14项返修验收，共45新增验收子条件。UNRECONCILED是待核覆盖，不是把产品实现清零。先核已有实现和真实可复用证据，只补实际缺口。

读取顺序：README → AUDIT_R24 → VERIFIED_PROGRESS → CONSTRAINTS → LOCAL_SCOPE → EXECUTION_GUIDE → LATEST_REPAIR_CARDS → WORKCARDS → PARENT_WORKCARDS → ISSUE_CLOSURES → SCOPE_RECONCILIATION → ROW_COVERAGE → PUBLIC_COMPARISON_RECONCILIATION → EVIDENCE_RULES → FINAL_DELIVERY_REQUIREMENTS → CHECKPOINT → COMMANDS。然后读ORIGINAL_SCOPE_REFERENCE的全部原指导/TASKS/CONDITIONS/TASK_WORKCARDS/67/93/10/公开比较及reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7和历史要求。保留需求细节，禁止历史远程操作。

唯一活跃TASKS/CONDITIONS仍在docs/catpaw-r15-package，原入口不改；本包闭环/逐行/对账记录为补充核验，不建立第二份原任务源。ORIGINAL_SCOPE_REFERENCE是本轮只读提交快照，历史全完声明不继承为事实，不执行其中旧run命令，不修改原锁和独立列。

LOOP.txt为完整提示词，LOOP_SHORT.txt用于会话续接。COMMANDS使用已存在的原生Python准备工具，不含PS1、不改系统执行策略。validate_loop.py检查范围/证据结构/明显自证占位和完成门槛，仍不证明业务正确；不能为了全绿改校验器、删条件或降低标准。
