from pathlib import Path
import json,collections,hashlib,shutil,zipfile,datetime
root=Path(__file__).resolve().parents[1]
base=root/'docs/catpaw-r15-package'
context=root/'docs/codex-audit-r16-context'
state=json.loads((context/'CURRENT_RUN.json').read_text('utf8'))
ev=Path(state['evidence_dir'])
pack=root/'docs/catpaw-r16-review-package'
pack.mkdir(exist_ok=True)
def read(p):return json.loads(p.read_text('utf-8-sig'))
def write(p,obj):p.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def md(name,s):(pack/name).write_text(s.strip()+'\n',encoding='utf8')
tasks=read(base/'TASKS.json')['tasks'];conditions=read(base/'CONDITIONS.json')['conditions']
pending=[x for x in tasks if x['id'] not in ['J04','X01','X02','X03'] and x['self_status_current']!='SELF_TEST_PASS']
remaining=[x for x in conditions if x['scope']=='LOCAL' and x['status']!='SELF_TEST_PASS']
assert len(tasks)==49 and len(pending)==44 and len(remaining)==116
counts=dict(collections.Counter(x['self_status_current'] for x in tasks))
summary={'review':'Codex R16 independent review of R15 continuation','date':'2026-11-10','verdict':'NOT_COMPLETE','parent_counts':counts,'local_parents':45,'local_parents_signed':1,'local_parents_not_fully_closed':44,'local_conditions':119,'local_conditions_self_pass':3,'local_conditions_pending':116,'local_condition_status':dict(collections.Counter(x['status'] for x in conditions if x['scope']=='LOCAL')),'external_groups':['X01','X02','X03'],'independent_only':['J04'],'unclosed_local_parent_ids':[x['id'] for x in pending],'public_comparison_pending':[x['id'] for x in read(base/'PUBLIC_COMPARISON_SUBTASKS.json')['items'] if x['status'] not in ['SELF_TEST_PASS','LOCAL_COMPLETE_EXTERNAL_PENDING','SCOPE_EXCLUDED_WITH_EVIDENCE']],'regression':{'passed':138,'failed':0,'evidence':str(ev/'shop-attempt-1794284135004/shop-summary.json')},'focused_verdict':read(ev/'independent-verdict.json'),'completion_gate_exit':1,'warning':'44 are unclosed parent acceptances, not 44 newly identified bugs. Ledger counts do not quantify implementation percentage.'}
write(pack/'REVIEW_SUMMARY.json',summary)
write(pack/'REMAINING_LOCAL.json',{'source':'docs/catpaw-r15-package/CONDITIONS.json','snapshot_only':True,'parents':pending,'conditions':remaining})
issues=[
 ('R16-01','P0','B01/R6-P1-02','锁箱可以被省略 play_type 的购单绕过','锁箱200后另一会员省略玩法参数购买仍200，钱包实际扣2580 JPY。','玩法类型必须从服务端可信盒配置判定，检查所有普通/别名入口；省略、normal、yfs均不能绕过对应锁与批次库存规则；双正常主体双进程争同箱，拒绝方无资金/订单/库存变化，持有人只成功一次。'),
 ('R16-02','P0','B01/R6-P1-02','同号更换箱号未拒绝','首笔 yfs 成功后同 request_id、xiang_number 1→2，返回200和相同订单。','统一规范化业务摘要，涵盖玩法/盒ID/批次箱号/数量和适用业务参数；外层重试、事务内竞争使用相同摘要。原参重放一次，同号变参409且零写入；新号可按业务规则新购。'),
 ('R16-03','P0','B01/V01/R6-P1-02','爬塔仍超过最高配置层','仅配置1、2层且100%升，两次挑战到2、3层。','在事务中约束最高/最低层，顶层是否终止按来源规则明示，不得反复刷奖励；保留已修(member,box)主键和正确接口，补层边界/有效竞争/幂等/奖品资产库存/故障回滚。'),
 ('R16-04','P0','B01/B05','福利池无可派奖库存仍提交报名','可用候选库存耗尽后 join 接受，status=0、rewards=[]、名额已占用；有库存对照可正常发2奖扣2库存。','按已有来源契约完成结算：候选/库存不足必须原子拒绝并回滚参与/名额/累计值；若原规则有延后开奖，必须实现明确状态机/结算worker/恢复退出并证实最终资产，不得把永久status0算完成。保留负数拒绝与有库存派奖修复。'),
 ('R16-05','P1','V01/V02/V03/R6-P1-04/R6-P2-02','67页343断言不能证明真实页面闭环','r15-verify-p1-03-h5-pages.cjs:246 将HTTP200或业务400/404均算API可用；文件/template/router包含为主要断言，无67页浏览器动作。','保留原67行和参数映射，每页用真实合成实体执行原适用正常/空/加载/失败/提交/失效，保存浏览器网络、DB变化、截图及UI断言；正常必须业务成功。错误场景单独预期，不能全局允许400/404。'),
 ('R16-06','P1','R6-P1-07/A01/A02','93页556断言不能证明全部后台动作与角色','r15-verify-p1-04-admin-pages.cjs:248/275允许过滤400、角色404；单admin token查询角色URL不等于四角色授权测试。','93行按允许动作和真实工作流验证，四个独立角色正常登录分别做资源/动作/字段范围/越权负例，核状态、DB和审计；列表分页/过滤排序比较实际记录；专用页面浏览器操作。无需为凑数新建75个Vue。'),
 ('R16-07','P1','Q03/Q02','性能把错误/拒绝请求算成功样本','latency忽略异常后仍push时间；无token请求profile/prize；并发成功只检查非null；process.memoryUsage量的是测试脚本。','成功业务样本校验HTTP+业务码+实体，错误率单列并使必要失败非零；测实际服务PID资源，同机同fixture冷热对照，保存原始P95/LCP/真实交互INP/CLS/请求与含图字节；无样本不能通过。'),
 ('R16-08','P0','J02/J01','部署恢复脚本无真实重启且可能覆盖活动DB','deployment脚本copyFile恢复RUNTIME_DB，sqlite失败退化为文件非空；testRestartReplay仅health+文件/表检查。此脚本本轮未执行。','先增加活跃新run/实际自有服务DB身份写保护；在线SQLite一致性backup，恢复到另一全新隔离DB，实际启动已构建三服务并核新PID/DB，再真实停止/重启自有进程重放同号；比较余额、订单、库存、流水、outbox、幂等。不能覆盖活动库或用fs.copyFile在线替代backup。'),
 ('R16-09','P1','S00/J03','矩阵把J04当PASS且证据指向旧run','matrix脚本every SELF_TEST_PASS或CODEX_ONLY→PASS，报告2PASS包含J04；实际TASKS仍1/9/35/1/3。AUDIT_CLOSURES多项引用前一run。','J04只保留CODEX_ONLY，不动independent_status；外部三组单列。对每个CLOSED核源码/命令/run/对象/证据是否实际适用，已被本轮反例推翻项重开自验层；不得仅补CONDITIONS使门槛通过。原11专项仍逐全部acceptance复核，未独立测的不可批量签过。')]
write(pack/'REPAIR_WORKCARDS.json',{'note':'Additional mandatory local subcases; do not replace original 49 parents or 123 conditions. These IDs are review issue IDs, never replacement task IDs.','items':[dict(zip(['id','priority','parents','title','observed','required'],row),status='OPEN') for row in issues]})
md('AUDIT_R16.md',f'''# R16 对 R15 续跑的独立复审

结论：尚未完成，不能认定全部正常或功能齐全。11个专项自报PASS不等于原44父项闭环，且部分专项结论被本轮反例推翻。

当前原始台账49项：1 SELF_TEST_PASS（S01）、9 FAIL、35 PARTIAL、1 CODEX_ONLY（J04）、3 DEPENDENCY_REVIEW（X01/X02/X03）。45个本地父项中仍44项未完整签收。123子条件中本地119：3自验通过、27失败、89待做，合计116未关闭。另1独立和3外部。此为签收/证据余量，不是44个全新缺陷，不应换算实现完成百分比。

报告的2PASS/38PARTIAL源于新矩阵将J04计PASS并把3个外部组并入PARTIAL；实际TASKS尚为上述1/9/35/1/3。父项失败ID：S00、R6-P1-05、R6-P1-02、B01、R6-P2-01、L01、Q03、E01、J03。

## 本次实际执行

从Catpaw本轮runtime以SQLite只读backup创建一致性副本 `{state['run_id']}`，登记完整profile API/H5/Admin=3750/5823/5824。核对真实API进程PID/run/profile/DB后，以新合成账号正常登录。现有3660/5733/5734服务保持原PID，不接管或重启。

- 现有商城/普通购抽/重抽及提现等范围回归：138 PASS、0 FAIL，exit 0。只是已选范围，未做67/93完整浏览器验收。
- 定向独立判定：3 PASS、4 FAIL，exit 1。HTTP两反例为锁箱绕过和同号变箱号；服务层两反例为爬塔超顶和福利池无候选提交未结算。
- 正向保留：同会员第二塔可建立独立进度；负数参与已拒绝；有库存的福利池可发2奖扣2库存；隐藏奖库存可扣且prize_record存在。PtDetails已改调用common/tower_challenge。不能继续写旧“页面仍走501”“多塔主键未修”“负数仍自动变1”。
- 原GET愿望卡本次返回业务400，说明路由存在，不证明完整成功链；未复现旧404。不把该前置不足结果签功能PASS。
- 67/93脚本、性能和部署脚本做了源代码审查，发现错误码放行/无业务样本/模拟重启等缺口。危险恢复脚本未执行。九语语义/RTL、全部十玩法、完整67/93浏览器和真实前后性能本轮未全量独立测，不宣称通过。
- 结构校验exit 0；`validate_package.py --completion` exit 1，明确116本地子条件未关闭。校验器按自身逻辑刷新了R15的SELF_STATUS_SUMMARY；未修改TASKS/CONDITIONS/锁或独立状态。

## 具体返修

'''+'\n\n'.join(f'### {i[0]} {i[3]}\n\n实际：{i[4]}\n\n必须完成：{i[5]}' for i in issues)+f'''

## 证据与边界

实际证据根：`{ev.relative_to(root).as_posix()}`。优先读independent-verdict.json；原始counterexamples中的部分name是复用旧假设标签，以实际值和verdict的excluded_observations为准，不能拿旧标签作结论。

本次不改产品，不修改原49/67/93/10分母、ID/acceptance/trace/独立状态或锁；原始旧证据只读。测试只向自有新副本写入。临时审查入口在退出前恢复R15，审查run封存为FRESH_RUN_REQUIRED，仅保留完整端口登记。

固定限制：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。X01/X02/X03三类外部子项保留，其余本地条件继续。
''')
md('README.md','''# R16 复审与完整续跑套件

先读 AUDIT_R16.md、REVIEW_SUMMARY.json、REPAIR_WORKCARDS.json、EXECUTION_GUIDE_R16.md、CHECKPOINT.md、LOOP.txt，再读 R15_REFERENCE/ 全部原主文件和 reference 历史要求。此包补充最新事实，不缩减任何原要求。

唯一活跃任务源仍为 docs/catpaw-r15-package/TASKS.json 与 CONDITIONS.json，受控入口 docs/CURRENT_EXECUTION_PACKAGE.json 已恢复该包。R16的R15_REFERENCE只是交接只读快照，禁止执行其中旧命令/恢复脚本或把其CURRENT_RUN当活跃run。不要另建第二份活跃TASKS。

REMAINING_LOCAL.json逐字保留44个未闭环父项及116个未关闭本地子条件。R15_REFERENCE含全部49任务/123条件、原33TODO、67/93/10、12公开比较项和原历史指导。9张新增返修卡只是补充，不是任务总量。LOOP.txt可直接发Catpaw，要求实现与自验；Codex继续独立复审。

本包没有替Catpaw修改业务或签通过。R15报告的343/556/95/36等计数不直接接受为完整原验收。已修功能保留，先查实现和证据补差，不从头重造，也不只更新状态。
''')
md('EXECUTION_GUIDE_R16.md','''# 执行约束与完整循环

仍按R15 EXECUTION_GUIDE批次0至7覆盖全部原acceptance。原ID/acceptance/trace/independent_status/TASK_BASELINE_LOCK/PACKAGE_BASELINE不得改；原33TODO及原123子条件全部保留。可追加测法和新发现适用子例，不删、降级或改分母。

批次0：先审查写工具，尤其R16-08部署脚本；再以只读SQLite backup新建一致性运行库，不能写本次Codex库或任一旧证据。用正式prepare_run工具前先审其来源hash和新副本逻辑；不删写保护。完整API/H5/Admin profile登记，冲突换整组。保留3430及3660/5733/5734和任何未知PID。只用127.0.0.1、随机合成账号与四角色正常登录，确认实际PID/run/DB/profile/端口。禁止旧凭据/.env秘密/旧Cookie、原站或私人第三方、真实外联、规避验证/拦截；远程缺条件只登记X01/X02/X03对应子项。

优先修R16-01至04真实业务反例、R16-08写保护和恢复流程、R16-05至07及09虚假通过测法，再继续批次1资金商城/账号/数据，批次2十玩法仓库运营，批次3来源素材collector与93后台，批次4完整67功能视觉UX，批次5九语三层RTL/币种/时区/扩展，批次6代码/真实前后性能/部署恢复，批次7原范围终审。原11专项全部适用条件继续验，未在本次独立测到不等于PASS。

每个条件循环：读取原acceptance与来源→核已有实现/真实可复用证据→修实际缺口→正常/失败/有效双主体双进程竞争/同号重放变参/新号/故障回滚/重启和必要浏览器→断言响应、DB、钱包/冻结、库存、订单、流水、幂等、最终状态及UI→存原始命令/cwd/非秘密环境/run/PID/DB/profile/源码hash/退出码/截图与对象ID→只更新自验列/条件和CHECKPOINT→取下一未关闭条件。

199CNY×2=39800分，汇率20时JPY应扣7960；129CNY应扣2580JPY。币种最小单位/订单显示/支付状态统一；旧混合单位按来源版本隔离迁移dry-run/备份/回滚，不能全表除100。保留已修商城/提现/退款/佣金、正确隐藏奖、多塔主键、池数量拒绝及正常派奖、PtDetails正确接口。

67/93不是文件或返回码数量：每行实体、动作/允许角色、状态、API、DB和真实浏览器；正常业务必须成功，400/404只可在明确负例中预期。9语非空键或95断言不代表语义/业务错误/Admin/RTL全覆盖；性能失败响应和无样本不能进成功P95；恢复必须在新目标实际启停与重放，不能覆盖活动DB或用非空文件代账目一致。

素材/采集器只接127 fixture，API/H5/Admin HTTP/MIME/解码；公开页12子项逐条实现或有证据范围决议，不新增远程步骤。没有原图/原会话写逐项限制，不造像素率。固定：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。

证据必须真实非空数组；command_current/exit_code_current/actual_current写实际执行。任何未测/部分不签父项，不能把本地未完成改外部；有真实外部子条件的父项保留PARTIAL并单列已完成本地范围。J04不能由实现者签PASS，不是外部第四组。正常结构校验与--completion仅校验门槛，不能作为产品通过。

退出门槛：所有适用本地原条件及新增反例关闭、公开比较逐项有决议、必要回归与真实浏览器通过、动态49总和正确。交唯一FINAL、UI/UX/CODE/I18N/ASSET五专项、49/67/93/10完整矩阵、12比较项、证据索引、迁移/性能/部署/差异/外部三组及自有进程清理。未达门槛继续，不把某批做完称全完成；上下文不足精确CHECKPOINT后续接，不让Codex补开发。
''')
md('CHECKPOINT.md','''# 下一次续跑点

当前不是最终交付。44本地父项/116本地子条件尚未完整关闭；3组外部、J04独立另列。不要从“只更新CONDITIONS”开始。

下一动作：读取完整R16补充与R15原acceptance，先静态修复/保护部署写脚本，准备新一致性隔离库和完整空闲端口组。随后重现并修R16-01锁箱参数绕过、R16-02同号变箱、R16-03塔顶越界、R16-04无候选池未结算；完成响应+DB守恒断言后，修67/93/性能/部署/矩阵测法，按原批次1-7持续补齐其余条件。

最后独立判定命令：Node scripts/codex-r16-verdict.cjs，exit 1（3 PASS/4 FAIL）；结构completion gate exit 1，116本地未关。该审查库封存，只读，不可续跑。新一轮不要执行本包R15_REFERENCE下的工具，或重新运行审查脚本向审查证据写入。

下一轮CHECKPOINT必须带父项ID/子条件ID/最后实际命令与退出码/源代码版本/实体ID/证据/准确下一动作；只能记录已验证完成，不因修复计数全部绿就签全部原父项。
''')
md('LOOP.txt','''进入 E:\\逆向\\1。执行 docs/catpaw-r16-review-package/ 的完整续跑要求。你是Catpaw实现和自验代理，Codex独立复审。先依次读README、AUDIT_R16、REVIEW_SUMMARY、REPAIR_WORKCARDS、EXECUTION_GUIDE_R16、CHECKPOINT、REMAINING_LOCAL，再读R15_REFERENCE完整原要求/历史reference及67/93/10/12比较项。事实以R16独立实际值为准，历史远程步骤禁止执行。

结论尚未完成：原49项=1自验通过S01+9失败+35部分+J04独立+X01/X02/X03三组外部；仍44本地父项未完整关闭，本地119子条件仅3自验通过、27失败、89TODO，116未闭环。原11专项自报PASS不等于父项通过，更不是只需补台账。J04不能计PASS或第四外部。

唯一活跃TASKS/CONDITIONS和运行入口保持docs/catpaw-r15-package，R16内快照只读，不创建第二份台账；自验只改self/条件列，independent_status/锁/原ID/acceptance/trace/33TODO/49/67/93/10/原子条件不得变。先核实际实现和证据，保留已修链路，逐缺口补齐。

先审并修部署脚本写保护，再新建SQLite一致性副本和合成账号/四角色，核实际服务DB/run/PID/profile/端口，固定完整API/H5/Admin组，冲突换整组。禁止写旧runtime/Codex审查库/主库/原图/快照/hash/旧证据；3430、3660/5733/5734和未知用户PID不动。只127.0.0.1；不读旧凭据/.env秘密/旧Cookie，不原站登录探查采集、不第三方私人系统/真实外联、不规避验证和工具拦截。外部缺条件只登记对应X01/X02/X03子项并继续本地。

优先关闭R16四个真实反例：省略play_type绕过一番赏锁箱并扣款；同request_id变xiang_number仍200；配置最高2层却升到3；福利池无可用候选仍占名额status0未结算。必须从可信服务端玩法配置防绕过、完整业务摘要防变参、事务内层边界和奖励资产库存、无候选原子拒绝或有原依据且完整可恢复的延后结算。保留正确PtDetails接口、多塔主键、负数拒绝、有库存派奖与商城/提现修复。再清67/93测试放行400/404、性能错误样本/测试器内存、部署假重启/覆盖活动DB、J04矩阵误算等问题。

严格按原GUIDE批次0-7循环到全部本地完成：下一未关原条件→核已有实现/证据→修缺口→正常/失败/有效双主体双进程竞争/幂等同参一次变参拒绝新号可行/故障回滚/实际重启/必要真实浏览器→断言响应+DB+资产库存状态UI→保存实际命令退出码/源码hash/run/PID/DB/对象/原始结果→更新台账/CHECKPOINT→下一项。不能只跑专项修复或第一批就报告全部完成。

继续全部原资金商城/账号数据与历史单位迁移、十玩法/仓库运营、来源/素材/三服务HTTP解码/本地collector、93实际动作及四角色、67真实功能/视觉UX、九语三层/RTL、五币种/IANA日切、暗色动画/PWA/站点/MySQL准备、代码/真实同条件前后性能/实际部署恢复。199CNY×2在汇率20下JPY扣7960，129CNY扣2580；历史订单逐来源版本方案不盲除100。

不能用HTTP200/错误码放行/文件存在/非空键/静态token/断言数量替业务正确。必要失败非零，不warning/skip/删断言；样本不足不算性能通过。没有原图不造像素率；固定保留“无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失”。公开比较12项全保留，已保存公开页仅作需求参考，不访问演示/登录/下载/购买入口。

每个PASS必须全部适用原条件完成，真实非空evidence_current数组和本次command_current/exit_code_current/actual_current。只有部分就留子例和PARTIAL。运行原validate_package.py及--completion，它们不证明产品通过。动态重算自验/独立/外部三口径，父项有外部原条件时明确本地完成与外部未测，不冒全通过。

持续至全部本地可执行条件闭环才交唯一FINAL、五专项、49/67/93/10及12比较矩阵、证据索引、已知差异/外部三类/迁移性能部署和自有进程清理。上下文不足精确更新未完ID/子条件/命令退出/实体/下一动作后续接，不能称全完成，不要求Codex补开发。最终称“本地自验交付，待Codex独立复审”。
''')
# Full original acceptance/reference preserved for a self-contained handoff; never executed from this snapshot.
target=pack/'R15_REFERENCE'
shutil.copytree(base,target,dirs_exist_ok=True)
input_hashes={f.relative_to(target).as_posix():hashlib.sha256(f.read_bytes()).hexdigest() for f in target.rglob('*') if f.is_file()}
write(pack/'REFERENCE_HASHES.json',input_hashes)
for name in ['independent-verdict.json','independent-http-counterexamples.json','independent-service-counterexamples.json','bootstrap.json','independent-http-cleanup.json','listeners-after.json','completion-gate.log']:
 dest=pack/'REVIEW_EVIDENCE'/name;dest.parent.mkdir(exist_ok=True);shutil.copyfile(ev/name,dest)
write(pack/'EXECUTION_RECORD.json',{'cwd':str(root),'node':'C:/Users/Administrator/AppData/Local/hermes/node/node.exe','python':'D:/dev-tools/Python311/python.exe','commands':[{'command':'scripts/codex-r16-setup.py','exit_code':0,'actual':'Consistent readonly source backup + full profile registration'},{'command':'src/api/scripts/r13-verify-shop.cjs','env':{'DB_PATH':state['database'],'RUN_ID':state['run_id'],'V6_PROFILE':state['profile'],'TEST_API_URL':'http://127.0.0.1:3750','R13_GUARDS':'1','R13_OPEN':'1','R13_PRIZE':'1','R13_WITHDRAWAL':'1','R13_WITHDRAWAL_ALIASES':'1'},'exit_code':0,'actual':'138 PASS; selected HTTP/DB regression only'},{'command':'scripts/codex-r16-http.cjs','exit_code':0,'actual':'Observation capture, not product PASS'},{'command':'scripts/codex-r16-probes.cjs','first_exit_code':1,'exit_code_after_catching_expected_negative_rejection':0,'actual':'First capture halted on correctly rejected negative count; no assertion removed; final verdict separately asserts rejection'},{'command':'scripts/codex-r16-verdict.cjs','exit_code':1,'actual':'3 PASS/4 FAIL'},{'command':'docs/catpaw-r15-package/validate_package.py','exit_code':0,'actual':'Structural acceptance only; refreshes SELF_STATUS_SUMMARY'},{'command':'docs/catpaw-r15-package/validate_package.py --completion','exit_code':1,'actual':'116 unfinished LOCAL conditions'}]})
# Restore pointer byte-for-byte only when still owned by this audit; do not clobber a concurrent user's change.
pointer=root/'docs/CURRENT_EXECUTION_PACKAGE.json'
assert read(pointer).get('package_dir')=='docs/codex-audit-r16-context','Concurrent pointer change; inspect before restoring'
pointer.write_bytes((ev/'before-package-pointer.json').read_bytes())
state['status']='FRESH_RUN_REQUIRED';state['handoff_note']='Independent audit complete. Evidence frozen. Never write this DB again.'
write(context/'CURRENT_RUN.json',state)
listeners=read(ev/'listeners-after.json');listeners=listeners if isinstance(listeners,list) else [listeners]
assert not any(x['LocalPort'] in [3750,5823,5824] for x in listeners)
assert {(x['LocalPort'],x['OwningProcess']) for x in listeners if x['LocalPort'] in [3660,5733,5734]}=={(3660,38204),(5733,38652),(5734,75148)}
source=Path(read(ev/'bootstrap.json')['source'])
cleanup={'restored_pointer':read(pointer),'audit_run_frozen':True,'audit_ports_no_listeners':[3750,5823,5824],'user_listeners_unchanged':listeners,'source_sha256_after_review':hashlib.sha256(source.read_bytes()).hexdigest(),'source_sha256_matches_bootstrap':hashlib.sha256(source.read_bytes()).hexdigest()==read(ev/'bootstrap.json')['source_sha256_before'],'owned_http_pid_cleanup':read(ev/'independent-http-cleanup.json'),'user_processes_stopped':False,'immutable_ledger_bytes_unchanged':{name:(base/name).read_bytes()==(ev/('submitted-'+name)).read_bytes() for name in ['TASKS.json','CONDITIONS.json','AUDIT_CLOSURES.json']}}
assert all(cleanup['immutable_ledger_bytes_unchanged'].values())
write(ev/'cleanup-final.json',cleanup);write(pack/'PROCESS_CLEANUP.json',cleanup)
(root/'docs/CODEX_AUDIT_R16.md').write_bytes((pack/'AUDIT_R16.md').read_bytes())
manifest={f.relative_to(pack).as_posix():hashlib.sha256(f.read_bytes()).hexdigest() for f in pack.rglob('*') if f.is_file() and f.name!='MANIFEST.json'}
write(pack/'MANIFEST.json',manifest)
archive=root/'docs/catpaw-r16-review-package.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
 for f in pack.rglob('*'):
  if f.is_file():z.write(f,f.relative_to(pack.parent).as_posix())
with zipfile.ZipFile(archive) as z:assert z.testzip() is None
print(json.dumps({'package':str(pack),'zip':str(archive),'parents_remaining':len(pending),'conditions_remaining':len(remaining),'manifest_files':len(manifest),'source_unchanged':cleanup['source_sha256_matches_bootstrap'],'audit_processes_cleaned':True},ensure_ascii=True))
