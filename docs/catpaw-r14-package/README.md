# R14 全范围实现与自验 loop 套件

这是下一轮实现交接包编号，不是新的Codex独立审查结论。工作目录 E:/逆向/1。Catpaw负责实现和自验，后续独立审查者负责验收。

当前49项：{'SELF_TEST_PASS': 2, 'PARTIAL': 22, 'TODO': 21, 'CODEX_ONLY': 1, 'BLOCKED': 1, 'DEPENDENCY_REVIEW': 2}。45个本地父项中2个完整自验，43个仍未完整关闭；另X01/X02/X03三类外部条件、J04独立审查。自验不冒充独立通过。

## 开始顺序

1. CONSTRAINTS.md、VERIFIED_PROGRESS.md、KNOWN_ISSUES.md、REMAINING_TASK_IDS.json。
2. EXECUTION_GUIDE.md、TASKS.json、TASK_WORKCARDS.md、CONDITIONS.json。
3. H5_67.md、ADMIN_93.md、GAMEPLAY_10.md、PUBLIC_COMPARISON_SUBTASKS.json及PUBLIC_COMPARISON_WORKCARDS.md。
4. reference/ORIGINAL_FULL_SCOPE.md、BASE_EXECUTION_GUIDE_R7.md及R8至R12指导保留全部细节。历史README/AUDIT/VERIFIED只作旧基线；禁止执行其中远程步骤。
5. 使用LOOP.txt完整提示词；按COMMANDS.md运行prepare_run.py建新一致性副本，再按run_regression.ps1本地执行已有修复回归，然后持续所有剩余原条件。

唯一当前台账：本目录TASKS.json和CONDITIONS.json。旧R13及其旧入口是冻结基线，不得让旧进度生成器覆盖当前事实。PACKAGE_BASELINE.json、TASK_BASELINE_LOCK.json不可改。

## 包里有什么

- 49父项逐项验收卡和子条件清单，43未闭环父项明确列出；额外问题不是新造父项。
- 批次0至7、隔离/端口/资金/状态/角色/证据/退出规则、精确续跑点及最终交付清单。
- 新run准备、已有回归运行、状态结构/冻结基线/完成门槛校验；工具不会自动把未完业务判通过。
- 原67/93/10、历史完整指导、公开商品介绍12子项、现有实际证据索引。

`python validate_package.py`只查结构与证据引用；`python validate_package.py --completion`另检查所有本地子条件及12公开页范围决议。二者都不证明产品正确。

ZIP包含文档和工具，不包含DB、.env、Cookie、密码或原素材；需在现有项目中使用。原运行库只作只读backup源，不能继续写旧证据。

套件工具已在新r14端口组3450/5523/5524和新一致性副本上执行核心子集119/119，全部自有进程已清理；这不替代271历史完整子集或剩余43父项。CURRENT_RUN现标FRESH_RUN_REQUIRED，下一轮必须重新prepare。测试保护会拒绝对已交接旧run的写入。
