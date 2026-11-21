from pathlib import Path
import json,shutil,hashlib,zipfile
r=Path(__file__).resolve().parents[1];p=r/'docs/catpaw-r25-complete-loop-package';live=r/'docs/catpaw-r15-package'
def read(f):return json.loads(f.read_text('utf-8-sig'))
def write(n,o):(p/n).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def text(n,s):(p/n).write_text(s.strip()+'\n',encoding='utf8')
shutil.copyfile(r/'docs/CODEX_AUDIT_R24.md',p/'AUDIT_R24.md')
extra={
'R24-P0-01':('资金与幂等记录原子性',['B05','A01','A02'],[
('FUNDS-01','批补在funds_idempotency插入故障时，余额/流水/幂等及适用审计全部回滚或事务内保留可恢复一致状态；不能先RELEASE资金后另起事务记幂等。'),
('FUNDS-02','解除故障后同号原参恢复总共只加一次，保留不可变原结果；重启后重放仍只一次。'),
('FUNDS-03','两API进程同号同参竞争只产生一笔，所有调用有明确稳定重放结果；同号变参跨进程竞争拒绝，唯一键不应将body_hash作为允许同号多笔的维度。'),
('FUNDS-04','不同ID同钱包并发调整应完整累加，事务内重读/原子更新防丢失；币种/余额/冻结/流水一致，审计或幂等故障回滚。'),
('FUNDS-05','严格正整数成员ID、内部SAVEPOINT标识符、批次成员去重与失败语义、合法request_id和完整规范化业务摘要，覆盖仲裁/批补/投诉补偿等原适用入口。')]),
'R24-P1-01':('历史币种证据与隔离',['L03','E05','B05'],[
('MIG-01','历史订单/支付可信证据CNY、会员当前JPY时保留历史CNY，不能被当前钱包覆盖。'),
('MIG-02','没有历史币种来源时保留legacy_unverified或等价隔离状态；当前会员币种存在也不足以自动回填。'),
('MIG-03','CNY/JPY/三位币种与冲突来源/无效值/不同版本逐来源规则、优先级与置信度，未知隔离并阻止错误结算，不猜汇率或盲改金额。'),
('MIG-04','逐行来源/版本/hash/原字段/分类结论与dry-run计划可追溯；迁移/重复执行/恢复/回滚保留数据和资产，证据证明分类不是仅参考当前member。')]),
'R24-P1-02':('迁移保护和交付schema全链',['S01','J02','E05'],[
('SAFE-01','dry-run对不存在目标非零且不创建任何数据库文件，先只读fileMustExist打开；不能先new Database可写再另开只读连接。'),
('SAFE-02','已有目标dry-run无表/无版本表/有旧数据/有已迁移数据均不改schema/data/hash，不提前执行CREATE或进入写事务。'),
('SAFE-03','显式绝对目标/唯一合法模式、realpath与同inode/硬链接/主库与旧冻结run/实际受控新目标身份保护；危险拒绝用新合成替身，不实际向主库或其别名执行。'),
('SAFE-04','回滚保留原schema/索引/触发器/FK/NOT NULL/唯一约束和记录；原版本元数据不误删，有v2新增记录时明确有损回退处理并先备份。'),
('SAFE-05','从提交来源一致性副本实际执行受控版本迁移链，包含payment_log.currency和funds_idempotency等新表；幂等重复、失败回滚、部署恢复后真实服务DB及重放均可复现，不只手工修主库或临时seed表。')])}
issues=read(p/'ISSUE_CLOSURES.json')['issues'];baseline=read(p/'VALIDATION_BASELINE.json')
for iid,(title,parents,rows) in extra.items():
 issues.append({'id':iid,'category':title,'parents':parents,'status':'OPEN','subconditions':[{'id':cid,'condition':meaning,'status':'UNRECONCILED','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for cid,meaning in rows]})
 baseline['issue_subconditions'][iid]={cid:meaning for cid,meaning in rows}
write('ISSUE_CLOSURES.json',{'note':'原31项返修验收全部保留，新增14项最新反例验收；UNRECONCILED是待核覆盖状态，不是把已实现功能清零。','issues':issues});write('VALIDATION_BASELINE.json',baseline)
catalog=read(live/'SCOPE_CATALOG.json');coverage=[]
case_sets={'H5_67.md':['normal','empty_loading_error','submit_success_or_readonly','expired_or_invalid','browser_navigation','db_or_network_result','visual_ux_accessibility'],'ADMIN_93.md':['normal','filter_sort_pagination','allowed_action','denied_action','failure_rollback','browser_navigation','db_audit_result'],'GAMEPLAY_10.md':['normal_rules_source','eligibility_cost_candidate','state_settlement_exit','duplicate_concurrent','failure_rollback_restart','browser_api_asset_result']}
for filename,spec in catalog.items():
 for row in spec['original_rows']:
  coverage.append({'id':row[0],'catalog':filename,'original_identity':row,'review_status':'UNRECONCILED','actual_view':'','entity_fixture':'','required_original_conditions':[],'original_reference_limit':'','roles':[{'role':role,'status':'UNRECONCILED','reason':'','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for role in ['superadmin','admin','editor','viewer']] if filename=='ADMIN_93.md' else [],'cases':[{'id':row[0]+'/'+case,'case':case,'status':'UNRECONCILED','reason':'','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for case in case_sets[filename]]})
write('ROW_COVERAGE.json',{'note':'67+93+10共170行的全部本地业务覆盖；原后台像素缺会话只记原对照限制，不阻塞本地业务，不可整行NA。','rows':coverage})
baseline['row_identities']={x['id']:{'catalog':x['catalog'],'original_identity':x['original_identity'],'cases':[c['case'] for c in x['cases']]} for x in coverage};write('VALIDATION_BASELINE.json',baseline)
tasks=read(live/'TASKS.json');tasks=tasks if isinstance(tasks,list) else tasks['tasks'];conditions=read(live/'CONDITIONS.json')['conditions']
text('PARENT_WORKCARDS.md','# 原49父项逐条件收口卡\n\n此文件保留全部原条件。不能按完成新增卡跳过。先查现实现与可复用证据，再补实际缺口；自验、独立、外部分开。\n\n'+'\n\n'.join('## '+t['id']+'\n\n原acceptance：'+t['acceptance']+'\n\n原trace：'+str(t.get('trace',''))+'\n\n'+ '\n'.join('- '+c['id']+' ['+c['scope']+'] '+c['condition'] for c in conditions if c['parent']==t['id']) for t in tasks))
text('LATEST_REPAIR_CARDS.md','# 最新资金与迁移强制返修卡\n\n依据AUDIT_R24；不是全部任务清单，必须与原49/123及170行一起完成。\n\n'+'\n\n'.join('## '+iid+' '+title+'\n\n关联：'+', '.join(parents)+'\n\n'+'\n'.join('- '+cid+'：'+meaning for cid,meaning in rows) for iid,(title,parents,rows) in extra.items()))
current_facts={
'R19-01':'后页精确读取/提交回仓库关键反例已独立通过，保留。整组权限、竞争、幂等、失败/恢复及履约原条件逐一核，不再把旧两缺陷写未修。',
'R19-02':'goods3件守恒、旧非法类型拒绝已独立通过。保留；全部十玩法原规则和UI/状态/结算仍逐原条件核。',
'R19-03':'产品fallback和SW提供已有修复与部分浏览器证据；安装、真实版本更新激活、离线恢复及私密缓存逐原条件核。',
'R19-04':'已有静态/截图/API和部分后台角色证据；不能由HTTP200、内容非空或角色登录代全67/93动作与四角色权限。',
'R19-05':'已有递归叶键和部分真实浏览器语言证据；语义、业务/错误/Admin三层与RTL布局还须原条件逐核。',
'R19-06':'已有部分实测但提交冷LCP17932ms被标PASS、INP无条目等未验不能继承；补实际阈值、前后样本。',
'R19-07':'有新目标恢复和部分重放证据；完整部署schema、资产/订单/幂等/outbox及全原台账仍逐条件核。'}
text('WORKCARDS.md','# 完整执行卡：原7组＋最新3组\n\n任何组的子集通过不能签该组全条件，任何10组通过不能省略PARENT_WORKCARDS原条件。\n\n'+'\n\n'.join('## '+i['id']+' '+i['category']+'\n\n最新事实：'+current_facts.get(i['id'],'见AUDIT_R24与LATEST_REPAIR_CARDS，必须实际关闭新反例。')+'\n\n关联：'+', '.join(i['parents'])+'\n\n'+'\n'.join('- '+c['id']+'：'+c['condition'] for c in i['subconditions']) for i in issues))
write('REMAINING_TASKS.json',{'scope':'完整本地任务收口，不仅最新问题','original_parents':49,'original_conditions':123,'original_local_conditions':119,'old_TODO_preserved':33,'row_denominators':{'H5':67,'Admin':93,'Gameplay':10},'public_comparisons':12,'additional_workgroups':len(issues),'additional_subconditions':sum(len(i['subconditions']) for i in issues),'latest_independent_results':{'finance':{'passed':11,'failed':2},'migration':{'passed':4,'failed':3}},'state_note':'UNRECONCILED是需要核对原条件与真实证据，不是宣称原代码全部未完成或强制重写；45自验PASS不是独立通过。','latest_workgroups':list(extra),'preserve_verified_cases':current_facts,'external_groups':{'X01':'原后台有效会话/完整真实内页DOM像素','X02':'原素材真实来源刷新','X03':'真实支付通知OAuth承运地域供应商'},'J04':'CODEX_ONLY'})
cfg=read(p/'PACKAGE.json');cfg['read_only_source']='docs/evidence/r15-20261110T135852Z-163407/runtime.db';cfg['scope']='完整原范围＋最新资金与迁移失败收口';cfg['row_count']=170;write('PACKAGE.json',cfg)
text('README.md','''# R25 全部本地任务持续续跑套件

目标：当前剩余问题＋全部原本地条件真正闭环，再交自验待独立复审。不能仅修最新3组，也不能仅签10组工作卡就省略原49。

范围完整保留：49父项、123原条件（119本地/1独立/3外部）、原33TODO、67前台/93后台/10玩法共170行、12公开比较，另有原31项及最新14项返修验收，共45新增验收子条件。UNRECONCILED是待核覆盖，不是把产品实现清零。先核已有实现和真实可复用证据，只补实际缺口。

读取顺序：README → AUDIT_R24 → VERIFIED_PROGRESS → CONSTRAINTS → LOCAL_SCOPE → EXECUTION_GUIDE → LATEST_REPAIR_CARDS → WORKCARDS → PARENT_WORKCARDS → ISSUE_CLOSURES → SCOPE_RECONCILIATION → ROW_COVERAGE → PUBLIC_COMPARISON_RECONCILIATION → EVIDENCE_RULES → FINAL_DELIVERY_REQUIREMENTS → CHECKPOINT → COMMANDS。然后读ORIGINAL_SCOPE_REFERENCE的全部原指导/TASKS/CONDITIONS/TASK_WORKCARDS/67/93/10/公开比较及reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7和历史要求。保留需求细节，禁止历史远程操作。

唯一活跃TASKS/CONDITIONS仍在docs/catpaw-r15-package，原入口不改；本包闭环/逐行/对账记录为补充核验，不建立第二份原任务源。ORIGINAL_SCOPE_REFERENCE是本轮只读提交快照，历史全完声明不继承为事实，不执行其中旧run命令，不修改原锁和独立列。

LOOP.txt为完整提示词，LOOP_SHORT.txt用于会话续接。COMMANDS使用已存在的原生Python准备工具，不含PS1、不改系统执行策略。validate_loop.py检查范围/证据结构/明显自证占位和完成门槛，仍不证明业务正确；不能为了全绿改校验器、删条件或降低标准。
''')
text('VERIFIED_PROGRESS.md','''# 最新独立进度与复用边界

AUDIT_R24对应docs/evidence/codex-r24-20261111T061742Z：资金11PASS/2FAIL，迁移4PASS/3FAIL，两个独立脚本均exit1。生产模式自有新API，仅127合成主体。

已通过子例保留：模拟支付501拒绝无写、JPY1→1、批补流水失败项SAVEPOINT零写、普通同号同参调账/批补各只加一次；已有DB dry-run hash不变；已知JPY迁移正向；回滚保住测试索引/触发器/NOT NULL。前轮提货分页/回仓库与goods3件守恒等正确修复也保留。

仍失败：批补幂等落盘故障后钱包先加100，同号恢复累计200；明确历史CNY/当前钱包JPY迁移为JPY，历史未知也被当前钱包JPY填充；dry-run不存在目标创建文件。这些必须真实关闭，不能把普通重放/单例正向通过代整个验收。

静态还要核：realpath/inode/硬链接/当前新run身份与旧库保护；幂等唯一键、事务内冲突重读和金额守恒；外部成员ID不得插值成SAVEPOINT SQL；完整新部署迁移链包含currency和funds_idempotency，不能只手工给审查fixture加表后宣称部署完成。

其他原功能和证据先核再复用，不要求重造现有正确功能。历史49/119/58/79/156数字只能说明其具体选定范围；不继承为独立通过。无法测/未完整均保留准确未完，不归外部以绕过本地工作。
''')
text('EVIDENCE_RULES.md','''# 有效证据与禁止自证

每条原条件/新子条件/行场景的SATISFIED必须是全部适用要求已完成，而非其中一次API成功。记录真实命令/cwd/非秘密环境/退出码/run/实际PID/DB/profile/对象ID/源码与构建hash、预期值与实测值、原始HTTP/DB/浏览器/性能/迁移材料。evidence_current为存在且非空的路径数组，优先指本轮新run，旧证据复用必须另附本轮源码一致与条件适用性复核，不能复制旧PASS结论。

禁止name=completion、R20 local verification，expected=PASS actual=PASS，expected=closed actual=closed；禁止command_current=see FINAL_DELIVERY_REPORT.md、“见报告”、Verified as part of等替代实际命令；不能把汇总自证当原始业务断言。正确例子：同号重试后wallet_delta_minor预期100/实际100；failed_items预期1/实际1且failed_member_delta预期0/实际0；精确页面路由/实体奖品ID、DB状态0→2、401/403拒绝后的状态未变。

业务正常必须HTTP与业务码/实体数据成功；负例单独预期。登录页/任意HTML200/非空快照/数组或文件存在/非空locale键/静态token/脚本数不能代功能。预期错误后要查DB/资产/状态/审计零副作用，不只看500。恢复要核新目标实际DB身份，性能必须真实观察条目，样本不足不是0、N/A或PASS。

ROW_COVERAGE每行正常业务与browser_navigation不得NA；其他不适用场景可NOT_APPLICABLE_WITH_EVIDENCE，但必须有具体来源/当前实际只读行为与证据，不能整行不适用。后台四角色各有真实资源/动作与数据范围允许拒绝结果；原内页像素缺会话写reference_limit，不阻塞本地动作。无原图不得造一致率。

校验器能拒绝显然的空字段/自证文字/缺行/降分母，却无法判断所有业务语义或真实性；实现代理有责任保存可复查原始证据，Codex最后独立判断。校验器通过只能写结构门槛通过。
''')
text('EXECUTION_GUIDE.md','''# 全原范围批次0—7持续循环

统一循环：下一未关闭原条件/新子例→读完整原acceptance与来源→核现实现和有效可复用证据→最小修实际缺口→正常/失败/有效双主体双进程竞争/同参一次变参拒绝新号/故障恢复回滚/真实重启/必要浏览器→断言响应+DB+资产库存状态UI→保存命令退出/run PID DB端口/版本hash/对象/原始结果→更新唯一自验源、本包覆盖记录和CHECKPOINT→取下一项。一次会话/一批/10组工作卡完成都不等于整体完成。

批次0【完整盘点与隔离】：读完所有要求，逐49父项/123条件记录已有实现、匹配证据、缺实现/缺测法/缺证据/仅外部，保留原33TODO追踪。不要批量继承45PASS或改成全部未实现。先审写/迁移/恢复/停止工具，运行COMMANDS只读预检；新readonly backup一致性副本、全新合成会员四角色、完整端口组和实际服务身份；先迁移到声明新schema再测，不能用已改主库当交付可复现证明。

批次1【资金、迁移、商城账号数据】：优先LATEST_REPAIR_CARDS所有R24子条件，覆盖资金/幂等同事务和故障恢复、历史证据分类、真正只读dry-run/新目标保护/完整回滚。继续全部原商品券运费/售后取消退款履约、账号/佣金冻结可提账本/数据版本；199CNY×2=39800分、汇率20扣7960JPY，129CNY扣2580JPY，三位币种精度正确；旧单位按来源版本dry-run备份回滚不盲除100。支付501正确止损不代支付本地完整适配，真实供应商仍外部。

批次2【十玩法、仓库、运营】：GAMEPLAY_10原10行各独立规则来源、资格费用次数保底、锁箱队列、候选版本、状态参与/开奖/结算退出、奖品库存资金流水审计；pool不能拿ranking代，福利房与福利池分开，未知规则不猜。仓库超过100分页/提货、保险柜/转赠/兑换/重抽/发货收货状态互斥；签到积分VIP兑换红包邀请佣金等正常、无资格、次数日切、重复竞争和回滚。保留已修分页/回仓库/3件数量等，核全部其他适用条件。

批次3【来源素材collector和93后台】：53盒500奖品等原字段来源/类型冲突/原图关联与原hash边界、字体音效按钮活动/占位与真素材分清，API/H5/Admin HTTP+MIME+实际解码+语义。collector仅127fixture执行discover/plan/dry/apply/verify、缓存双跑/损坏恢复/重定向边界/限速错误/下载数。93原菜单全部允许动作/字段/过滤排序分页/四角色/真实工作流；统计对明细、概率版本/审计、地区风控、权限树、投诉合作审批、富文本标签、导入导出批量维护均核DB结果。通用CRUD保留，不凑75Vue也不省75功能。

批次4【67前台、视觉UX】：逐原67路由别名/视图/真实实体/正常空加载错误提交失效/网络DB/UI截图；重复提交、刷新返回、焦点键盘label、触控目标、安全区和长文案。360/390/430与后台1280/1440，同实体/状态/viewport/DPR/字体/locale对本地原图/DOM颜色/布局/间距/金额，缺原证据逐行限制，不造像素率。新ROW_COVERAGE共170行每行逐场景核完。

批次5【九语、币种时区、扩展】：递归叶键/变量/复数/语义同文例外；原五语+四扩展H5/Admin UI、业务字段、API错误三层及真实locale请求/切换持久化。阿语导航图标表格弹窗金额双向混排；不能用不限locale的日文汉字白名单掩盖中文。原5币种/汇率成交快照、国家/IANA跨日DST和活动签到排名日切。暗色、五动画、reduced-motion、PWA实际接管/安装/更新/离线恢复和私密缓存、站点语言覆盖/隔离、MySQL版本化准备与可用本地实例演练；没实例不能假称实际迁移成功。

批次6【代码、真实性能、部署恢复】：原静态质量/依赖/构建、SQL计划索引分页白名单和安全边界真实执行。相同设备/fixture/网络/视口/缓存冷热前后采真实LCP/真实交互INP/CLS、原始样本和错误率/API P95/全部请求和字节含图/服务PID资源；17932ms不能过2.5s，null/无样本不等于0或PASS。不用resourceEnd或HTTP耗时代替WebVitals。新一致性备份恢复到另一个全新目标，真实启动三服务、核目标DB身份和同源API/媒体/JS/CSS，订单钱包冻结库存奖品流水幂等outbox前后与重启重放/变参/新号/失败、迁移回滚全部原条件。只停核实自有启动实例。

批次7【全范围收口】：原49/123/33TODO/67/93/10/12和新增45子条件逐条核清，不以分解表删原acceptance。四份覆盖记录（scope/issues/rows/public）齐全，唯一活跃原自验源和CHECKPOINT动态一致。失败、部分、未测不得签父项，夹真实外部原条件保留PARTIAL并列本地已完/仅外部未测。运行原校验和本包普通/完成门槛只验证结构，真实全部本地闭环才交唯一FINAL/五专项/矩阵/原始证据索引/差异外部三组/清理。

上下文不足要精确保存未完父ID/子ID/场景、最后真实命令退出、源码/构建、run/DB/PID/端口/对象/证据、失败原因及下一可执行动作。下一会话继续，不造全完，不让Codex补开发。外部缺条件只停对应原子项，继续全部可执行本地项。
''')
text('CHECKPOINT.md','''# 下一步：先修最新反例，再持续全部原本地范围

状态未完成。最新独立资金11/2、迁移4/3；准确进展见VERIFIED_PROGRESS，不继承原45自验PASS为独立通过，也不重写已好功能。

下一动作：读完本包与原要求、审迁移写工具、按COMMANDS只读预检后准备新一致性副本与完整空闲端口组。先完成新部署schema链（currency及funds幂等等全部迁移），核实际服务身份后测R24-P0-01/FUNDS-01：批补最后写幂等故障却资金已提交。修真实事务边界，再做同号恢复总额一次、跨进程竞争/变参/不同ID累加和重启；随后历史币种证据及缺失目标dry-run与保护。

原审查run codex-r24-20261111T061742Z已封存，只读，不能续跑写入或复用进程。最新独立资金脚本codex-r24-payment.cjs exit1；迁移codex-r24-migration.py exit1。其代码只读参考，不能裸跑去改旧审查库。新测试必须读取当前正式prepare生成的新run。

此后按批次0—7取下一未完成原条件，原父项/全部170行/12比较持续到全部适用本地完成。每会话退出前填写准确父/子/场景、最后命令cwd/退出、代码hash、run/DB/PID/profile端口、对象/证据、已过/未过断言和下一动作。未完成不得写最终交付。
''')
text('COMMANDS.md','''# 已验证的本地准备与校验入口

在PowerShell中进入E:\\逆向\\1；只调用已有原生Python工具，不运行.ps1、不修改系统执行策略。先阅读准备与写工具源码、核来源provenance。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/prepare_run.py --source E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407/runtime.db --preflight-only
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/prepare_run.py --source E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407/runtime.db
```

只读预检已实测exit0且无DB/config写入，实际准备时重新找完整空闲组，不沿用预检端口假设。来源是交付旧版本库而非已改主库，需要在新副本经过受控正式迁移链再测。不能把手工运行单个SQL文件seed新表当完整部署迁移通过；先修迁移保护和正确目标，禁止写任何旧库或主库。准备工具不启动/停止服务。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r25-complete-loop-package/validate_loop.py
# 仅所有适用条件真实满足且最终报告/清理齐全后：
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py --completion
& D:/dev-tools/Python311/python.exe docs/catpaw-r25-complete-loop-package/validate_loop.py --completion
```

validate_loop不执行业务或写DB，普通模式允许未完且输出精确未核覆盖数量；--completion初始应非零。必要真实业务/浏览器/迁移/部署命令由对应实现及fixture决定，审工具后执行并保存实际命令，不复制历史固定ID/端口/账号或假测试命令。已有run_regression只是选择回归，不是全部任务执行器；保护下按实际新run运行也不能代全原范围。
''')
text('FINAL_DELIVERY_REQUIREMENTS.md','''# 最终交付与停止条件

完成的定义：全部适用本地原acceptance、123原条件中的119本地条件、45新增验收子条件、170原行的所有适用场景与后台四角色、12比较逐项有实现/有证据范围决议，并通过必要业务回归/真实浏览器/迁移恢复。具体来源缺失或真实外部原条件如实限界，不造规则/像素率/供应商结果。不是“45/119标签全绿”或“10组卡关完”。

必须提交到本包：唯一当前FINAL_DELIVERY_REPORT.md；UI_COMPARISON_REPORT.md、UX_FLOW_REPORT.md、CODE_OPTIMIZATION_REPORT.md、I18N_COVERAGE_REPORT.md、ASSET_COLLECTION_REPORT.md；MATRIX_49_67_93_10.md和MATRIX_12_COMPARISONS.md；EVIDENCE_INDEX.json、KNOWN_DIFFERENCES.md、EXTERNAL_CONDITIONS.md、PROCESS_CLEANUP.json、CHECKPOINT.md；ISSUE_CLOSURES/SCOPE_RECONCILIATION/ROW_COVERAGE/PUBLIC_COMPARISON_RECONCILIATION。

EVIDENCE_INDEX逐项标源/构建版本、真实命令/cwd/非秘密环境/退出码、run/PID/DB/profile/端口、业务实体、预期实值与HTTP/DB/资产/库存/幂等/审计/浏览器截图/性能样本/迁移前后schema等原始证据。旧证据复用需当次复核源代码和条件适用性。没有实际执行就保留未测，不允许“见最终报告”充当命令，不能预期PASS实际PASS。

清理只停自建且核启动实例/真实身份的服务、浏览器、fixture。PROCESS_CLEANUP要本次run_id、all_owned_processes_stopped=true、unknown_processes_stopped=false及逐PID/停止结果/端口释放实际记录，services不能同时写running。不可为了让文件好看停用户未知进程。最后把完成交付run封存，旧证据只读。

自验/独立/外部三口径动态正确。原independent_status和锁不改；J04保留独立专属。X01原后台会话、X02原素材刷新、X03真实供应商，不是本地问题的挡箭牌。父项含外部原条件保留PARTIAL，明确本地已完而原总条件尚未全验，不把标签改独立PASS。

原validator与本包普通/完成gate只是结构和引用门槛，不能证明业务。全部真实本地闭环才称“本地自验交付，待Codex独立复审”；上下文不足则精确CHECKPOINT续接，不写全完成，不要求Codex补开发，不生产发布/真实外联。
''')
text('LOOP.txt','''进入E:\\逆向\\1，完整执行docs/catpaw-r25-complete-loop-package/。你是Catpaw实现和自验代理，Codex负责后续独立复审。目标是“这次剩余问题＋全部原本地任务真正完成”，不是只修最新问题、某批或10组卡就报全完。

先读README、AUDIT_R24、VERIFIED_PROGRESS、CONSTRAINTS、LOCAL_SCOPE、EXECUTION_GUIDE、LATEST_REPAIR_CARDS、WORKCARDS、PARENT_WORKCARDS、ISSUE_CLOSURES、SCOPE_RECONCILIATION、ROW_COVERAGE、PUBLIC_COMPARISON_RECONCILIATION、EVIDENCE_RULES、FINAL_DELIVERY_REQUIREMENTS、CHECKPOINT和COMMANDS，再读ORIGINAL_SCOPE_REFERENCE全部原指导/TASKS/CONDITIONS/原33TODO/67/93/10/12比较及reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7与历史细节；历史远程步骤禁止执行，最新事实以R24独立证据为准。

范围固定：原49父项/123条件（119本地、J04独立、3外部）、原33TODO、67前台/93后台/10玩法共170行、12公开比较，原31项返修验收与最新14项合并共45新增子条件。唯一活跃原台账仍docs/catpaw-r15-package/TASKS.json/CONDITIONS.json；本包覆盖记录是补充核验，不是第二份原任务源。原ID/acceptance/trace/independent_status/TASK_BASELINE_LOCK/PACKAGE_BASELINE和分母不变，允许追加适用子例不删原条件。UNRECONCILED只是待核覆盖，不是把已好功能清零。已有实现/有效证据先查再复用，补真实缺口，不从头重造或批量继承45/119PASS。

已独立通过的修复保留：生产模拟支付501拒绝无写、JPY1→1、批补流水失败项SAVEPOINT零写、普通同号同参各只加一次、已有DB dry-run hash不变、已知JPY迁移正向、回滚恢复测试索引触发器NOT NULL；前轮提货后页/正确回仓库、goods3件守恒和锁箱/变参/塔顶/空池边界也保留。501是风险止损，不是支付本地完整能力或X03真实联调完成。

最高优先R24-P0-01：批补每项RELEASE先提交钱，最后另起事务写幂等；幂等插入故障时500但钱包+100，恢复同号后累计200。资金/流水/批次幂等结果/适用审计必须真实同事务或完整可恢复协议，不能在末尾只包一条INSERT就称同事务。故障恢复同号只一笔；双API进程同参竞争、同号变参409、不同ID同钱包累加、故障/重启重放均核DB；唯一键不要以body_hash维度允许同号不同参数两笔。批次去重、目标权限、币种/精度/边界与内部SAVEPOINT标识符/严格正整数ID，仲裁批补投诉补偿各适用原条件全验。

随后R24-P1-01/02：历史明确CNY/当前钱包JPY仍应CNY，历史未知即使member有币种也隔离，不能用当前member替历史来源。dry-run不存在目标不得创建文件，必须真正只读fileMustExist打开且缺失非零；已有目标全情形hash/schema/data无写。迁移显式绝对目标/唯一模式、realpath与inode/硬链接/主库及旧冻结run拒绝/受控新目标身份；用新合成替身测拒绝，不实际对主库别名执行。回滚保留原schema/索引触发器/FK/NOT NULL/唯一约束和版本元数据，有新v2数据时明确有损回退备份策略。正式部署迁移链含payment.currency、funds幂等等全部新schema，从提交来源新副本完整升级/重复/失败回滚/恢复目标真实服务身份及重放，不只手工修主库或seed表。

先审所有写/迁移/恢复/清理/停止脚本，再按COMMANDS做只读预检和新readonly-backup一致性副本、新随机合成会员四后台角色正常登录、完整新API/H5/Admin端口profile；冲突换整组，核实际PID/run/DB/profile/端口与自建启动实例。所有旧runtime包括Codex库、主库、原图/快照/hash/旧证据只读；现有与未知进程不接管/重启/停止。只127.0.0.1，不读旧凭据/.env秘密/旧Cookie、不原站登录探查采集/私人第三方/真实资金供应商联调，不规避验证/拦截/系统策略，不生产发布。恢复到另一全新目标，结束只清理核实自有服务/浏览器/fixture。

严格按EXECUTION_GUIDE批次0至7循环全部原条件：下一未关原条件或场景→读原acceptance和来源→核已有实现/真实可复用证据→最小补缺→正常/失败/有效双主体跨进程竞争/同参一次变参拒绝新号/故障恢复回滚/重启/必要真实浏览器→断言响应DB钱包冻结库存订单奖品流水幂等审计状态UI→保存实际命令cwd/非秘密环境/run PID DB/profile端口/代码构建hash/退出码/实体对象/原始HTTP DB浏览器性能迁移→更新唯一自验源、本包四份覆盖与CHECKPOINT→下一项。不能只完成最新14或全部45新增子例而漏原119/170行。

继续全部原资金商城券运费售后履约、账号运营佣金冻结积分签到VIP、十玩法独立规则来源/资格费用次数保底锁箱队列/候选版本/结算退出与仓库分页保险柜转赠兑换重抽发货收货互斥；原53盒500奖品字段来源与不可变hash、素材字体音效活动和API/H5/Admin HTTP MIME解码语义、127collector完整流程；原93后台实际字段动作分页四角色权限专用工作流统计审批导出维护；67实体状态功能/视觉/UX/无障碍与多尺寸。普通CRUD/一张HTML200/非空快照/角色登录不能代全动作。

九语递归叶键变量复数语义例外，原五语加四扩展H5/Admin/UI业务字段API错误三层真实切换与请求locale，阿语导航图标表格弹窗金额混排，不能用不限locale的日文白名单放过中文。原5币种/成交汇率快照/IANA日切跨日DST、国家/暗色五动画/reduced-motion/PWA真实接管安装更新离线隐私缓存/站点隔离/MySQL准备与可用本地实例演练。真实同条件前后LCP/真实交互INP/CLS及原始样本、API P95错误率/全部请求包体含图/服务资源；17932ms不可过2.5s，null/无样本不是0或PASS，HTTP/resourceEnd不代WebVitals。恢复目标实际启动三服务同源资源、资产订单库存流水幂等outbox一致及重启重放/迁移回滚。

每SATISFIED必须全部适用条件实测，真实非空evidence_current、实际command_current/exit_code_current/actual_current和具体断言预期实值；禁止“预期PASS实际PASS”“completion=closed”“see FINAL_DELIVERY_REPORT.md”。部分先子例/PARTIAL，必要失败非零，不warning/skip/删断言/吞错误或改旧失败。ROW_COVERAGE正常/浏览器不能NA，其他不适用必须原来源证据，不能整行豁免。原图缺失逐行写限制不造像素率。

X01原后台有效会话、X02原素材真实刷新、X03真实支付通知OAuth承运地域供应商，仅各对应原外部条件待验；J04独立不是第四外部。本地未完不能转BLOCKED，原父项夹真实外部条件保留PARTIAL并精确列本地已完/外部未验。固定保留“无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失”。

持续到全部适用本地原条件与新增反例/170行/12比较真闭环。上下文不足精确CHECKPOINT父子场景、源码、最后命令退出、run实体证据、失败原因和下一动作，下一轮从此续接，不造全完也不让Codex补开发。最终交唯一FINAL、五专项、原完整矩阵、四覆盖记录、原始证据索引、已知差异/外部3组/迁移性能恢复和真实清理；运行原validator及本包普通/--completion仅结构门槛，不证明业务或独立通过。全部本地真完成后称“本地自验交付，待Codex独立复审”。
''')
text('LOOP_SHORT.txt','''继续E:\\逆向\\1的docs/catpaw-r25-complete-loop-package全部原本地目标。先读准确CHECKPOINT、AUDIT_R24和完整LOOP.txt，按批次0—7从下一未关原父/子/场景续跑，不仅修最新3卡/14例，也不只完成10组/45新增例而漏49/123/33TODO/67/93/10/12。保留已好修复，先核现实现与真实可复用证据；补缺后正常失败/有效竞争/幂等/回滚/重启/真实浏览器，记录实际命令退出和具体对象预期实值，更新唯一R15自验源及四覆盖记录/CHECKPOINT。原ID/acceptance/trace/独立列/锁/分母不变；只新一致性副本/合成主体/127完整新端口组和真实身份，旧库原图证据/主库/未知进程不动，无旧凭据/原站/私人系统/真实外联/生产发布。无样本/501/禁用/HTML或字串存在不算功能完成，不准expected PASS actual PASS或see report替证据。缺外部仅对应X01/X02/X03，J04独立。未真全部完成就精确续接，不造全完，不要求Codex补开发；最后完整自验交付待独立复审。
''')
# Original highest constraints remain applicable; prepend stronger current gate instructions.
old=(p/'CONSTRAINTS.md').read_text('utf8');text('CONSTRAINTS.md','''# R25补充最高约束

本包和R24最新事实优先于历史完成声明；下文原约束全部保留。不得通过修改validator/VALIDATION_BASELINE/FROZEN_REFERENCE_HASHES/删减覆盖行让门槛通过。明显自证PASS/closed、see report不是证据。写工具必须先审，任何旧冻结run/主库/别名硬链接/未知PID都不因“测试需要”而获写权限。源代码中的风险拒绝用新合成替身测试，不能对真实保护目标演示。JSON/日志/截图不持久化随机口令/令牌/签名密钥；只存合成主体ID和验证结果。

'''+old)
# Evidence copies exclude DBs and any credentials.
latest=p/'LATEST_R24_EVIDENCE';latest.mkdir(exist_ok=True);ev=r/'docs/evidence/codex-r24-20261111T061742Z'
for name in ['payment-independent-results.json','migration-independent-results.json','bootstrap.json','cleanup-final.json','runtime-migration.log','migration-dry-run.log','migration-execute.log','migration-rollback.log','migration-dry-run-missing.log']:
 if (ev/name).exists():shutil.copyfile(ev/name,latest/name)
text('EVIDENCE_INDEX.md','# 独立审查证据索引\n\n最新AUDIT_R24对应LATEST_R24_EVIDENCE（资金11/2、迁移4/3）。原始位置docs/evidence/codex-r24-20261111T061742Z，全部旧证据只读。REVIEW_EVIDENCE是R19历史参考，不能冒当前结果。实现者本轮必须另交EVIDENCE_INDEX.json逐条件索引新run原始证据。\n')
print(json.dumps({'pack':str(p),'groups':len(issues),'additional_conditions':sum(len(i['subconditions']) for i in issues),'rows':len(coverage)},ensure_ascii=True))
