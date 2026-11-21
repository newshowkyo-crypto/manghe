> 当前交接校准（2026-11-08，R6 v2）：本页为历史需求/交付记录，不代表当前通过。当前唯一入口为 [CATPAW_LOOP_PROMPT.md](CATPAW_LOOP_PROMPT.md)，实际状态见 [PROJECT_COMPLETION_R6.md](PROJECT_COMPLETION_R6.md) 和 [ACCEPTANCE_MATRIX_R6.md](ACCEPTANCE_MATRIX_R6.md)。本轮范围见 [CATPAW_LOCAL_SCOPE.md](CATPAW_LOCAL_SCOPE.md)，不自动执行历史远程登录/采集命令；原五语、扩展语言与RTL等需求均已迁入当前台账，不以旧键数、缺陷或全绿声明代替新事实。

# Catpaw全量完成路线（2026-11-08）

最新审查：CODEX_AUDIT_REPORT.md，结论FAIL。详细执行指令见CATPAW_LOOP_PROMPT.md，素材采集器见ASSET_COLLECTOR_REQUIREMENTS.md。旧“全修复”记录需要逐项纠正。

| 批次 | 工作 | 必须提交的验收证据 |
|---|---|---|
| 0 | 隔离库、验收矩阵、记录现状 | 原67页/93后台/接口/素材/语言/资金稳定ID；备份和真实baseline，不污染主库 |
| A | 封闭管理API和上传越权 | 无token/会员/低权限/禁用/管理员读写矩阵；无敏感字段；专用资金/审计操作权限 |
| B | 两级概率、版本和奖品关联 | 删除全池fallback；实际goods与审计odds一致；1000真实draw+10000选择样本；历史版本配置变更回归 |
| C | 幂等/资金/库存/实际UI购买 | 幂等日志故障回滚；跨用户相同键成功独立；并发与进程重启；浏览器购盒入仓流水；精确金额和库存 |
| D | 可复用素材采集与错图恢复 | CLI+fixture+真实全来源采集+双运行+resume+manifest+500正确配图+三服务HTTP；ASSET_COLLECTION_REPORT |
| E | 全67原版H5页/玩法/API/五语 | 路径、参数、真API/状态、业务动作、原版截图/盒模型/样式和录屏证据；不得增加空壳计数 |
| F | 全93后台与专用页 | 注册/路由/资源/字段/权限和业务逐项验证；不再双/admin/空表回退；有会话后原版DOM对照 |
| G | 联调与交付 | 双build+真实E2E+安全/概率/故障/并发/素材/语言/视觉回归；FINAL_DELIVERY_REPORT；交Codex复审 |

每批记录“目标、修改、迁移、命令、退出码、输出、测试数据与隔离方式、对照证据、失败、未测、下一批”，写CATPAW_BATCH_LOG并继续下一批。可独立工作不因后台会话缺失而停摆；缺少外部证据只阻塞对应验收，不伪造通过。

不得删除素材、原始数据或审查证据；不得猜图/猜凭据/输出密钥；不得重写旧快照来匹配hash；不得把原版异常或测试数据混成正式可售商品。最终通过由独立审查决定。

