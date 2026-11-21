# 最终交付与停止条件

完成的定义：全部适用本地原acceptance、123原条件中的119本地条件、53新增验收子条件、170原行的所有适用场景与后台四角色、12比较逐项有实现/有证据范围决议，并通过必要业务回归/真实浏览器/迁移恢复。具体来源缺失或真实外部原条件如实限界，不造规则/像素率/供应商结果。不是“45/119标签全绿”或“12组卡关完”。

必须提交到本包：唯一当前FINAL_DELIVERY_REPORT.md；UI_COMPARISON_REPORT.md、UX_FLOW_REPORT.md、CODE_OPTIMIZATION_REPORT.md、I18N_COVERAGE_REPORT.md、ASSET_COLLECTION_REPORT.md；MATRIX_49_67_93_10.md和MATRIX_12_COMPARISONS.md；EVIDENCE_INDEX.json、KNOWN_DIFFERENCES.md、EXTERNAL_CONDITIONS.md、PROCESS_CLEANUP.json、CHECKPOINT.md；ISSUE_CLOSURES/SCOPE_RECONCILIATION/ROW_COVERAGE/PUBLIC_COMPARISON_RECONCILIATION。

EVIDENCE_INDEX逐项标源/构建版本、真实命令/cwd/非秘密环境/退出码、run/PID/DB/profile/端口、业务实体、预期实值与HTTP/DB/资产/库存/幂等/审计/浏览器截图/性能样本/迁移前后schema等原始证据。旧证据复用需当次复核源代码和条件适用性。没有实际执行就保留未测，不允许“见最终报告”充当命令，不能预期PASS实际PASS。

清理只停自建且核启动实例/真实身份的服务、浏览器、fixture。PROCESS_CLEANUP要本次run_id、all_owned_processes_stopped=true、unknown_processes_stopped=false及逐PID/停止结果/端口释放实际记录，services不能同时写running。不可为了让文件好看停用户未知进程。最后把完成交付run封存，旧证据只读。

自验/独立/外部三口径动态正确。原independent_status和锁不改；J04保留独立专属。X01原后台会话、X02原素材刷新、X03真实供应商，不是本地问题的挡箭牌。父项含外部原条件保留PARTIAL，明确本地已完而原总条件尚未全验，不把标签改独立PASS。

原validator与本包普通/完成gate只是结构和引用门槛，不能证明业务。全部真实本地闭环才称“本地自验交付，待Codex独立复审”；上下文不足则精确CHECKPOINT续接，不写全完成，不要求Codex补开发，不生产发布/真实外联。
