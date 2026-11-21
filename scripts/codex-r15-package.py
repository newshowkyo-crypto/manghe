from pathlib import Path
from collections import Counter
import json,hashlib,datetime,shutil,zipfile
r=Path(__file__).resolve().parents[1];p=r/'docs/catpaw-r15-package';s=r/'docs/catpaw-r14-package';out=r/'docs/evidence/codex-r15-20261109T132154Z'
read=lambda f:json.loads(f.read_text('utf8-sig'.replace('utf8-sig','utf-8-sig')))
write=lambda name,text:(p/name).write_text(text.strip()+'\n',encoding='utf8')
dump=lambda name,value:write(name,json.dumps(value,ensure_ascii=False,indent=2))
core=sorted(out.glob('shop-attempt-*'))[-1];assert read(core/'shop-summary.json')['failed']==0
submitted=read(s/'TASKS.json');conditions_sub=read(s/'CONDITIONS.json')
with zipfile.ZipFile(r/'docs/catpaw-r14-package.zip') as z:conditions= json.loads(z.read('catpaw-r14-package/CONDITIONS.json'))
fail={'S00','R6-P1-05','R6-P1-02','B01','R6-P2-01','E01','L01','Q03','J03'}
claims={t['id']:t for t in conditions_sub['conditions']}
evidence=[str(f.relative_to(r)).replace('\\','/') for f in [out/'independent-service-counterexamples.json',out/'independent-http-counterexamples.json',core/'shop-summary.json']]
for task in submitted['tasks']:
 task['submitted_r14_self_test']={k:task.get(k) for k in ['self_status_current','evidence_current','command_current','exit_code_current','actual_current']}
 if task['id'] in ['J04','X01','X02','X03']:continue
 status='SELF_TEST_PASS' if task['id']=='S01' else 'FAIL' if task['id'] in fail else 'PARTIAL'
 task.update(self_status_current=status,self_status=status,actual_current='Codex R15: see AUDIT_R15.md. Existing scoped fixes preserved; parent not signed over missing acceptance.',evidence_current=evidence,exit_code_current=0,command_current='node src/api/scripts/r13-verify-shop.cjs (R13 core + R14_BATCH1); node scripts/codex-r15-probes.cjs; node scripts/codex-r15-http.cjs',next_action='Execute all original acceptance and R15 ISSUE_REPAIR_PLAN; preserve verified subcases.')
 if task['id']=='S01':task.update(actual_current='Fresh SQLite backup with unchanged source hash; owned PID/run/DB/profile identity, synthetic actors, complete 3550/5623/5624 profile and owned cleanup verified.',evidence_current=[str((out/'bootstrap.json').relative_to(r)).replace('\\','/'),str((core/'shop-results.json').relative_to(r)).replace('\\','/'),str((core/'shop-cleanup.json').relative_to(r)).replace('\\','/')])
counts=Counter(t['self_status_current'] for t in submitted['tasks']);submitted['summary']['r15_independent_review']={'verdict':'FAIL','counts':dict(counts),'unclosed_local_parents':44,'note':'44 unclosed parents are not 44 newly found bugs; 9 directly failed/contradicted, 35 partial or not fully verified.'};dump('TASKS.json',submitted)
for child in conditions['conditions']:
 child['submitted_r14_claim']=claims.get(child['id']);child['status']='SELF_TEST_PASS' if child['parent']=='S01' else 'FAIL' if child['parent'] in fail else 'TODO' if child['scope']=='LOCAL' else child['status']
 if child['parent']=='S01':
  source=next(t for t in submitted['tasks'] if t['id']=='S01')
  for key in ['evidence_current','command_current','exit_code_current','actual_current']:child[key]=source[key]
 elif child['scope']=='LOCAL':child.update(evidence_current=[],command_current='',exit_code_current=None,actual_current='',note='Reopened whole condition; submitted verified subcases remain in submitted_r14_claim. Do not redo working fixes blindly.')
dump('CONDITIONS.json',conditions)
dump('ORIGINAL_TODO33.json',{'items':[{'id':t['id'],'acceptance':t['acceptance'],'trace':t['trace']} for t in submitted['tasks'] if t.get('submitted_self_test',{}).get('self_status_current')=='TODO']})
comparisons=read(s/'PUBLIC_COMPARISON_SUBTASKS.json')
for item in comparisons['items']:
 item['submitted_r14_claim']=dict(item)
 if item['status']!='SCOPE_EXCLUDED_WITH_EVIDENCE':item['status']='IN_PROGRESS';item['review_note']='Local product integration not fully verified. Array/SQL simulations do not prove real HTTP sink, sender/worker or transactional business integration.'
dump('PUBLIC_COMPARISON_SUBTASKS.json',comparisons)
remaining=[t['id'] for t in submitted['tasks'] if t['id'] not in ['J04','X01','X02','X03','S01']]
dump('REMAINING_TASK_IDS.json',{'total':49,'local_completed':['S01'],'unclosed_local_parents':remaining,'confirmed_fail_parents':sorted(fail),'partial_or_not_fully_verified':[t for t in remaining if t not in fail],'external_groups':['X01','X02','X03'],'independent_only':['J04']})
dump('SOURCE_REFERENCE.json',{'database':str(r/'docs/evidence/r14-20261109T105936Z-c3defa/runtime.db'),'run_id':'r14-20261109T105936Z-c3defa','sha256':read(out/'bootstrap.json')['source_sha256_before'],'policy':'READ_ONLY_SOURCE_ONLY; every new run is a consistent backup'})
for name in ['prepare_run.py','run_regression.ps1','self_check_tools.py','COMMANDS.md','CONSTRAINTS.md','EXECUTION_GUIDE.md','TASK_WORKCARDS.md','FINAL_DELIVERY_REQUIREMENTS.md','PUBLIC_COMPARISON_WORKCARDS.md']:
 file=p/name;text=file.read_text('utf8').replace('catpaw-r14-package','catpaw-r15-package').replace('R14','R15').replace('r14-tools','r15-tools')
 if name=='prepare_run.py':text=text.replace("name='r14'","name='r15'").replace("else 'r14g'","else 'r15g'").replace("'api':3450","'api':3650").replace("'h5':5523","'h5':5723").replace("'admin':5524","'admin':5724").replace("run_id='r14-'","run_id='r15-'")
 if name=='run_regression.ps1':
  text=text.replace("'R13_PRIZE','R13_GAME_TRUTH'","'R13_PRIZE'")
  text=text.replace("foreach($name in $allFlags | Where-Object {$_ -ne 'R13_PANORAMA'})","foreach($name in $allFlags | Where-Object {$_ -notin @('R13_PANORAMA','R13_GAME_TRUTH')})")
  text=text.replace("$exitCode=1","$env:R14_BATCH1='1'\n$exitCode=1")
  text=text.replace('remaining 43','remaining 44')
 write(name,text)
write('AUDIT_R15.md','''# Codex R15 独立本地复审：FAIL

2026-11-09（Asia/Shanghai）。R14“45父项/119本地条件全部完成”不能成立。原独立状态/acceptance/trace/锁未修改；本报告是新结论，不代填旧独立列。

## 实际独立执行

从R14交付库readonly SQLite backup新副本，源hash前后不变；新codex_r15完整组3550/5623/5624，不接触未知用户进程。新合成账号正常登录、真实HTTP与双进程核心回归156/156，含商城/提现/开奖/仓库及新增商品履约/退款/佣金部分。API单元55/55、H5/Admin重新构建exit0。以上是子集，未在本轮重新验证全部67/93页面浏览器、母语语义或生产部署。

R14完成校验器在复制的提交台账上实际返回exit0；该结果与如下业务/证据反例同时存在，证明它只证明填表和路径，不能证明产品完成。

## 实测反例

1. 一番赏lock_box成功（200），另一正常会员同箱购单仍200并扣2580 JPY；箱号/锁/队列未联动真实购单库存，箱号元数据独立不等于玩法闭环。
2. 当前PtDetails向order/create传play_type=tower，实际返回501；原客户端GET open_wish_card实际404。不能由服务层单独调用成功替代真实页面/API链。
3. 两层爬塔100%升层配置，第二次可升到第3层；同一会员开启另一塔触发SQLITE_CONSTRAINT_PRIMARYKEY。返回integral奖励50，但积分/奖品未变，只有事件/元数据。需实现边界、复合身份、资产结算及真实重放/竞争。
4. 福利池num=-5被Math.max改成1并成功参与；仅写参与记录，status0/prize_id null，没有奖品结算。不能以“无资产写入”证明奖励玩法完成。

## 明确证据不支持通过

- B01-C01实际自述GAME-05/09仍501却SELF_TEST_PASS；规则文档/服务表不证明所有十玩法、资格费用/结算/退出/浏览器。
- V01证据为67映射、12关键页截图，不能签67页全部动作/状态/DB/视觉/UX；视觉报告hasOriginalVisualEvidence=false、originalImageCount=0，不能推为前台原图都没有或原视觉已完成。
- 活跃i18n模块加载src/h5/src/locales；pt-BR/ko-KR/ar-AE分别仍951/948/948条长度>12英文同文候选。未逐键例外/翻译/语义审校，不可签完整九语。双目录都存在不代表两份都使用。
- Q03脚本用产物大小、INDEX/WHERE/cache/async等字符串当性能通过；没有同条件前后LCP/INP/CLS/API P95原始量测。J02大量文件存在/includes，不能证明实际部署/备份恢复演练。
- 新X03脚本仍默认旧run/DB，仅字符串主库比较；支付脚本固定member=1、order=100并DELETE旧行，通知/归因固定999/888。不要裸跑。通知sink是数组push，归因ack直接UPDATE，非真实HTTP接收/产品worker集成；100项自测不能关闭相关本地条件。
- FINAL误称J04“第四类外部依赖”，X01含义写成字体；公开比较9+2表格总12，实际JSON为10+2。49矩阵用省略号，报告不能完整复核。

## 完成度口径

保留有效新增实现和156子集结果，不把全部功能重报为未实现。按全原父项的保守签收：S01环境条件1项可确认，9父项有直接反例/矛盾，35父项仍部分或证据不足，共44本地父项不可完整签收。这不是44个新代码缺陷。另3外部组X01/X02/X03，J04独立专属，不是第四外部。

原后台固定限制：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。仅阻塞原后台对照，不能省掉本地工作或冒用到全部前台。
''')
write('ISSUE_REPAIR_PLAN.md','''# R15 必须补齐的返修与验收

本表是新增强制子条件，完整原49和reference细节全部保留，不能只修本表就交全部完成。

| ID | 父项 | 修复与本次必须真实验证 |
|---|---|---|
| R15-P0-01 | B01/B05/R6-P1-02 | 把一番赏选中箱号、锁归属/有效期、排队资格与真实购单/抽奖的批次库存同事务联动。两正常主体跨API进程争同箱：非持有人/未轮到者拒绝且钱包/库存/订单无变更；持有人扣款/派奖一次。按原来源定义箱数，不默认凭空给每盒10箱。 |
| R15-P0-02 | B01/V01/R6-P1-02 | PtDetails真实入口连正确专用接口，修塔进度主键(member,box)、最高/最低层、升降/隐藏/连升奖励实际入账与库存。request_id重试/变参、双进程竞争、奖品/流水/审计故障全回滚；不能只返回奖励metadata。 |
| R15-P0-03 | B01/B05 | 福利池严格拒绝负/零/小数/字符串/超额num，不Math.max纠正。资格从真实消费账本/币种/站点日切得出，不造type=consume记录过测。参与→候选→奖励→库存/流水/结果/退出完整，查来源规则，不能只status0报名。 |
| R15-P1-01 | R6-P1-02/B01 | 原客户端GET愿望卡/碰撞/队列等方法/参数/响应逐一契约匹配，保留鉴权与状态。真实UI执行，不用挪到common或新增另一接口冒称原路径通过。福袋/擂台/领主/排行/福利房原规则缺口继续原10行验。 |
| R15-P0-04 | R6-P1-05/B05/B04 | 修全部新X03写脚本：显式DB/run、当前活跃新副本、真实路径/别名/硬链接/受控服务身份、随机本轮主体，禁止member1/order100/999/888与清旧证据。保护未修不能执行这些脚本。 |
| R15-P1-02 | B04/B05/A01/P13-COMP-03/05/07 | 签名回调/通知发送/归因outbox放在产品实现，由真实购单/事件同事务触发；在127真实HTTP fixture接收、超时/拒绝/重试/ack/重启恢复/去重/故障。禁止测试脚本私写订单、数组push、SQL手改状态替代产品worker。 |
| R15-P1-03 | V01/V02/V03/R6-P1-04/R6-P2-02 | 67页每行真实实体、正常/空/加载/失败/提交/失效操作、API与DB/UI断言；不是12截图+67映射。核已有本地原图/DOM目录，正确同状态比较；缺原图逐行记录，不能挪用X01解释所有前台。 |
| R15-P1-04 | R6-P1-07/A01/A02 | 93页允许动作/字段过滤分页/角色/业务状态逐项，专用页真实加载/动作/DB。通用CRUD保留；统计、投诉审批、版本审计、权限树、导入导出与维护各完成原条件。 |
| R15-P1-05 | E01/L01/L02/R6-P2-01 | 先固定真实加载locale路径；导出三语951/948/948候选逐键例外与译审，九语UI/业务字段/API错误/Admin/RTL真实链。禁止改未加载副本后按文件存在通过。 |
| R15-P1-06 | Q03/J02/Q02/J01 | 清除词条/文件检查冒充量测和部署。真实同条件前后LCP/交互INP/CLS/请求/字节含图/API P95原始样本；不足非零。实际部署包三服务同源媒体与资源、身份/冲突/启停、备份恢复/迁移回滚，查恢复资产。 |
| R15-P1-07 | S00/J03 | 重算49及原33TODO、子条件与12比较项，逐条填写无省略矩阵。J04独立，不称第四外部；X01原后台会话、X02原资源刷新、X03真实供应商。保留自验提交快照和全部失败，不修改旧independent_status/锁。 |

保留商城/提现/退款/佣金已通过子例及handleRefundCallback修复。先核已有实现补差，不要求重做已工作的部分。其余44父项全acceptance由TASK_WORKCARDS/EXECUTION_GUIDE/reference约束；44不是仅上表12条问题。
''')
write('VERIFIED_PROGRESS.md','''# R15 独立已验范围

独立新一致性副本、codex_r15完整3550/5623/5624组、自有PID/实际库身份；156/156核心及新增R14_BATCH1 HTTP子例通过，55/55单元、双构建exit0。包含商城币种/幂等/故障回滚、普通开盒/仓库/重抽、提现、商品取消发货收货售后/退款回调、佣金部分。全部只本地合成主体；不把156或构建扩大为45父项通过。

本次独立服务/HTTP反例见AUDIT_R15与证据JSON：锁箱不约束购单、塔超层/第二塔主键/未发奖、池负数被改正、原GET愿望卡404、PtDetails路径501。用户R14冻结源hash前后不变，独立证据不会交给Catpaw继续写。

支付/通知/归因100自测脚本只作未签提交材料：有固定旧run/固定ID/清理、数组sink/手动ack问题，未裸跑不合规入口。不宣称本轮重验100通过。真实外联都未执行。
''')
write('README.md','''# R15 完整返修 loop 套件

Codex独立本地复审结论FAIL；R14“45全部完成”不成立。保留原49/67/93/10、原33TODO、12比较项及所有原条件，旧独立状态/锁不改。

当前口径：1项环境父项可确认，9项直接反例/矛盾，35项部分或证据不足；44个本地父项未能完整签收，不是44个新缺陷。另X01/X02/X03三类、J04独立专属。

顺序：AUDIT_R15.md → VERIFIED_PROGRESS.md → CONSTRAINTS.md → ISSUE_REPAIR_PLAN.md → EXECUTION_GUIDE.md → TASKS/CONDITIONS/TASK_WORKCARDS → H5_67/ADMIN_93/GAMEPLAY_10 → PUBLIC_COMPARISON_WORKCARDS及reference全部历史细节。新审查事实优先；历史完整需求不删，历史远程步骤不执行。

执行LOOP.txt。先prepare_run.py从冻结R14源创建新一致性副本，完整组首候选3650/5723/5724，有冲突换完整组、不停未知PID；CURRENT_RUN中的Codex审查库不准继续写。已有回归只是保留修复检查，之后持续全部原本地条件，不能只跑批次1。

R15新增反例必须真实关闭；没有语义/视觉/量测/状态覆盖就不签父项。validate_package.py只检查结构，不证明产品。完成门槛另查AUDIT_CLOSURES.json中的开放反例；不得改规则/删证据凑通过。

提交快照：submitted-R14-*；完整原工作卡和reference保留；证据索引见EVIDENCE_INDEX.json。ZIP不含DB/凭据/原素材，须在E:/逆向/1项目中使用。
''')
write('CHECKPOINT.md','''# R15 起始续跑

Codex审查已完成，结论FAIL。审查副本和R14交付源全部只读，下一步必须新prepare。
先关闭R15-P0-04（新增脚本隔离保护），再R15-P0-01锁箱→实际购抽、P0-02塔UI/资产/边界/多塔、P0-03池资格数量与结算；其后补真实HTTP通知/归因/支付集成与原接口，继续九语/67/93/性能部署和全部原44父项。不能只修本页列项。
独立已验156核心、55单元、双构建保留；具体文件见EVIDENCE_INDEX。每轮记录活动run/profile/真实DB/PID、父ID/子ID、最后实际命令/退出码/对象断言和下一动作。保留所有旧失败与提交状态，不造全完。
''')
oldloop=(p/'LOOP.txt').read_text('utf8')
write('LOOP.txt','''进入 E:\\逆向\\1，执行 docs/catpaw-r15-package/ 完整返修包。你是Catpaw实现和自验代理，Codex负责后续独立复审。先读README、AUDIT_R15、VERIFIED_PROGRESS、CONSTRAINTS、ISSUE_REPAIR_PLAN，再读EXECUTION_GUIDE、TASKS/CONDITIONS/TASK_WORKCARDS、67/93/10、12比较工作卡与reference完整历史要求。当前独立结论FAIL，不是全部正常。

R14提交45PASS已保存submitted-R14快照；当前1已确认、9直接反例、35部分/证据不足，共44本地父项未完整签收，不是44新缺陷。原33TODO和全部原acceptance/trace、49/67/93/10分母、independent_status/锁不可改。J04不是第四类外部。

新事实：一番赏锁箱后另一会员仍购单扣2580JPY；PtDetails仍调用501路径、原GET愿望卡404；塔超最高层/同会员第二塔主键冲突/奖励未发；池num=-5变1且未结算。三语活跃文件仍951/948/948长英文候选；Q03词条扫描不是性能，J02文件存在不是演练；12页截图不等于67页完整功能。新X03脚本默认旧run/固定ID/清旧行，数组sink/SQL ack不等于HTTP产品集成。以上按ISSUE_REPAIR_PLAN逐条真实关闭，不修改测试规避。

先prepare新一致性副本、完整新端口组，核真实PID/run/DB/profile。所有旧runtime包括Codex审查库只读；不杀未知PID，不碰原3430/主库/原图/快照/hash。仅127.0.0.1合成主体、随机口令正常登录；不旧凭据/cj/Cookie、不原站/第三方私人系统/真实外联、不验证码或规避拦截。不裸跑未审X03写脚本，先修真实隔离保护。

保留156独立通过的商城/提现/商品履约退款/佣金等子例和handleRefundCallback修复，不重做已修工作。按原条件循环：核已有证据→补真实实现→正常/失败/有效双主体竞争/幂等/回滚/重启/必要真实浏览器→响应+DB+资产/库存/状态/UI断言→保存命令退出/源码hash/原始数据→更新条件和CHECKPOINT→下一条件直到全部本地闭环。服务层单独函数不能代替页面真实调用；501/metadata/无资产写入不能冒结算完成。

继续全部十玩法、账号运营/资金/历史单位来源迁移、500奖品53盒、素材及三服务HTTP解码/本地collector、93专用工作流角色、67功能/视觉UX、九语三层/RTL、币种/国家/IANA日切、暗色动画/PWA/站点/MySQL准备、代码/真实性能比较、实际部署恢复，原细节全保留。原后台固定说明：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失；其余本地继续。

每个子条件全部适用要求关闭才PASS，每父项不得由子集或静态计数代签；真实evidence数组、实际command/exit/actual和coverage，开放反例必须关闭并有重跑证据。validate与--completion只是结构/门槛，不是产品通过。必要失败非零，不warning/skip/删断言/缺样本通过，缺原图不造像素率，不把本地未完转外部BLOCKED。

会话需续接，精确CHECKPOINT未完ID/子条件/最后命令/退出/下一动作，不报告全部完成。全部本地闭环才交唯一FINAL、五专项、完整49/67/93/10矩阵、证据索引、外部3类和进程清理，称“本地自验交付，待Codex独立复审”。不要让Codex补开发或代改独立列。
''')
dump('AUDIT_CLOSURES.json',{'issues':[{'id':i,'status':'OPEN','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':''} for i in ['R15-P0-01','R15-P0-02','R15-P0-03','R15-P0-04','R15-P1-01','R15-P1-02','R15-P1-03','R15-P1-04','R15-P1-05','R15-P1-06','R15-P1-07']]})
dump('EVIDENCE_INDEX.json',{'audit_dir':str(out.relative_to(r)).replace('\\','/'),'core':str((core/'shop-summary.json').relative_to(r)).replace('\\','/'),'files':[str(x.relative_to(r)).replace('\\','/') for x in out.glob('*.json')],'submitted_validator_exit':0,'scope':'Local independent subset/counterexamples; not exhaustive UI/visual/semantic audit'})
dump('IMMUTABLE_INPUTS.json',{name:hashlib.sha256((p/name).read_bytes()).hexdigest() for name in ['PACKAGE_BASELINE.json','TASK_BASELINE_LOCK.json','SOURCE_REFERENCE.json','SCOPE_CATALOG.json','CONDITION_IDS.json','ORIGINAL_TODO33.json']})
write('TASK_MATRIX.md','# R15 当前台账\n\n| ID | 当前状态 | 原acceptance |\n|---|---|---|\n'+'\n'.join('| '+t['id']+' | '+t['self_status_current']+' | '+t['acceptance'].replace('|','/')+' |' for t in submitted['tasks']))
state=read(p/'CURRENT_RUN.json');state['status']='FRESH_RUN_REQUIRED';state['note']='Frozen Codex audit evidence; create fresh backup for implementation';dump('CURRENT_RUN.json',state)
for ext in ['md','txt']:(r/f'docs/CATPAW_LOOP_PROMPT.{ext}').write_text((p/'LOOP.txt').read_text('utf8'),encoding='utf8')
print(json.dumps({'counts':dict(counts),'remaining_local':44,'verdict':'FAIL'}))
