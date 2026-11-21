# R7全景剩余任务包

审查结论FAIL；当前48上层项未完全闭环（45本地+3外部）。J04本轮审查已执行，修复后仍需复验。详细计数不是工作量百分比。

## 阅读顺序

1. LOCAL_SCOPE.md、CONSTRAINTS.md：范围、保护与停止条件。
2. AUDIT_R7.md：真实证据与当前反例。
3. GUIDE.md：从第一批修复到最终交付的执行顺序、门槛。
4. TASK_MATRIX.md、TASKS.json：原49稳定ID、原acceptance、历史状态与本轮独立结论。
5. FULL_SCOPE_GUIDE.md：保留R6所有基础/扩展需求；与当前发现冲突时以R7事实和本轮范围为准，不运行历史命令。
6. H5_67.md、ADMIN_93.md、GAMEPLAY_10.md：逐项填写实际结果。
7. CHECKPOINT.md：精确续跑；LOOP.txt为可直接交给开发代理的全文提示词。

补充PERSISTENT_CONSTRAINTS、PORT_ALLOCATION为历史持续约束；当前项目端口实际表在config/ports.json，r6新增组3300/5383/5384，3301未登记。不得用旧端口表覆盖当前登记。

每次修改TASKS.json同步TASK_MATRIX，不再建立第二个互相矛盾的状态源。新运行证据写docs/evidence/<run-id>/。本轮独立日志/截图在docs/audit-evidence-r7-20261108；本包不含数据库或凭据。

旧状态全部保留；30个完整证据不足不代表全部没实现。修复真实问题、保留已验证局部进展，按需补验，不为追求数字重新造轮子。
