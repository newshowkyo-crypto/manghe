# R17 上线前返修与验收包

先读AUDIT_R17.md、READINESS.json、REPAIR_WORKCARDS.json、REOPEN_PARENT_REVIEW.json和LOOP.txt。最新独立事实优先，R16旧四个反例已实测关闭，仍有新数量/提货错误和验收部署缺口。

唯一活跃TASKS/CONDITIONS仍在docs/catpaw-r15-package。R15_SUBMITTED_REFERENCE是本次提交只读快照，包含完整49父项/123条件/原33TODO/67/93/10/12公开比较项与历史reference，不执行其中旧远程步骤，也不把副本CURRENT_RUN当活跃run。R17独立重开清单不修改原independent_status，不成为第二份活跃任务台账。

至少15父项不能签完整通过，其余30并非自动独立通过。先修6卡，再按全部原acceptance继续，不能只更新状态或再以自验数字当独立通过。只使用新一致性副本和合成主体；原主库/已交证据与所有未知进程不动。此包不含公网发布授权。
