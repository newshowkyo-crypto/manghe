# R10当前完整交接包

独立FAIL；当前服务在线不等于全部功能完成。原49口径：17原TODO+5重开=22明确本地未闭环，另23自验父项待完整独立确认，3外部条件，1本轮审查已执行。不要将这些数当新增缺陷数或工作量百分比。

阅读：LOCAL_SCOPE/CONSTRAINTS → AUDIT_R10 → TASKS/TASK_MATRIX → GUIDE → 原R9/R8/R7/R6范围和原规格 → H5_67/ADMIN_93/GAMEPLAY_10 → CHECKPOINT。LOOP.txt直接给开发代理。

TASKS保存原49ID/acceptance/trace，当前独立状态及submitted_self_test原提交记录；开发只更新本轮自验字段。validate_tasks.py校验分母和完整自验字段，不能把结构检查当业务通过。当前状态源以本包为准，旧包仅追溯，旧问题与新事实冲突时以AUDIT_R10为准。

config/ports.json是唯一端口源。3399实际在线但未登记到r6组，不等于r6分配已一致；后续使用需登记完整组并统一代理。原3300/3399用户服务未在本轮做业务写入或停机。

本包不含数据库、凭据或会话；原版资料使用项目原路径。本次独立证据在docs/audit-evidence-r10-20261109，新开发证据用新的docs/evidence/<run-id>/。
