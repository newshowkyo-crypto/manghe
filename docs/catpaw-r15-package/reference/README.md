# R13 完整续跑套件

> 执行期更新：本轮已开始实现与自验，当前状态以CHECKPOINT.md、TASKS.json.self_status_current及TASK_MATRIX.md为准。下方分组是收到R13包时的独立复审起始基线，不能作为当前实现计数。PUBLIC_LISTING_GAP_REVIEW.md记录用户追加公开页的对比。初始ZIP/MANIFEST保留交接快照，尚未生成全完成交付包。

受审：Catpaw R12本轮提交。Codex独立结论FAIL。已关提现故障重试旧反例；商城跨币种、重试、金额显示/状态仍失败。审查仅本地新隔离库，现有服务未停止。

| 原49父项分组 | 数量 | 当前口径 |
|---|---:|---|
| 原提交TODO | 33 | 保留，不表示每项完全未写代码 |
| 自验通过后重开 | 6 | 未满足原范围或有实际失败 |
| 自验通过后部分验证 | 6 | 保留通过子例，完整父项未签 |
| 外部条件X01/X02/X03 | 3 | 独立于本地可做工作 |
| J04 | 1 | 本轮已审FAIL，返修后再审 |

39=33原TODO+6重开，不是39个新增缺陷；另6部分验证仍需补齐。当前可交Catpaw的45个本地父项均为TODO，子例进展见VERIFIED_PROGRESS和各行review_note。不能据此声称代码完成度为0%，也不能声称功能齐全。

执行入口：把LOOP.txt完整交给Catpaw。GUIDE.md按批次0至7给出全部续跑步骤；TASKS.json是保留原acceptance的当前台账，TASK_MATRIX.md便于浏览。AUDIT_R13.md记录复审依据。TASK_BASELINE_LOCK.json限制缩范围及篡改独立状态。validate_tasks.py只校验台账和证据引用，执行后生成SELF_STATUS_SUMMARY.json。

原完整范围、R7指导、历轮增量以及67/93/10清单均在包内。当前R13事实和约束优先；任何历史远程步骤不执行。PORT_ALLOCATION.md是打包时快照，运行时实际分配以工作区config/ports.json与占用检查为准。

复审结果JSON、新订单截图和日志可在包内review-evidence/阅读。完整原始脚本/隔离库在工作区docs/audit-evidence-r13-20261109/；ZIP不含DB、凭据或.env。MANIFEST.json列包内文件SHA256，归档校验另在工作区证据目录。
