from pathlib import Path
import json,shutil,datetime,hashlib,zipfile
r=Path(__file__).resolve().parents[1];p=r/'docs/catpaw-r27-complete-loop-package';ev=r/'docs/evidence/codex-r26-20261111T094259Z'
def read(f):return json.loads(f.read_text('utf-8-sig'))
def write(n,x):(p/n).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def text(n,s):(p/n).write_text(s.strip()+'\n',encoding='utf8')
for f in p.iterdir():
 if f.is_file() and f.suffix in ['.md','.txt']:
  f.write_text(f.read_text('utf8').replace('catpaw-r25-complete-loop-package','catpaw-r27-complete-loop-package').replace('R25','R27'),encoding='utf8')
shutil.copyfile(r/'docs/CODEX_AUDIT_R26.md',p/'AUDIT_R26.md')
cfg=read(p/'PACKAGE.json');cfg['created_utc']=datetime.datetime.now(datetime.timezone.utc).isoformat();cfg['read_only_source']='docs/evidence/r15-20261111T065538Z-6d6954/runtime.db';cfg['existing_run_ids_at_package_creation']=[x.name for x in (r/'docs/evidence').iterdir() if x.is_dir()];cfg['scope']='原全本地范围＋当前概率/提货回归与历史币种反例，不继承API_VERIFIED为完整通过';write('PACKAGE.json',cfg)
extra={
'R26-P0-01':('冻结概率版本与实际开奖契约',['B01','R6-P1-02','J01'],[
('PROB-01','按真实冻结版本中的odds_id/goods_ids建立稳定关联，兼容已有合法版本表示；不按可变等级名称或翻译文字替代稳定ID，不修改原快照/hash或硬补测试字段凑通过。'),
('PROB-02','有效合成正常盒真实10连购单/开奖，两API进程同号重放恰好10条唯一奖品、有限库存恰减10、余额只扣一次、版本/odds/hash/审计绑定正确，售后仓库接通。'),
('PROB-03','原CNY/JPY原子open正常/同参重放/变参/最后库存有效双主体竞争、各存储故障恢复与重启，核订单/资金/库存/奖品/流水/幂等。坏候选或不可售版本在扣款前拒绝；已付款开奖失败可恢复且不重复扣发。'),
('PROB-04','审查所有适用活跃版本与原来源转换，缺池/缺奖品/重复标题/不同locale/无库存/损坏版本有明确错误和零副作用；保留旧源/hash与runtime转换证据，不用统一重建48版本遮盖契约错误。')]),
'R26-P1-01':('货币格式化与真实提货页面',['V01','V02','L03','S02'],[
('FMT-01','货币格式化按明确数值/币种/最小单位契约处理实际接口值（含合法数值字符串），拒绝或安全处理无效值，无toFixed类型异常；不能只用locale改账单币种/符号或全表金额盲除100。'),
('FMT-02','当前新构建真实浏览器加载本人第1/21/101条所选可提奖品，地址与商品正确展示，捕获console/pageerror无渲染异常，不能仅API业务200或HTML200签过。'),
('FMT-03','提货实际提交到apply_deliver并核DB状态0→2→发货收货、地址绑定和正确仓库路由/列表；越权/失效/互斥/重复/竞争/故障回滚等原适用条件保留。'),
('FMT-04','回归共用格式化函数全部适用调用点（余额/订单/详情/提现/后台及原67页），原5币种含JPY零小数和三位精度、九locale显示与持久交易币种一致，源码改动和真实页面金额对应。')])}
doc=read(p/'ISSUE_CLOSURES.json');baseline=read(p/'VALIDATION_BASELINE.json')
for iid,(title,parents,rows) in extra.items():
 doc['issues'].append({'id':iid,'category':title,'parents':parents,'status':'OPEN','subconditions':[{'id':cid,'condition':meaning,'status':'UNRECONCILED','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for cid,meaning in rows]})
 baseline['issue_subconditions'][iid]={cid:meaning for cid,meaning in rows}
write('ISSUE_CLOSURES.json',doc);write('VALIDATION_BASELINE.json',baseline)
summary=read(p/'REMAINING_TASKS.json');summary.update({'additional_workgroups':len(doc['issues']),'additional_subconditions':sum(len(i['subconditions']) for i in doc['issues']),'latest_independent_results':{'finance':{'passed':13,'failed':0},'migration':{'passed':5,'failed':2},'selected_core_regression':{'passed':106,'failed':20},'browser_http':{'passed':5,'failed':4}},'latest_actual_failure_classes':['冻结候选池odds_id契约回归导致真实开奖500','提货页金额字符串格式化toFixed渲染空白','历史CNY/未知币种仍错误使用当前钱包JPY'],'submitted_coverage_counts':read(ev/'submitted-coverage-counts.json'),'state_note':'覆盖表未签收数量不等于功能完全未实现；不得将170行API_VERIFIED当170行全条件通过。先核已有实现和证据，保留本轮资金与dry-run等已独立通过子例。'})
summary['latest_workgroups']=['R26-P0-01','R26-P1-01','R24-P1-01'];write('REMAINING_TASKS.json',summary)
text('README.md','''# R27 全本地任务完整持续loop套件

本包将R25未完成原范围与R26独立发现的问题合并，要求实现和验收到全部适用本地条件闭环。不是仅修新3类问题，也不是只完成12组卡。

固定范围：原49父项/123条件（119本地、J04独立、3外部）、原33TODO、67前台/93后台/10玩法共170行、12公开比较；前包45附加验收子条件全保留，新增概率/金额渲染8项，共53附加子条件、12组卡。ROW_COVERAGE原1180场景和372后台角色记录全部保留。UNRECONCILED是待核覆盖，不是要求把所有已好功能重写。

读取顺序：README → AUDIT_R26 → VERIFIED_PROGRESS → CONSTRAINTS → LOCAL_SCOPE → EXECUTION_GUIDE → LATEST_REPAIR_CARDS → WORKCARDS → PARENT_WORKCARDS → ISSUE_CLOSURES → SCOPE_RECONCILIATION → ROW_COVERAGE → PUBLIC_COMPARISON_RECONCILIATION → EVIDENCE_RULES → FINAL_DELIVERY_REQUIREMENTS → CHECKPOINT → COMMANDS，再读ORIGINAL_SCOPE_REFERENCE全部原指导/TASKS/CONDITIONS/TASK_WORKCARDS/67/93/10/公开比较及reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7和历史细节。历史远程步骤禁止执行，旧全完声明不继承事实。

唯一活跃原台账仍docs/catpaw-r15-package/TASKS.json与CONDITIONS.json；本包覆盖记录为补充核验，不是第二份原任务源，不改原独立列和锁。ORIGINAL_SCOPE_REFERENCE为原始只读需求快照；SUBMITTED_R25_RECORDS只保存本次提交和矛盾口径，不能执行其中旧run命令。

LOOP.txt直接交Catpaw，LOOP_SHORT.txt续接。本包validate_loop拒绝API_VERIFIED作为完成状态、泛化PASS/closed自证、see report替命令和缺原行；仍只是结构/门槛，不能证明业务真正确。不能改validator/基线/分母让未完变绿。新run准备只用原生Python已审工具，不含PS1、不修改系统执行策略。
''')
text('VERIFIED_PROGRESS.md','''# R26最新独立事实

证据根docs/evidence/codex-r26-20261111T094259Z。资金13PASS/0FAIL；迁移5PASS/2FAIL；当前H5/Admin构建exit0；选定综合回归106PASS/20FAIL；真实浏览器/HTTP5PASS/4FAIL；R25 --completion实际exit1。没有全量独立完成67/93/原119，不能声称其他原父项独立通过。

保留修复：批补幂等插入故障现在回滚资金、同号恢复只加一次；普通调账/批补同号、JPY单位、失败项SAVEPOINT和模拟入口501无写；缺失目标dry-run非零不建文件、已有库hash不变、原schema/index/trigger/NOT NULL回滚恢复。前轮正确提货分页/回仓库代码保留，但当前页面又因格式化字符串出现新空白回归，不能继续称UI链已通过。

实际剩余：冻结概率快照用odds_id/goods_ids而产品改按goods_level/title匹配，真实开奖500；PickOrder总额字符串传formatCurrency divideBy100=false再toFixed，console TypeError且页面空白；明确历史CNY/当前JPY和未知来源仍迁移成当前JPY。最新3类问题详见AUDIT_R26。

交付覆盖实数：45本地父项、119本地原条件、45原附加验收均UNRECONCILED；170行只有API_VERIFIED；1020行场景和372角色检查仍UNRECONCILED；12公开比较未核。它们是缺合格签收/证据数量，不是45个功能都没实现，也不能算代码完成百分比。已有真实实现和匹配原条件的有效证据先核后复用，不盲重做或盲继承PASS。
''')
text('LATEST_REPAIR_CARDS.md','# 本轮最优先返修：不得改测试或快照凑过\n\n历史币种R24-P1-01仍未关；批补原子性和dry-run旧具体反例已独立关闭，保留。下列8项加入原45项，原全范围继续。\n\n'+'\n\n'.join('## '+iid+' '+title+'\n\n关联：'+', '.join(parents)+'\n\n'+'\n'.join('- '+cid+'：'+meaning for cid,meaning in rows) for iid,(title,parents,rows) in extra.items()))
text('WORKCARDS.md','# 原7组＋R24三组＋R26两组，共12组完整工作卡\n\n最新状态见AUDIT_R26和VERIFIED_PROGRESS。UNRECONCILED仅待核；已过子例应复用，不按旧卡事实重报已修。12组也不能替代PARENT_WORKCARDS原49/123或170行。\n\n'+'\n\n'.join('## '+i['id']+' '+i['category']+'\n\n关联父项：'+', '.join(i['parents'])+'\n\n'+'\n'.join('- '+c['id']+'：'+c['condition'] for c in i['subconditions']) for i in doc['issues']))
text('CHECKPOINT.md','''# 本轮精确续接入口

当前未完成，R25全闭环声明与提交记录不一致。先按原读取顺序读完本包和原要求，审写工具并按COMMANDS预检后建立全新一致性副本/完整空闲profile/合成主体四角色/实际服务身份。不能写R25提交库、任何Codex审查库或主库，不能停用户/未知进程。

第一业务动作：R26-P0-01/PROB-01。读取当前probability.js getGoodsByOddsId和交付概率版本：snapshot.odds标题与candidate_pool.odds_id/goods_ids契约。先复现有效合成普通盒已付款10连draw500及0奖品，再按稳定版本ID绑定修实际适配，不改原快照/hash或硬补fixture字段。正常/重放/竞争/库存/资产/故障恢复和重启完整验证。

随后R26-P1-01金额格式化与真实提货空白，再R24-P1-01历史币种证据，之后持续全部原批次0—7。审查run codex-r26-20261111T094259Z已封存不可写。旧审查脚本仅参考，不裸跑向旧库写。最新独立core exit1(106/20)、browser exit1(5/4)、migration exit1(5/2)、finance exit0(13/0)。

每轮末CHECKPOINT必须填：未完父/子/行场景ID、现代码/构建hash、最后实际命令cwd/非秘密环境/退出码、当前run/DB/PID/profile端口、业务对象/证据、通过与失败断言、精确下一动作。上下文不足准确续接，不造全完，不只报一批完成，不要求Codex补开发。
''')
# Retain the full original batch0-7 guide, making current priority and authoritative facts explicit.
guide=(p/'EXECUTION_GUIDE.md').read_text('utf8');text('EXECUTION_GUIDE.md','''# R27执行优先级

原批次0—7和全部原范围下文完整保留。批次1先R26-P0-01概率契约，批次2前关闭真实开奖与提货格式化新回归，再核历史币种及所有R24剩余条件。原批补故障原子和缺失目标dry-run已独立通过，不重造旧问题；原其他未验不能省。所有10组/45旧附加条件扩充为12组/53项，必须连原119本地条件和170行一起闭环。

API_VERIFIED仅是选定接口观察，不能当SATISFIED。禁止将“HTTP 200 from API endpoint”字符串填成evidence路径；证据必须真实文件、具体实体/原条件链接、实际命令退出码和具体预期实值，完整场景与角色记录不能只改normal一格。R25交付缺文件、门槛未过，不能复用其全完声明。

'''+guide.replace('45新增','53新增').replace('10组工作卡','12组工作卡').replace('AUDIT_R24','AUDIT_R26'))
for name in ['FINAL_DELIVERY_REQUIREMENTS.md','CONSTRAINTS.md']:
 f=p/name;content=f.read_text('utf8').replace('45新增','53新增').replace('10组','12组').replace('R24最新事实','R26最新事实');f.write_text(content,encoding='utf8')
cmd=(p/'COMMANDS.md').read_text('utf8').replace('r15-20261110T135852Z-163407','r15-20261111T065538Z-6d6954');text('COMMANDS.md',cmd)
text('LOOP.txt','''进入E:\\逆向\\1，完整执行docs/catpaw-r27-complete-loop-package/。你是Catpaw实现和自验代理，Codex负责后续独立复审。目标是所有适用本地原任务真正闭环，不是只修这次3类问题或12组卡就报全部完成。

先依次读README、AUDIT_R26、VERIFIED_PROGRESS、CONSTRAINTS、LOCAL_SCOPE、EXECUTION_GUIDE、LATEST_REPAIR_CARDS、WORKCARDS、PARENT_WORKCARDS、ISSUE_CLOSURES、SCOPE_RECONCILIATION、ROW_COVERAGE、PUBLIC_COMPARISON_RECONCILIATION、EVIDENCE_RULES、FINAL_DELIVERY_REQUIREMENTS、CHECKPOINT、COMMANDS；再读ORIGINAL_SCOPE_REFERENCE全部原指导/TASKS/CONDITIONS/TASK_WORKCARDS/原33TODO/67/93/10/12比较及reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7和历史细节。历史远程步骤禁止执行，最新事实以R26实际证据为准。

固定原49父项/123条件(119本地、J04独立、3外部)、原33TODO、67前台/93后台/10玩法170行及12公开比较；旧45附加验收全保留，新增概率/格式化8项共53附加、12组卡。唯一活跃原任务源仍docs/catpaw-r15-package/TASKS.json/CONDITIONS.json，本包四覆盖记录为补充，不是第二份原任务源。原ID/acceptance/trace/independent_status/TASK_BASELINE_LOCK/PACKAGE_BASELINE/分母不改，允许追加适用子例不删要求。UNRECONCILED只是待核证据，不是代码全未实现；先核已有实现和有效证据复用，补实际缺口，不盲重造或继承45PASS。

R25实际未过完成门槛：45本地父/119原条件/45附加仍UNRECONCILED；170行仅API_VERIFIED，1020场景及372后台角色未核；12比较未核，所需唯一FINAL/五专项等缺失。HTTP200/端点数量/任意HTML/非空快照/顶层124locale键/79单测/构建成功不代原业务、视觉、语义、性能。不能修改validator允许API_VERIFIED当完成，不能把字串“HTTP200...”当证据文件路径；必须真实实体/原条件链接/实际命令退出和原始结果。

最高优先R26-P0-01：当前概率模块按odds.title与candidate_pool.goods_level找池，但冻结版本实际odds_id/goods_ids；有效正常合成盒已付款10连draw两进程500且0奖品，综合回归106PASS/20FAIL。按真实稳定ID与版本契约适配，不改原快照/hash、不给测试硬补goods_level凑过。补正常10连、普通/JPY原子open、同号同参只一次/变参拒绝、最后库存有效双主体跨进程竞争、版本/odds/hash绑定、故障回滚恢复和真实重启；坏候选不可售必须扣款前拒绝，已付款失败能恢复且不重复扣发。

其次R26-P1-01：当前新构建PickOrder API地址/奖品均200，但UI空白且console TypeError toFixed；totalAmount是toFixed字符串，格式化divideBy100=false未转数值又toFixed。按明确数值/单位/交易币种契约修共用函数与调用点，不全表除100、不仅换locale标签。真实第1/21/101条本人奖品→地址→提货→正确仓库→DB状态，越权失效/重复竞争/故障回滚与发货收货完整原条件，控制台无渲染异常。全适用余额/订单/详情/提现/后台及原67页格式化回归，5币种/九locale交易币种一致。

再R24-P1-01历史币种：SQL仍把历史明确CNY/当前JPY和未知来源都填当前JPY。按历史订单/支付可信证据分类，未知隔离，不能用当前member推历史；JPY前缀示例不足，不能用注释代实际条件。执行/重复/恢复/回滚、来源版本与金额快照追踪均保留。已独立通过批补资金/幂等故障回滚和恢复只一次、普通同号、JPY1→1、SAVEPOINT失败零写、模拟入口501无写、缺失目标dry-run非零不建文件/已有库hash不变/回滚约束保留，保留这些正确修复，不反复重报未修；501只是止损，不代表支付本地完整能力或真实X03完成。

先审所有写/迁移/恢复/停止/清理工具，再按COMMANDS只读预检、新SQLite readonly-backup一致性副本、完整新API/H5/Admin端口profile、随机合成会员四后台角色正常登录，核实际PID/run/DB/profile端口和自建启动实例。冲突换整组；所有旧runtime含Codex库/主库/原图快照hash/旧证据只读，现有及未知进程不接管重启停止。仅127.0.0.1且浏览器测试仅访问本轮已证明自有服务，不旧凭据/.env秘密/旧Cookie，不原站登录探查采集/私人第三方/真实资金供应商联调，不规避验证/拦截/系统策略，不发布生产。真实迁移链从提交来源新副本升级，含currency/funds等全schema，不只手工修主库或临时seed表。恢复到另一新目标，结束只清理证明自有服务/fixture/浏览器。

严格批次0—7循环：下一未关原条件/新子/行场景→读完整原acceptance/来源→核已有实现/真实可复用证据→最小补缺→正常/失败/有效双主体双进程竞争/同参一次变参拒绝新号/故障恢复回滚/真实重启/必要浏览器→断言响应DB钱包冻结库存订单奖品流水幂等审计状态UI→保存实际命令cwd/非秘密环境/run PID DB/profile端口/源码构建hash/退出码/对象/原始HTTP DB浏览器性能迁移→更新唯一自验源和四覆盖/CHECKPOINT→下一项。只做53附加或12组也不能省原119/170行。

完整原资金商城券运费售后履约、账号佣金冻结积分签到VIP、十玩法独立规则资格费用保底锁箱队列候选版本状态结算退出、仓库超过100分页/提货/保险柜转赠兑换重抽发货收货互斥；53盒500奖品字段来源/原hash边界、素材字体音效活动与API/H5/Admin HTTP MIME解码语义、127collector全流程；93后台字段过滤排序分页/允许动作/四角色/专用统计审批富文本标签导入导出批量维护；67实体状态/视觉UX/无障碍/多尺寸等全部原要求保留。不为凑93造75Vue，也不以通用CRUD省75功能。

九语递归叶键变量复数语义同文例外、H5/Admin/UI业务字段API错误三层与实际locale切换请求，阿语图标导航表格弹窗金额混排；币种成交快照/IANA跨日DST/国家/暗色五动画reduced-motion/PWA真实接管安装版本更新离线恢复私密缓存/多站点/MySQL准备与可用本地实例演练；代码质量、真实同条件前后LCP/交互INP/CLS原始样本/API P95错误率/全部请求字节含图/服务PID资源；恢复目标实际三服务DB身份/同源资源及订单钱包冻结库存奖品流水幂等outbox一致和重放回滚全部原条件继续。17932ms不可过2.5s，null无样本不是0或PASS，HTTP/resourceEnd不代WebVitals，未测不转外部BLOCKED。

SATISFIED必须全部适用条件真满足：真实非空证据路径数组、本次command_current/exit_code_current/actual_current和具体对象预期实值，禁止expected PASS actual PASS、completion=closed、see FINAL...代命令。部分子例/PARTIAL，失败非零，不warning/skip/删断言/吞错误或改旧失败。ROW正常/浏览器不NA，其余不适用须具体原来源证据，不能整行豁免。原图缺失逐行限制，不造像素率。

X01原后台有效会话/X02原素材真实刷新/X03真实支付通信OAuth承运地域供应商仅各对应外部原条件，J04独立不是第四组。本地未完不借外部挡，父项含真实外部条件保留PARTIAL并精确分本地完成/外部未测。固定保留“无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失”。

持续全部适用本地原条件/新子/170行/12比较真闭环。上下文不足精确CHECKPOINT未完父子场景、源码、最后命令退出、run实体证据、失败原因及下一动作，下一轮从此继续，不造全完、不让Codex补开发。交唯一FINAL/五专项/完整矩阵/四覆盖/原始证据索引/已知差异外部3组/性能迁移恢复和真实清理；原validator及本包普通/--completion仅结构门槛，不能证明业务或独立通过。全部本地真完成后称“本地自验交付，待Codex独立复审”。
''')
text('LOOP_SHORT.txt','''继续E:\\逆向\\1的docs/catpaw-r27-complete-loop-package全部原本地目标。先读准确CHECKPOINT/AUDIT_R26/完整LOOP，保留已好资金/dry-run等修复，优先概率odds_id冻结契约导致开奖500、提货金额toFixed空白、历史币种仍用当前钱包，再持续原批次0—7。原49/123/33TODO/67/93/10/12和53新增子条件全部核，不能只修新3问题或12组卡；UNRECONCILED不是全代码未实现，先核真实实现/证据复用。仅新一致性库/合成主体/127已证明自有完整端口组与真实身份，旧库主库原图证据未知进程不动，无旧凭据/原站/真实外联/生产发布。只改自验，不改独立列/锁/分母；正常失败/有效竞争/幂等回滚重启/必要浏览器实测，存实际命令退出和对象预期实值，更新唯一R15自验源和四覆盖/CHECKPOINT。API_VERIFIED/HTTP200/非空字串不是完成；无样本不PASS，不删断言。X01/X02/X03各限定外部，J04独立；未完成准确续接，全部本地真闭环才自验交付待独立复审。
''')
e=p/'LATEST_R26_EVIDENCE';e.mkdir(exist_ok=True)
for n in ['payment-independent-results.json','migration-independent-results.json','independent-checks.json','independent-checks-first.json','independent-checks-second.json','pickup-current-build.png','pickup-older-than-first20.png','probability-contract-audit.json','submitted-coverage-counts.json','r25-completion-gate.log','bootstrap.json','cleanup-final.json']:
 shutil.copyfile(ev/n,e/n)
sub=p/'SUBMITTED_R25_RECORDS';sub.mkdir(exist_ok=True)
for n in ['CHECKPOINT.md','ROW_COVERAGE.json','ISSUE_CLOSURES.json','SCOPE_RECONCILIATION.json','PUBLIC_COMPARISON_RECONCILIATION.json']:
 shutil.copyfile(r/'docs/catpaw-r25-complete-loop-package'/n,sub/n)
for n in ['r25-batch1-results.json','r25-batch2-7-results.json','R25_DELIVERY_REPORT.md']:
 shutil.copyfile(r/'docs/evidence/r15-20261111T065538Z-6d6954'/n,sub/n)
text('EVIDENCE_INDEX.md','# R26独立证据\n\n优先AUDIT_R26、LATEST_R26_EVIDENCE。综合回归原始根docs/evidence/codex-r26-20261111T094259Z/shop-attempt-1794390213513；源码版本/对象/DB/清理在该目录。LATEST_R24_EVIDENCE及REVIEW_EVIDENCE仅历史参考，不拿旧结果冒当前通过。实现代理另交本轮EVIDENCE_INDEX.json逐条件原始证据。\n')
write('LATEST_AUDIT_EXECUTIONS.json',{'run_id':'codex-r26-20261111T094259Z','scope':'Independent selected local checks only, not full original acceptance','commands':[{'command':'scripts/codex-r26-setup.py','exit_code':0},{'command':'scripts/codex-r26-payment.cjs','exit_code':0,'passed':13},{'command':'scripts/codex-r26-migration.py','exit_code':1,'passed':5,'failed':2},{'command':'src/api/scripts/r13-verify-shop.cjs','exit_code':1,'passed':106,'failed':20,'flags':['R13_GUARDS','R13_PRIZE','R13_WITHDRAWAL','R13_WITHDRAWAL_ALIASES','R13_OPEN','R14_BATCH1'],'CORS_fixture_note':'CORS_ALLOW_NO_ORIGIN=true on owned loopback test harness only; financial production check uses normal own-frontend Origin'},{'command':'vite build --outDir AUDIT/h5-dist','exit_code':0},{'command':'vite build --outDir AUDIT/admin-dist','exit_code':0},{'command':'scripts/codex-r26-check.cjs','exit_code':1,'passed':5,'failed':4,'note':'Additional console instrumentation runs preserve first/second observations. No product edits. Browser requests limited to owned frontend/API.'},{'command':'R25 validate_loop.py --completion','exit_code':1}]})
# Root reports from prior rounds are historical; leave original frozen reference untouched.
for name in ['AUDIT_R19.md','AUDIT_R24.md']:
 f=p/name
 f.write_text('> 历史材料，当前事实以AUDIT_R26为准；不得按旧反例重报已修功能。\n\n'+f.read_text('utf8'),encoding='utf8')
print(json.dumps({'groups':len(doc['issues']),'additional_conditions':sum(len(i['subconditions']) for i in doc['issues']),'rows':len(read(p/'ROW_COVERAGE.json')['rows'])}))
