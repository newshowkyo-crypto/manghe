# R16 复审与完整续跑套件

先读 AUDIT_R16.md、REVIEW_SUMMARY.json、REPAIR_WORKCARDS.json、EXECUTION_GUIDE_R16.md、CHECKPOINT.md、LOOP.txt，再读 R15_REFERENCE/ 全部原主文件和 reference 历史要求。此包补充最新事实，不缩减任何原要求。

唯一活跃任务源仍为 docs/catpaw-r15-package/TASKS.json 与 CONDITIONS.json，受控入口 docs/CURRENT_EXECUTION_PACKAGE.json 已恢复该包。R16的R15_REFERENCE只是交接只读快照，禁止执行其中旧命令/恢复脚本或把其CURRENT_RUN当活跃run。不要另建第二份活跃TASKS。

REMAINING_LOCAL.json逐字保留44个未闭环父项及116个未关闭本地子条件。R15_REFERENCE含全部49任务/123条件、原33TODO、67/93/10、12公开比较项和原历史指导。9张新增返修卡只是补充，不是任务总量。LOOP.txt可直接发Catpaw，要求实现与自验；Codex继续独立复审。

本包没有替Catpaw修改业务或签通过。R15报告的343/556/95/36等计数不直接接受为完整原验收。已修功能保留，先查实现和证据补差，不从头重造，也不只更新状态。
