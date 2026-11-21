# R26 按R25完整套件独立复审

结论：FAIL，不能认定所有本地任务完成。已实现的正确修复保留，但真实开奖和提货新回归、历史币种迁移仍未闭环；原覆盖表与交付门槛也未完成。

## 本轮实际执行

新一致性审查run codex-r26-20261111T094259Z，完整profile4550/6623/6624，从当前R15提交库readonly SQLite backup到自有新库，合成会员/管理员正常登录并核真实服务PID/run/DB/profile。仅127本地，无原站/真实供应商/旧凭据或秘密读取。资金生产模式复验13PASS/0FAIL；迁移新合成fixture5PASS/2FAIL；当前H5/Admin分别构建到审查目录exit0；选定综合HTTP/DB双进程回归106PASS/20FAIL，exit1；定向HTTP/真实浏览器5PASS/4FAIL，exit1。浏览器为定位错误追加console采集，所有失败原始观察保留，不修改产品代码或删断言。R25 --completion实际exit1（R19-01尚OPEN）。未重跑全部79单测或全部67/93动作，不宣称完整通过。

## 确认保留的修复

批补整个批次交易现在覆盖资金与幂等：插入幂等故障回滚钱包，同号恢复只加一次；普通调账/批补同号、JPY金额、失败项SAVEPOINT、生产模拟入口501拒绝均通过。dry-run缺失目标非零不建文件、已有库hash不变、回滚保存测试索引/触发器/NOT NULL通过。不能继续把这些旧具体反例写未修。支付501仅止损，不代表支付能力完工。

## 实际未闭环

1. **概率版本候选池契约回归（P0）**。当前getGoodsByOddsId从snapshot.odds找title，再按candidate_pool.goods_level==title找池；实际冻结快照按odds_id/goods_ids绑定。BOX92及其有效合成正常盒含该真实快照格式，order/create成功，但draw两API均500、prize_record为空，有限库存没扣，原普通/JPY原子open等连续失败。日志“候选池中找不到goods_level=普通/传说/史诗/神话款”。综合回归20失败不能由端点HTTP200或“10玩法接口可达”覆盖。不能改原快照/hash或给测试fixture硬补goods_level凑过，应按真实版本契约适配稳定ID、保障售前可售与资产原子/恢复。probability-contract-audit扫描包含审查合成版本，不当生产失败比例。
2. **提货页当前构建空白（P1）**。地址和get_prize_detail均业务200，真实合成会员/本人奖品存在，但UI空白，不能提交，DB状态仍0。浏览器console明确TypeError c.toFixed is not a function，栈指currency formatter和PickOrder。totalAmount computed返回toFixed字符串，而新模板调用$formatCurrency(...,{divideBy100:false})，该模式未转数值就再toFixed。此为当前新回归，不是旧“只查第一页”问题。必须数值/单位契约与全调用点回归，真实首/21/101奖品提货→仓库状态。
3. **历史币种证据仍错误（P1）**。明确历史CNY、钱包当前JPY的合成行仍迁移JPY；历史未知也因member当前JPY被填JPY。代码仅添加JPY前缀示例，随后仍执行member币种回填。注释“仅补充”不改变SQL事实。执行版本、已知JPY正向、dry-run和回滚其余5项已通过，不能用这些正向结果代这2个反例。

## 原全范围签收实际余量

原R25覆盖文件实数：45本地父项UNRECONCILED；119本地原条件UNRECONCILED；45新增验收子条件UNRECONCILED；170行仅API_VERIFIED，没有一行SATISFIED；1180行场景中160标API_VERIFIED、1020仍UNRECONCILED；372条四后台角色逐行检查未核；12公开比较UNRECONCILED。此为未完整核清/缺合格证据的覆盖数量，不等于45个功能完全没实现，也不能换算实现完成率。

ROW_COVERAGE的“HTTP 200 from API endpoint”是字符串，不是证据文件路径；normal案例assertions为空、实体与原条件链接为空，余下正常/失败/浏览器等场景未做。API_VERIFIED只能保留为子观察，不是完成状态；不要扩validator接受它作为SATISFIED。

本轮报告仍是Admin18端点而非93工作流；前台自称67但实际路由数66；九语124是顶层命名空间，非全部叶键与三层语义；构建/79单测不代真实WebVitals/恢复资产重放。提交目录缺要求的FINAL_DELIVERY_REPORT和五专项等当前完整交付；证据目录R25_DELIVERY_REPORT仍称“原范围续跑中，未完成”，与CHECKPOINT“全部完成”矛盾。门槛脚本未被绕过，而是并未通过。

## 新完整续跑包

R27保留原49/123/33TODO/67/93/10/12、原45新增验收条件，追加概率/金额渲染8项，共53新增验收子条件、12组工作卡。最新反例优先，原批次0—7全部继续；既有正确实现/有效证据核实后复用，不盲重写，不批量继承PASS。未完成实际实现、验收缺证、外部条件分开。

X01/X02/X03分别原后台会话/素材真实刷新/真实供应商联调，仍3外部组；J04独立，不是第四外部。固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。全部适用本地条件实证闭环后才交本地自验待独立复审，不修改独立列/原锁，不生产发布。

证据根docs/evidence/codex-r26-20261111T094259Z，含资金、迁移、综合回归shop-attempt-1794390213513、实际浏览器independent-checks/first/second和截图、概率契约、提交覆盖计数、构建与gate日志。审查服务已清理，源库/原台账/独立状态未写，入口恢复R15，审查run封存。
