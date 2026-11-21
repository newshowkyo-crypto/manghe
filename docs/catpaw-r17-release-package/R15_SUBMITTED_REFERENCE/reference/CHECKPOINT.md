# R13 当前续跑点（执行中，非最终交付）

当前run-id：r13-20261109-131855；新一致性隔离库：docs/evidence/r13-20261109-131855/runtime.db；r13完整固定端口组API/H5/Admin=3440/5513/5514。源run r13-20261109-103231保持原样，3430未知用户服务不停止。

最新成功子集：docs/evidence/r13-20261109-131855/shop-attempt-1794207723107/shop-summary.json，271 checks/0 failures。清理：docs/evidence/r13-20261109-131855/shop-attempt-1794207723107/shop-cleanup.json。实际命令：

```powershell
$a=Get-Content docs/catpaw-r13-package/ACTIVE_RUN.json -Raw | ConvertFrom-Json; $env:DB_PATH=$a.database; $env:RUN_ID=$a.run_id; $env:TEST_API_URL='http://127.0.0.1:3440'; $env:R13_GUARDS='1'; $env:R13_OPEN='1'; $env:R13_ROOMS='1'; $env:R13_WITHDRAWAL_ALIASES='1'; $env:R13_PRIZE='1'; $env:R13_ADMIN='1'; $env:R13_WITHDRAWAL='1'; $env:R13_BROWSER='1'; $env:R13_ROOMS_BROWSER='1'; $env:R13_ADMIN_BROWSER='1'; $env:R13_WITHDRAWAL_BROWSER='1'; $env:R13_LOGIN='1'; $env:R13_DRAW_BROWSER='1'; $env:R13_GAME_TRUTH='1'; & C:/Users/Administrator/AppData/Local/hermes/node/node.exe src/api/scripts/r13-verify-shop.cjs
```

原49项动态分类：{"SELF_TEST_PASS": 2, "PARTIAL": 22, "TODO": 21, "CODEX_ONLY": 1, "BLOCKED": 1, "DEPENDENCY_REVIEW": 2}。仅S00/S01完整自验签收；43个本地父项未完整关闭。未改independent_status、acceptance、trace或TASK_BASELINE_LOCK。X01/X02/X03是3类外部条件；J04不是第四类。

本轮新增：64脚本192负向保护；实际PID/DB/run证明和端口先于写入；修Express5监听失败仍输出成功身份。共享open两种契约、事务和JPY重放；box/list真实类型过滤和盒级版本。福利房真实预约/参与/结算及浏览器链，但分配算法只有显式本地模拟，默认不开启；不称原版已验。提现两入口统一、银行归属、精度/竞争/故障/重放；后台审核拒绝退回与审计原子提交，通过=待外部打款；佣金请求不得误扣余额。登录成功不再耗尽共享IP失败限额。

当前精确未完成父项：S02, R6-P1-05, R6-P0-01, R6-P1-06, R6-P2-03, R6-P1-01, R6-P1-02, B01, B02, B03, B04, B05, B06, D01, D02, R6-P1-03, C01, C02, C03, R6-P1-07, A01, A02, R6-P1-04, R6-P2-02, V01, V02, V03, R6-P2-01, L01, L02, L03, L04, Q01, Q02, Q03, E01, E02, E03, E04, E05, J01, J02, J03。逐项剩余见TASKS/矩阵，不能将本段进展扩大为它们全部通过。

立即下一动作：先检查最新集成是否同时包含提现H5/Admin浏览器与login负向例，若有失败则修实际问题保留失败目录。随后继续B01：缓存原版AST契约在gameplay-public-call-contracts.json。一番赏changeBox原是箱号选择/事件返回，当前UI却指向不存在的order/exchange，须修；lock/unlock/队列/碰撞等仍有假成功存根；福利池与爬塔不得用普通下单冒称原规则。type与box_type源数据冲突尚需逐盒来源核对。并行含义不指另开代理，本会话继续顺序实施。

R6-P1-05：74历史入口222负向保护通过；补9工具和两个旧运行器，旧进度脚本也禁止重写run-1证据。仍须扩扫tests/collector和更广的旧工具，并审历史断言/初始化固定账号/清理操作，未逐业务通过的旧脚本不裸跑；禁止check-password等旧凭据输出。

其余本地工作完整保留：93后台全部专用动作、67页功能状态/视觉UX、九语三层/RTL（约843种长英文候选仍需语义审校）、国家/币种/历史金额迁移和报表、UTC/IANA/活动日切、PWA/暗色/动画/多站点/MySQL准备、素材字段与三服务HTTP解码、真实性能比较/部署恢复及最后集成交付。原33TODO没有删减，推进只转PARTIAL。

历史失败已保留；一个旧负向报告曾被覆盖，确切首轮控制台189/3摘要保存在legacy-negative-first-console-summary.json，未伪造丢失明细。后续每次结果用唯一attempt/时间戳。

无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。没有生成全完成FINAL；初始ZIP/MANIFEST仍是原交接快照，不是当前完成包。下一会话继续所有本地项，不能要求独立审查者补开发。
