# R15 完整返修 loop 套件

Codex独立本地复审结论FAIL；R14“45全部完成”不成立。保留原49/67/93/10、原33TODO、12比较项及所有原条件，旧独立状态/锁不改。

当前口径：1项环境父项可确认，9项直接反例/矛盾，35项部分或证据不足；44个本地父项未能完整签收，不是44个新缺陷。另X01/X02/X03三类、J04独立专属。

PACKAGE_BASELINE及reference中的计数是原冻结交接快照；本轮当前事实以AUDIT_R15、TASKS和SELF_STATUS_SUMMARY为准。不得为了匹配新计数修改原冻结ID/验收/trace/独立状态。

顺序：AUDIT_R15.md → VERIFIED_PROGRESS.md → CONSTRAINTS.md → ISSUE_REPAIR_PLAN.md → EXECUTION_GUIDE.md → TASKS/CONDITIONS/TASK_WORKCARDS → H5_67/ADMIN_93/GAMEPLAY_10 → PUBLIC_COMPARISON_WORKCARDS及reference全部历史细节。新审查事实优先；历史完整需求不删，历史远程步骤不执行。

执行LOOP.txt。先prepare_run.py从冻结R14源创建新一致性副本，完整组首候选3650/5723/5724，有冲突换完整组、不停未知PID；CURRENT_RUN中的Codex审查库不准继续写。已有回归只是保留修复检查，之后持续全部原本地条件，不能只跑批次1。

R15新增反例必须真实关闭；没有语义/视觉/量测/状态覆盖就不签父项。validate_package.py只检查结构，不证明产品。完成门槛另查AUDIT_CLOSURES.json中的开放反例；不得改规则/删证据凑通过。

提交快照：submitted-R14-*；完整原工作卡和reference保留；证据索引见EVIDENCE_INDEX.json。ZIP不含DB/凭据/原素材，须在E:/逆向/1项目中使用。
