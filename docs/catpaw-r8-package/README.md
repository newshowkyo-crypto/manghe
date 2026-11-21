# R8完整剩余任务包

受审Catpaw R7交付；Codex R8独立结论FAIL。本轮完整关闭上层任务0、明确子项通过6；剩余48上层项=45本地+3外部。计数是原49验收口径，不是代码缺陷数或工作量百分比。

阅读顺序：LOCAL_SCOPE/CONSTRAINTS → AUDIT_R8 → TASKS/TASK_MATRIX/VERIFIED_SUBCASES → GUIDE → BASE_EXECUTION_GUIDE_R7与ORIGINAL_FULL_SCOPE → 67/93/10细表 → CHECKPOINT。LOOP.txt可直接交给Catpaw。

任务JSON保留原49ID、acceptance/trace与本轮独立状态、提交自测状态；开发只填写本轮self_status_current和证据，不改独立状态。汇总从每行自动生成。validate_tasks.py检查不丢项和状态计数。

当前config/ports.json是唯一端口源：dev3000/5173/5174、audit3101/5183/5184、r6 3300/5383/5384；临时fixture可系统分配，记录实际值。未知服务不停止或作为新启动复用。

原版规格和存量证据仍在项目原位置；本包不含数据库、密码、会话和密钥。新运行证据用docs/evidence/<run-id>/，本次独立证据见docs/audit-evidence-r8-20261108。所有旧文件只读保留，不拼接执行过期指令或远程命令。
