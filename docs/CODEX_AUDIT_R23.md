# R23 独立复审：R22资金返修交付

结论：旧严重反例已有有效修复，但不能签整体完成。本轮独立资金检查9PASS/2FAIL，迁移检查1PASS/3FAIL。原49/123完整验收仍保留，不把局部修复等同原功能全部完成。

## 已独立确认

使用新run codex-r23-20261111T045628Z、完整profile4350/6423/6424、SQLite只读源backup一致性副本、随机合成会员/管理员正常登录，实际API PID/run/DB/profile核对后仅127.0.0.1访问，NODE_ENV=production。未读取旧credentials/.env秘密，不碰原主库/原图/旧证据/未知进程。

- 在审查新副本执行migrate-v2 --execute可加currency并写版本2.0.0，充值创建随后返回pending，不直接加余额。
- go_pay/newer_pay/paypal_capture返回501且无钱包/支付/流水变化，关闭了上轮生产直接模拟到账旁路。三条旧“故障无副作用”检查当前因入口拒绝无写而通过，不能解释为已实现真实支付事务回滚。
- JPY amount=1调账现在增加1，原100倍问题关闭。
- 注入批量补偿流水失败后，该失败项余额和流水均无变化，SAVEPOINT修复通过。
- 这些修复保留，不再反复报旧反例未修。

## 仍失败的资金条件

正常新管理员携同一个request_id和同一body重试arbitrate，两次均200，CNY钱包增加200分，按同号同参只应增加100分。batch_compensate同样两次200、增加200分。两个接口没有将幂等记录与资金操作同事务绑定。

这是剩余资金重试/重复补偿缺口，不是否定已修JPY和失败项原子性。继续覆盖同参重放、变参拒绝、新号、双进程竞争、故障恢复和重启，批次成员去重及同类投诉补偿也核原条件。

## 迁移独立检查

在另一个全新合成迁移fixture内（旧payment_log schema、明确JPY来源合成支付、测试索引与触发器），实际执行dry-run/execute/rollback并保存前后schema和hash：

1. dry-run exit0却先创建schema_version表，hash变化，不是只读预检。
2. execute版本2.0.0和新列创建通过；但所有历史空currency被强制CNY，带明确JPY来源的合成行也标CNY。不能假定所有旧记录都是CNY，未知来源应隔离而非编币种，也不能仅凭会员当前币种推断历史。
3. rollback exit0但丢失旧索引/触发器，payment_method/payment_status原NOT NULL约束也消失。回滚不能只复原列和记录行数。
4. 源码审查另见默认DB_PATH指向主库、无显式目标/新run写保护、模式未互斥。本轮不执行危险默认路径。待修显式绝对目标、路径/硬链接/身份保护与真正只读模式。

该合成迁移测试仅在自有新fixture，原源库和已提交库未运行迁移。本轮升级过的审查runtime与迁移fixture均封存为证据，不可给下一轮复用写入。

## 完成口径

把未实现支付接口恢复501是正确止损，关闭生产旁路，但不代表支付业务功能齐全。真实供应商仍X03；本地原支付/回调/退款/对账适配与完整验收仍须按原条件核，不能全归外部。

X01/X02/X03保持外部待验的本轮口径正确，继续保留。固定：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。J04独立审查，不是第四外部组。

本轮只独立验证声明修复及相关资金/迁移边界，未重跑全67/93/九语/WebVitals或原119，因此不把45自验PASS冒称独立通过，也不改变旧独立状态。新REMAINING_TASKS列4组实际失败和1组静态保护审查，不是原父项总余量。

证据根docs/evidence/codex-r23-20261111T045628Z：payment-independent-results.json、migration-independent-results.json、runtime-migration.log、migration-dry-run/execute/rollback.log、production-payment-api.log、bootstrap、cleanup-final。资金脚本exit1，迁移脚本exit1，所有失败保留。
