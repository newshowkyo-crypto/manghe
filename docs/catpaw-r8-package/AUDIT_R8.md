# Codex独立复审R8（受审交付为Catpaw R7）

2026-11-08，Asia/Shanghai。**最终结论：FAIL。** 本轮按原R7包的49项及原完成条件独立复审，不以自报PASS数量签字。

## 真正完成与剩余

本轮确认6个明确子项通过/改善：资源动作配对；两仓分页不再互相追加；重抽不再误用version_id；两页金额显示统一；测试API缺配置拒绝；正常登录后的BOX92连续10次真实下单开奖与浏览器仓库初始加载。具体范围和限制见VERIFIED_SUBCASES.json。

**新增完整关闭的上层任务为0；仍有48个上层项未完全闭环：45个本地任务（15项有明确失败，30项部分通过或完整证据不足）+3类外部条件。J04已完成本轮独立审查，但结果为FAIL，修复后仍需复验。** 这是完整验收门槛计数，不是48个新增代码缺陷、也不代表完全没做。已有实现和已关闭子反例保留，下一轮不重做它们。

提交TASKS.json实际49行的self_status_current为36 PASS、3 IN_PROGRESS、6 TODO、1 Codex专属、1 BLOCKED、2 DEPENDENCY_REVIEW。summary却写6 PASS、0 IN_PROGRESS、5 TODO、3 STATIC_VERIFIED等，仅合计18；两者不一致。13/24静态扫描还有11失败，不具备“六批全完、本地可修全部闭环”的依据。

## 独立环境与实际命令

没有访问原站、没有读取凭据文件、没有调用既有服务业务接口。Python sqlite3一致性backup从交付隔离runtime.db创建本轮新runtime.db，主库及原交付库未写入。本轮自己启动API及同源静态fixture，用系统分配的临时端口，均已停止。原服务未停止、未复用。

实际执行：src/h5与src/admin分别npm.cmd run build；src/api npm.cmd test；src/collector npm.cmd test；node docs/audit-evidence-r8-20261108/runtime-check.cjs；src/api/scripts/verify-r7-rbac-resource-action.cjs及verify-r7-visual-ux-static.cjs；本地分页函数、drawOnce只读采样、locale/台账统计。工具Node为C:/Users/Administrator/AppData/Local/hermes/node/node.exe，npm为D:/dev-tools/Node/npm.cmd，Python为D:/dev-tools/Python311/python.exe，浏览器Chromium1248。没有裸跑旧写测试或stop/restore/rollback。

| 实测 | 结果 | 边界 |
|---|---|---|
| H5/Admin构建 | 均exit0 | 构建，不等于功能/视觉 |
| API/collector测试 | 55/55、32/32，均exit0 | 指定测试 |
| RBAC配对单测 | 37/37 | 解析与动作配对片段 |
| 原交付合成会员/管理员正常登录 | 均code400，无Token | 源fixture写SHA-256，登录使用bcrypt；非猜测外部凭据 |
| 独立bcrypt合成fixture登录 | code200 | 只改本轮新副本fixture，不能算产品fixture已修 |
| BOX92连续10次创建/开奖 | 10/10，扣129000分 | API正常路径，非完整UI购买/履约 |
| 四后台fixture登录/列表抽检 | 四登录200，读写按局部规则拒绝/允许 | 首轮完整结果在runtime-first-results；第二轮沿用自己的副本，第一轮改组状态保留，故首角色列表403不算新增失败 |
| 管理员改组同会话 | 403 | 当前组变更拒绝片段；未验改密撤销全部策略 |
| production /debug/routes | 404 | 指定路由 |
| 真实浏览器表单登录/仓库/保险柜 | 成功，实际奖品/金额可见 | 仅初始加载，不代替完整履约 |
| 真实保险柜移出 | DB in_safe_box=0，页面20卡仍20卡 | 同对象后端已改、UI未刷新 |
| 正常版本奖品重抽 | 首次400，再一次正常请求200，odds_id写NULL，redraw_count=1 | 前次400未写状态；不是断言所有重抽都失败 |
| drawOnce只读100采样 | 100结果均缺prize.odds_id | SELECT未返回该字段，重抽却直接使用；这不是完整概率分布证明 |
| 当前实际loader合成分页 | 普通40/安全20，再安全翻页40/40 | 原跨列表重复追加反例关闭，未验失败回滚 |
| 视觉UX静态脚本 | 13/24，11失败但exit0 | 检查多为关键词，应人工确认合理例外；不能静态失败归零或叫已完成 |
| 葡/韩/阿词条 | 每语2275叶，1177长英文值不变 | 翻译缺口证据，不把品牌名同文一律当误译 |

两次动态运行使用同一本轮副本，第二次补充真实UI移出与成功重抽；首轮结果及stdout已分别保留。每轮都只关闭自己的进程。结果脚本exit0表示审查收集完成，不代表产品全通过。

## 未关闭的明确问题

1. S00/J03：49项与18项汇总矛盾；部分本地任务“需要运行服务”被交给审查阶段，开发仍需完成自己的自验。静态视觉脚本失败也exit0，不能用进程成功掩盖未完成。
2. S01：create-r7-fixture.js用SHA-256，会员/admin登录要求bcrypt。交付fixture不能正常登录；本轮独立替换新副本的合成密码只为继续审查，不是产品修复。
3. R6-P1-05：getApiUrl缺配置拒绝已改善，但verifyDbIdentity仅查文件/路径/可选run-id目录片段，不向实际服务确认库；run-id可缺，未核验文件真实身份。实际目标一致性门槛未闭环。
4. R6-P0-01：已复用drawOnce、库存更新和redraw_count。getGoodsByOddsId返回字段不含odds_id，重抽把newPrize.odds_id写回，正常成功请求真实写出NULL；应使用当前实际中奖等级/关联。候选排除通过最多3次重试可能在存在其他奖品时返回不可重抽；资格/费用/次数/原奖库存恢复规则无原证据闭环；事务UPDATE缺redraw_count条件，完整并发/失败回滚仍需验证。不能再照抄旧“仍用扁平商品rate”问题。
5. R6-P1-01：独立分页修复已确认，但toggleSafeBox成功只loadPrizes，不更新loadSafeBoxPrizes，真实移出仍显示旧安全卡；页码失败回滚、放入/移出/转赠/发货全UI链未闭环。
6. R6-P2-02/V03：OpenBox与Warehouse显示已统一/100，但tokens.css仍有浏览器无效rpx。CSS.supports结果false仅说明原生单位不受支持；源码及构建仍需落实转换，不能只检查两页px样式。全币种/单位语义和UX仍待验。
7. R6-P1-04/V01/S02：仍缺67H5/93后台/10模块逐行真实动作、同状态截图/DOM/差图证据；静态关键词和文件存在不能代替。
8. E01：九locale入口存在，葡/韩/阿大量英语仍未翻译；原五语语义、长文案/参数/格式/RTL实页与后台范围仍待完。
9. Q03：verify-r7-engineering把端口配置、环境模板、部署文档存在归类为“性能量测文件验证”；没有真实性能前后指标。
10. J02：stop仍netstat文本找端口后taskkill /F，所谓PID验证仅查是否包含pid字符串；backup配置默认src/data/runtime.db，运行lib/db默认database/v6max.db；新start默认相对DB_PATH还会被lib/db相对lib目录解析。backup-db按表逐行复制，无一致性快照且未完整复制视图/触发器，不能作为可靠恢复证明。禁止运行这些脚本试错，先修保护，再独立副本演练。

其余30个本地项保留已有实现，标部分验证或证据不足；未执行全量场景不冒签PASS，也不推定全部实现失败。素材未重跑全字段三服务HTTP/MIME/解码，不把R6旧107失败数当本轮现测；MySQL/生产部署只按计划准备边界，不要求擅自切生产。

## 下一轮交接

完整R8包docs/catpaw-r8-package，保留原49任务acceptance和67/93/10分母，新增6个子项已验范围。先修fixture/台账/实际服务身份与重抽关联、保险柜刷新，再主动启动自己的隔离服务完成本地业务自验，随后视觉/语言/性能/部署演练至最终交付。不能将启动服务本身当外部阻塞。

X01：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。X02/X03按资源和供应商逐项待条件；不扩大为本地任务阻塞。本轮不访问外部系统或执行生产发布。

**FAIL**
