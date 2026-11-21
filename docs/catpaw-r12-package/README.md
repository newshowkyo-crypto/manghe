# R12完整交接入口

2026-11-09，独立FAIL。原49父项保留；实际39自验通过/6TODO，报告45/0不准确。至少11本地父项未闭环=6原TODO+5重开，34其他本地项待完整独立确认，3外部，J04本轮已审FAIL。

读LOCAL_SCOPE/CONSTRAINTS → AUDIT_R12 → TASKS/TASK_MATRIX → GUIDE → 原R11/R10/R9/R8/R7/R6全范围 → 67/93/10细表 → CHECKPOINT。LOOP.txt直接给Catpaw。

本轮新进展：CNY→JPY汇率和JPY提现单位两反例已关闭；新阻断：提现幂等写在COMMIT后，故障重试重复扣款。保留正常路径与原实现，修真实问题而非增加宽松断言。

TASKS保存原提交submitted_self_test；新自验字段必须真实证据且原父项全条件满足才SELF_TEST_PASS。validate_tasks.py只校验结构/路径与计数，不证明证据相关性或业务通过。独立状态仅Codex填写。

原版资料仍在项目原位置，新开发证据用docs/evidence/<run-id>/，本轮独立结果docs/audit-evidence-r12-20261109。包不含数据库、凭据或会话。端口按config/ports.json完整组，未知现存服务不复用作写测试或停止。
