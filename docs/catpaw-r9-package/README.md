# R9当前完整交接包

日期2026-11-09，R8交付独立复审结论FAIL。原49ID、acceptance及67/93/10分母保持。本地45项仍需完整关闭，3类外部条件保留；J04本轮审查已执行，修复后复验。保留重抽关联、保险柜刷新、CSS转换等真实子项进展，不把待验整项当整个功能没实现。

阅读顺序：LOCAL_SCOPE/CONSTRAINTS → AUDIT_R9 → TASKS/TASK_MATRIX → GUIDE → ORIGINAL_R8_GUIDE及原R6/R7范围 → 67/93/10细表 → CHECKPOINT。LOOP.txt为给Catpaw的直接提示词。

TASKS为当前唯一状态源。self_status_current只填写原枚举，完整通过用SELF_TEST_PASS；本轮证据/命令/实际值/退出码不得空，独立状态由Codex填写。validate_tasks.py检查49项不丢与完整自验字段，并自动生成状态汇总；不能伪造空文件让结构检查通过。

原版资料仍使用项目原位置。包内不包含数据库、密码或会话。当前端口唯一来源config/ports.json，dev=3000/5173/5174，audit=3101/5183/5184，r6=3300/5383/5384。跨profile混用需说明并统一实际API代理；未知服务不复用/停止。本轮独立fixture临时端口均已关闭。
