from pathlib import Path
import json,hashlib,shutil,datetime,zipfile
root=Path(__file__).resolve().parents[1];base=root/'docs/catpaw-r15-package';review=root/'docs/codex-r19-review';pack=root/'docs/catpaw-r20-loop-package';pack.mkdir(exist_ok=True)
def read(p):return json.loads(p.read_text('utf-8-sig'))
def write(name,o):(pack/name).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def text(name,s):(pack/name).write_text(s.strip()+'\n',encoding='utf8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
tasks=read(base/'TASKS.json');tasks=tasks if isinstance(tasks,list) else tasks['tasks'];conditions=read(base/'CONDITIONS.json')['conditions'];issues=read(review/'REMAINING_TASKS.json')['tasks']
assert len(tasks)==49 and len(conditions)==123 and len(issues)==7
created=datetime.datetime.now(datetime.timezone.utc).isoformat()
shutil.copytree(base,pack/'ORIGINAL_SCOPE_REFERENCE',dirs_exist_ok=True)
shutil.copyfile(root/'docs/CODEX_AUDIT_R19.md',pack/'AUDIT_R19.md')
shutil.copyfile(review/'REMAINING_TASKS.json',pack/'REMAINING_TASKS.json')
frozen={p.relative_to(pack).as_posix():sha(p) for p in (pack/'ORIGINAL_SCOPE_REFERENCE').rglob('*') if p.is_file()}
write('FROZEN_REFERENCE_HASHES.json',frozen)
write('PACKAGE.json',{'created_utc':created,'scope':'Full original local acceptance closure plus latest7 review workstreams. Not a product approval.','live_package':'docs/catpaw-r15-package','reference_only':'ORIGINAL_SCOPE_REFERENCE','original_parents':49,'original_conditions':123,'local_conditions':119,'external_groups':['X01','X02','X03'],'independent_only':['J04'],'read_only_source':'docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/runtime.db','existing_run_ids_at_package_creation':[p.name for p in (root/'docs/evidence').iterdir() if p.is_dir()]})
checks={
'R19-01':[
('PICK-01','真实合成会员拥有至少101条可提奖品，第1/21/101条均按本人prize_id加载，不只查第一页20条；越权/缺失/失效明确拒绝。'),
('PICK-02','首屏及后页从仓库选择→地址→提货→实际已注册仓库页→列表状态更新，刷新/返回保留正确结果，无空白路由。'),
('PICK-03','本人/他人地址和奖品、保险柜/已转赠/已申请/已发货互斥；有效双主体跨进程竞争、同号重放/变参、故障回滚。'),
('PICK-04','原适用运费/币种/取消/发货/收货完整履约，资金/库存/状态/流水一致；不能借本次两处修复跳过原履约条件。')],
'R19-02':[
('GAME-01','goods奖品数量1/3、有限不足/无限-1、非法数量/缺奖品、顶层不重复发、幂等/有效竞争/故障/重启，保留已通过3件守恒。'),
('GAME-02','盘点所有本地存量及管理端允许的reward_type与含义；旧consecutive_up_bonus明确迁移/兼容，或在任何进度/资产写入前拒绝，不静默成功发0。'),
('GAME-03','GAMEPLAY_10原10行各有来源/资格费用次数保底/候选版本/状态/结算奖励库存流水/退出失败证据；福利房与福利池分别验，不互代。'),
('GAME-04','各玩法原客户端路径/参数/方法/响应与实际页面相连，正常/无资格/空候选/重试/有效竞争/回滚和必要真实浏览器。未知来源规则保留未验证并继续能确认项，不编造。')],
'R19-03':[
('PWA-01','修产品导航fallback，在线首访/二次导航/深链/刷新返回真正应用壳；不得把所有导航送offline.html。'),
('PWA-02','Service Worker/注册脚本真实提供且正确MIME，不能404/禁用或仅测试环境屏蔽SW后签PWA通过。'),
('PWA-03','安装/版本更新激活与缓存淘汰/离线壳/断网恢复/失败重试实际浏览器证据。'),
('PWA-04','私人API/钱包/订单/用户图片缓存边界、切账号/退出/清理、在线与离线隔离实际验证，不只扫描配置。')],
'R19-04':[
('UI-01','H5_67全部原行，真实路由/别名/参数/实体/状态/API/正常空加载失败提交失效/网络和DB结果与截图；内容长度和返回码不是验收。'),
('UI-02','ADMIN_93全部原行按字段过滤排序分页/允许动作/专用业务工作流/实际DB与审计验证，不拿通用CRUD代所有动作。'),
('UI-03','四个新角色独立正常登录，分别验证真实资源/动作允许和拒绝、越权和字段范围及无副作用，不能仅查四份权限定义/页面是否有字。'),
('UI-04','实际记录并断言finalUrl/页面实体，不把登录页、错误页、空壳当目标页；修脚本结果对象字段映射与真实网络/DB断言。'),
('UI-05','有本地原证据时同实体状态/viewport/DPR/字体/locale做DOM样式/差图和金额测量；缺原图逐项限制，不造像素率。'),
('UI-06','360/390/430及1280/1440、焦点键盘label触控目标安全区长文案、重复提交/失效/错误恢复、暗色/动画/reduced-motion全部适用原条件。')],
'R19-05':[
('I18N-01','递归统计全部叶键（不是124顶层命名空间），九语键/变量/复数/缺失/冗余逐项。'),
('I18N-02','长英文同文候选逐键品牌/代码例外有理由，待译/误译语义审校闭环，不能候选已分类record(true)。'),
('I18N-03','九语H5与Admin UI、业务字段、服务端错误和金额日期格式三层真实链，切换持久化/请求locale/长文案。'),
('I18N-04','阿语真实导航图标表格弹窗/数字金额双向混排与焦点布局，不能dir属性/rtl键>=0签过。')],
'R19-06':[
('PERF-01','同机器/代码fixture/浏览器viewport/DPR/网络/缓存冷热前后基线，保留原始样本及方法，不杜撰旧基线。'),
('PERF-02','真实PerformanceObserver/web-vitals LCP；真实交互INP；有效CLS观察窗口；最大资源responseEnd不是LCP，null不是PASS。'),
('PERF-03','请求数/全部传输与构建体积含图片、API成功样本P95/错误率/并发/实际服务PID资源，保护失败样本和最小有效样本门槛。'),
('PERF-04','原阈值逐条真实比较；环境无法测量则该原条件未验证，修测法或保留限制，不替代指标、不N/A冒通过。')],
'R19-07':[
('REL-01','只新一致性库/完整空闲profile/实际run PID DB端口；自有停止必须核进程身份和启动实例，不只靠端口、PID文件或可复用命令行hash。'),
('REL-02','一致性备份恢复到全新目标；实际从恢复目标启动API/H5/Admin，核真实DB身份、同源API/媒体/JS/CSS和服务模式。'),
('REL-03','恢复前后订单/钱包/冻结/库存/奖品/流水/幂等/outbox一致；恢复目标同号重放不重复扣发、变参拒绝、不同号正常；存储失败/迁移回滚与重启。'),
('REL-04','原49父项/123条件/33TODO/67/93/10/12公开比较全部逐条件核已有实现与证据；未测/部分不签父项，不把7组当全范围替代。'),
('REL-05','动态统一自验/独立/外部口径、准确CHECKPOINT、唯一FINAL/五专项/证据索引/差异/清理；X01原会话X02素材X03供应商，J04独立。')]
}
write('ISSUE_CLOSURES.json',{'note':'New issue IDs supplement original acceptance; implementation self-test fields only, not independent approval.','issues':[{'id':i['id'],'category':i['category'],'parents':i['parents'],'status':'OPEN','subconditions':[{'id':cid,'condition':cond,'status':'UNRECONCILED','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for cid,cond in checks[i['id']]]} for i in issues]})
write('SCOPE_RECONCILIATION.json',{'note':'All original conditions retained as review cards. UNRECONCILED means inspect/reuse existing valid implementation/evidence, not reset product implementation or create a second TASKS.','parents':[{'id':t['id'],'acceptance':t['acceptance'],'trace':t.get('trace'),'submitted_self_status':t.get('self_status_current'),'review_status':'CODEX_ONLY' if t['id']=='J04' else 'EXTERNAL_PENDING' if t['id'] in ['X01','X02','X03'] else 'UNRECONCILED','conditions':[{'id':c['id'],'parent':c['parent'],'scope':c['scope'],'condition':c['condition'],'submitted_status':c['status'],'review_status':'CODEX_ONLY' if c['scope']=='INDEPENDENT' else 'EXTERNAL_PENDING' if c['scope']=='EXTERNAL' else 'UNRECONCILED','evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for c in conditions if c['parent']==t['id']]} for t in tasks]})
write('PUBLIC_COMPARISON_RECONCILIATION.json',{'items':[{'id':i['id'],'parents':i.get('parents',[]),'condition':i.get('condition',''),'status':'UNRECONCILED','decision_reason':'','external_group':None,'evidence_current':[],'command_current':'','exit_code_current':None,'actual_current':'','assertions':[]} for i in read(base/'PUBLIC_COMPARISON_SUBTASKS.json')['items']]})
write('VALIDATION_BASELINE.json',{'parent_fields':{t['id']:{'acceptance':t['acceptance'],'trace':t.get('trace'),'independent_status':t.get('independent_status')} for t in tasks},'condition_fields':{c['id']:{'parent':c['parent'],'scope':c['scope'],'condition':c['condition']} for c in conditions},'issue_subconditions':{i['id']:{cid:cond for cid,cond in checks[i['id']]} for i in issues},'public_ids':[i['id'] for i in read(base/'PUBLIC_COMPARISON_SUBTASKS.json')['items']],'live_lock_sha256':sha(base/'TASK_BASELINE_LOCK.json'),'live_baseline_sha256':sha(base/'PACKAGE_BASELINE.json')})
text('README.md','''# R20 最后阶段完整loop套件

这是一套“实现补缺口＋全部原条件收口”的执行包，不是独立通过证书。剩余至少7组本地工作，不等于仅7个父项或7个新缺陷；原49父项/123条件/原33TODO/67/93/10/12比较项全部保留。

读取顺序：README → AUDIT_R19 → VERIFIED_PROGRESS → CONSTRAINTS → LOCAL_SCOPE → EXECUTION_GUIDE → WORKCARDS → ISSUE_CLOSURES → SCOPE_RECONCILIATION → PUBLIC_COMPARISON_RECONCILIATION → FINAL_DELIVERY_REQUIREMENTS → CHECKPOINT。然后读ORIGINAL_SCOPE_REFERENCE全部原主指导、TASKS/CONDITIONS/TASK_WORKCARDS、H5_67/ADMIN_93/GAMEPLAY_10、PUBLIC_COMPARISON_WORKCARDS与reference/ORIGINAL_FULL_SCOPE、BASE_EXECUTION_GUIDE_R7及历史细节。历史远程操作禁止执行。

唯一活跃任务源仍是docs/catpaw-r15-package/TASKS.json和CONDITIONS.json，当前入口保持R15。本包三份reconciliation/closure是新增验收覆盖与返修记录，不能替代原台账、删除原acceptance或修改independent_status。ORIGINAL_SCOPE_REFERENCE是只读提交快照，旧全完声明不是最新事实，也不执行该快照里的脚本。

LOOP.txt可直接发Catpaw；LOOP_SHORT.txt用于会话续接。COMMANDS.md提供只读预检、新run准备和校验命令。prepare_next_run.ps1只调用已存在且已只读预检的R15准备工具，创建新副本不启动/停止服务；执行前仍须检查来源和工具。不会在生成本包时改变现有服务或台账。

validate_loop.py仅校验不变项、证据引用和完成门槛，不证明业务正确。普通模式可带未完成项通过；--completion必须拒绝任何未关闭本地原条件/新增子条件/未决公开比较项及缺报告。不得把包结构通过称产品通过。
''')
text('VERIFIED_PROGRESS.md','''# 已验证事实与复用边界

最新独立证据根docs/evidence/codex-r19-20261110T121338Z，独立报告docs/CODEX_AUDIT_R19.md。选定综合HTTP/DB双进程回归156PASS/0FAIL；当前H5/Admin新构建exit0；定向浏览器8PASS/1FAIL。

已关反例保留：锁箱省略玩法无法绕过、同号变箱拒绝、塔顶不越界、空池原子拒绝；goods奖励配置3真实发3、库存5→2；提货本人地址/首屏所选奖品申请可成功、真实DB状态变2。不要重新报这些未修，也不要求从头开发。

本轮未关：第21/101等非第一页奖品提货加载；提货成功回仓库路由；旧reward_type静默成功发0；PWA禁用绕过；67/93动作/角色/视觉UX；九语三层语义；真实WebVitals；恢复目标资产重放和原全范围台账。

156/8/67/93/514/563都不是原49父项完整签收。R18有新代码/截图的进步应保留，但其PASS测法不足不能原样接受。已有证据先核对应源码与对象、执行语义、未改变路径/条件再复用，不盲重做也不盲继承PASS。
''')
text('CONSTRAINTS.md','''# 最高约束

1. 仅127.0.0.1、本地代码与非敏感存量证据、新合成会员/四角色随机口令正常登录。禁止读取旧凭据/cj/Cookie/.env秘密、原站登录探查采集、私人第三方访问、真实支付/资金/供应商联调。已保存公开商品页比较需求可读，不跟随演示/登录/下载/购买入口。不规避验证码、平台验证或工具拦截；只停止对应受限动作并继续本地项。
2. 主库、全部旧runtime（含R15/R18/Codex库）、原图/快照/hash/旧证据只读。新运行只SQLite readonly backup一致性副本；不裸拷在线主文件，不全表盲除100，不删除失败证据。不能为了复用审查库改变写保护。
3. 固定完整API/H5/Admin profile登记，冲突换整组。3430、3650/3660、5733/5734、3950/6023/6024及其他现有/未知进程不接管、不重启、不停止。每次启动核实际PID/run/DB/profile/端口；临时fixture端口实际传给客户端。PID文件/端口/命令行hash单独不能证明所有权，核启动实例和自建记录。
4. 先审所有写/种子/恢复/清理入口：显式新DB/run/API、路径真实身份和别名/硬链接拒绝、当前活跃run保护、实际受控服务证明；未审工具不裸跑。恢复到另一全新目标，实际启动目标DB验证，禁止覆盖活动库。结束只清理本轮已证明自有进程。
5. 原49 ID/acceptance/trace/independent_status、TASK_BASELINE_LOCK/PACKAGE_BASELINE、原33TODO、原123条件和67/93/10/12分母不改。新增子例可追加，不删原条件。自验只写self字段，J04只能独立审查，不是第四外部依赖。
6. 同号同参一次、同号变参拒绝、新号新动作。金额按币种最小单位/成交快照；钱包冻结/库存/订单/奖品/流水/幂等/元数据同事务。正常、有效竞争、失败回滚与重启都核DB和UI。199CNY×2=39800分；汇率20时7960JPY；129CNY=2580JPY。历史订单按来源/版本隔离dry-run、备份、迁移、回滚，不盲除100。
7. 文件存在/非空键/静态token/内容长度/HTTP200/脚本断言数量不代业务正确。正常业务必须成功，负例按具体预期验证；缺样本/不可测/null/禁用SW不是PASS。必要失败非零，不warning/skip/删断言，不用替代指标冒原指标。
8. 501、legacy_unverified、明确拒绝属于止损，不代表专用玩法实现。未知原规则继续查本地来源，保留未验证，不猜原版。福利房和福利池分开；原版不明仅显式模拟，不冒称完整复刻。
9. 不大换框架/DB、不付费、不发布公网/生产、不接真实资金。无法执行的外部条件仅记X01/X02/X03对应子项，其余本地继续。父项夹真实外部条件保留PARTIAL并精确区分本地完成/外部未测。
10. 固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。没有原图写逐项限制，不造像素率；该限制不能覆盖本地93业务或所有前台。
11. X01=原后台有效会话；X02=原图字体音效真实来源刷新；X03=真实支付/通知/OAuth/承运/地域等供应商。J04为独立审查，不得把实现者自验改成独立通过。
12. 最新R19事实优先于历史“全部完成”。先核已有实现补差，必要修复与原全范围收口全部完成才交唯一FINAL，不要把某批/7组/6卡做完叫整体完成，不要求Codex补开发。
''')
text('LOCAL_SCOPE.md','''# 本地与外部范围

本地必须继续：提货/玩法/仓库/资金商城账号运营/来源与素材三服务HTTP解码/127 collector/后台工作流与权限/全部67功能视觉UX/九语三层RTL/币种IANA日切/暗色动画/PWA/站点/MySQL准备/代码/真实同条件性能/本地构建部署备份恢复迁移回滚与重放。原细节全部见ORIGINAL_SCOPE_REFERENCE，不能拿本页摘要删条件。

外部条件限定对应原子项：X01原后台会话；X02授权真实素材刷新；X03真实供应商账户/回调域名/服务与资金等。仅登记缺什么、已做何种本地fixture/适配、尚未测哪一步，不执行真实联调。J04不在外部组。

MySQL无可用本地实例时不能把计划或模拟称实际迁移通过；先完成全部可执行准备/dry-run检查，明确仅原条件实际迁移未测。缺图/来源不编规则/像素率，先把独立可执行本地部分做完。
''')
text('EXECUTION_GUIDE.md','''# 批次0至7，持续到全本地闭环

每项循环：取下一未关原条件/新增子例→读原acceptance和来源→核现实现/可复用证据→最小修复实际缺口→正常/失败/有效双主体跨进程竞争/同参一次变参拒绝新号/故障回滚/实际重启/必要真实浏览器→断言响应+DB+资产库存状态UI→保存命令/cwd/非秘密环境/run/PID/DB/profile/代码构建hash/对象/原始样本/退出码/截图→更新唯一活跃自验台账、三份本包覆盖记录及CHECKPOINT→继续下一项。

批次0：读完本包和全部原要求。保存当前自验提交/锁/hash/端口/服务清单。先审工具，再prepare_next_run只读预检；新一致性副本与完整空闲端口组、合成主体四角色和实际服务DB身份。旧库不写，未知PID不动。逐条重新核所谓45/119PASS，不批量重置产品；UNRECONCILED只是待核证据。

批次1：先R19-01两处提货和R19-02奖励配置/十玩法，按WORKCARDS与ISSUE_CLOSURES逐子条件真实闭环；保留已修156子例、正确3件守恒和四个旧反例。

批次2：R19-03 PWA修产品，不以服务器404 sw/registerSW或测试屏蔽SW代完工。在线/离线/安装/更新/缓存私密边界全验，记录控制器与版本。

批次3：R19-04完整67/93业务/角色/视觉UX。建立每行实体参数/真实动作/状态矩阵/网络DB截图和断言。不能只导航截图/快照长度；四角色真资源动作权限。逐一核原图证据与限制；正确finalUrl、登录重定向、目标实体断言。

批次4：R19-05九语递归叶键/语义/变量/复数、三层H5/Admin/业务/API错误与阿语RTL真实核心链；原五语也纳入。币种国家/汇率快照/时区IANA跨日DST/签到排名日切、暗色动画站点扩展按原条件。

批次5：R19-06真实性能。同设备fixture/视口/网络/冷热缓存前后基线，真实LCP/交互INP/CLS原始条目及采集窗口，API成功样本/错误率/请求体积含图片/服务资源。不能使用resource.responseEnd代LCP，不能null通过。无法测量先修采集或保留未验证，不能签完成。

批次6：R19-07恢复到新目标实际启动三服务并核DB身份，验证同源API媒体JS/CSS、资产级一致与恢复后重放/变参/新交易/失败/迁移回滚；只停有自建启动实例证明的PID。生产模式与预览模式分开，局部本地演练不能叫已公网发布。

批次7：全原49/123/33TODO/67/93/10/12逐原acceptance收口，包含原资金/商城售后券运费履约/账号运营/十玩法仓库/500奖品53盒字段来源/素材collector/后台专用统计审批导出维护/代码等。本包7组没有覆盖的原要求仍必须做。每条核全适用条件，不可把分解清单当删减。原父项不完整先写子例/PARTIAL，夹外部项精确拆本地与外部。

每批更新CHECKPOINT和动态进度，不把最后一张卡绿当整体全绿。所有适用本地原条件、新子条件、公开比较决议及交付清单满足，运行原校验+本包--completion后交本地自验，等独立复审。若上下文不足，精确续接并继续全部目标，不造完成。
''')
text('WORKCARDS.md','# 七组剩余工作与严格测法\n\n'+ '\n\n'.join('## '+i['id']+' '+i['category']+'\n\n关联父项：'+', '.join(i['parents'])+'。\n\n当前事实：'+i['actual']+'\n\n下一动作：'+i['next']+'\n\n'+ '\n'.join('- '+cid+'：'+cond for cid,cond in checks[i['id']]) for i in issues))
text('CHECKPOINT.md','''# 准确续跑点

尚未整体完成。原49/123台账自报45/119PASS不等于独立通过。本包7组和全部原条件均待核，UNRECONCILED不代表代码全未实现。已通过子集见VERIFIED_PROGRESS。

第一动作：读完本包及原要求，审准备/写工具，运行prepare_next_run.ps1 -PreflightOnly，再准备新一致性副本。不要启动旧R18或Codex服务/写旧库。固定服务清单与完整profile，核真实服务DB身份。

业务首项：R19-01/PICK-01，原V01/V02/S02。读取PickOrder.vue的page1/limit20+find逻辑和Warehouse分页；先重现本人第1/21/101条提货，再改为精确本人实体读取，修提交后的未注册回仓库路由。正常/越权/空/失效/重复并发/回滚与浏览器/DB一起验。最后独立命令codex-r19-check.cjs exit1，8PASS/1FAIL（后页奖品加载）；同run综合回归156PASS/0FAIL。旧审查脚本只读参考，不重新向审查库运行。

续接记录每轮必须填：当前父ID/子条件ID；当前源码/构建hash；最后命令/cwd/非秘密环境/真实退出码；新run/DB/profile/PID/端口；对象与原始证据；已过/未过断言；失败原因；准确下一动作。会话结束前保留全部失败，不写“全部完成”除非整体门槛满足。
''')
text('FINAL_DELIVERY_REQUIREMENTS.md','''# 唯一最终交付与停止条件

只在全部适用本地原条件和新增子条件关闭、12公开比较逐项实现/有依据范围决议、原始必要回归通过后，称“本地自验交付，待Codex独立复审”。不称独立通过或已上线。

必须交：本包FINAL_DELIVERY_REPORT.md（唯一当前FINAL）；UI_COMPARISON_REPORT.md、UX_FLOW_REPORT.md、CODE_OPTIMIZATION_REPORT.md、I18N_COVERAGE_REPORT.md、ASSET_COLLECTION_REPORT.md；完整49父项/123原条件/67/93/10及12比较矩阵；EVIDENCE_INDEX.json；KNOWN_DIFFERENCES.md；EXTERNAL_CONDITIONS.md；PROCESS_CLEANUP.json；准确CHECKPOINT；ISSUE_CLOSURES、SCOPE_RECONCILIATION、PUBLIC_COMPARISON_RECONCILIATION。

证据索引逐项关联实际命令/cwd/非秘密环境/代码和构建hash/run/DB/profile/真实PID端口/退出码/实体对象/断言预期实值/截图或原始网络DB与性能样本。旧有效证据复用必须新证据记录源码匹配和当前条件适用性；不能复制旧PASS文字，不能引用失败/不相关文件冒签。

新运行的备份恢复/迁移dry-run与回滚、资产守恒/幂等重启、真实浏览器、性能原始样本/基线条件、PWA控制器/更新/缓存边界、九语语义与RTL专项、来源素材collector证据齐全。未知来源/原图限制与外部3组精确列，不造规则/像素率。

结束只清理本轮自建API/H5/Admin/fixture/浏览器，记录启动实例和核对身份、停止结果/端口释放，未知用户进程未动。原锁和独立列不改。已知本地未完成不能转外部BLOCKED；原父项含外部原条件保留PARTIAL，明确本地已完成及外部未测。

先原validate_package.py及--completion，再validate_loop.py及--completion。二者是结构/门槛，非产品或独立通过。普通模式通过不等于完成模式通过。
''')
text('COMMANDS.md','''# 本地执行命令（PowerShell）

工作目录E:\\逆向\\1。先读工具再执行，不能裸跑旧种子/恢复/停止脚本。

```powershell
& .\\docs\\catpaw-r20-loop-package\\prepare_next_run.ps1 -PreflightOnly
& .\\docs\\catpaw-r20-loop-package\\prepare_next_run.ps1
```

准备工具将新run写到唯一活跃R15 CURRENT_RUN，端口以工具当次完整分配为准，不沿用预检的空闲组假定。必须读实际bootstrap/state并核实际服务身份后才能测。准备不启动或停止服务。

原有run_regression.ps1只运行选择回归，不代表全任务执行器。执行前审其当前env/入口/profile和新run限制，使用本次实际DB和完整端口；必要构建到新运行目录。其通过不代67/93/10或全部原acceptance。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r20-loop-package/validate_loop.py
# 以下仅在原条件与新增返修都真实完成并交齐文件后：
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py --completion
& D:/dev-tools/Python311/python.exe docs/catpaw-r20-loop-package/validate_loop.py --completion
```

以上任何必要失败按真实非零保存，不能外层吞错误。validate_loop普通模式只给未闭环计数。--completion现在应该失败，因为没有执行完新一轮，不能改门槛让初始包变绿。
''')
text('prepare_next_run.ps1',r'''
param([switch]$PreflightOnly)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location -LiteralPath $projectRoot
$entry=Get-Content -LiteralPath (Join-Path $projectRoot 'docs/CURRENT_EXECUTION_PACKAGE.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if($entry.package_dir -ne 'docs/catpaw-r15-package' -or !$entry.enforce_fresh_test_run){throw 'Unexpected live entry. Inspect current ownership; do not overwrite pointer blindly.'}
$source=Join-Path $projectRoot 'docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/runtime.db'
if(!(Test-Path -LiteralPath $source)){throw 'Submitted source missing. Inspect documented provenance before preparing; no fallback to master or audit DB.'}
$prepare=Join-Path $projectRoot 'docs/catpaw-r15-package/prepare_run.py'
$prepareArgs=@($prepare,'--source',$source)
if($PreflightOnly){$prepareArgs+='--preflight-only'}
& D:/dev-tools/Python311/python.exe @prepareArgs
if($LASTEXITCODE -ne 0){throw 'Fresh-run preparation failed. Do not continue writes or relax protection.'}
if(!$PreflightOnly){Write-Output 'Fresh DB/profile prepared. Read live R15 CURRENT_RUN and bootstrap, then start only new owned services and verify actual identities. This has not run business acceptance.'}
''')
text('LOOP.txt','''进入 E:\\逆向\\1，完整执行 docs/catpaw-r20-loop-package/。你是Catpaw实现和自验代理，Codex负责后续独立复审。本次目标是全部原本地可执行条件真实闭环，不是只完成某批或7张卡。先依次读README、AUDIT_R19、VERIFIED_PROGRESS、CONSTRAINTS、LOCAL_SCOPE、EXECUTION_GUIDE、WORKCARDS、ISSUE_CLOSURES、SCOPE_RECONCILIATION、PUBLIC_COMPARISON_RECONCILIATION、FINAL_DELIVERY_REQUIREMENTS、CHECKPOINT，再读ORIGINAL_SCOPE_REFERENCE全部原主指导和TASKS/CONDITIONS/TASK_WORKCARDS、原49/123/33TODO、67/93/10/12比较清单、reference/ORIGINAL_FULL_SCOPE与BASE_EXECUTION_GUIDE_R7和历史细节。历史远程步骤禁止执行。

最新结论尚未整体完成。剩余至少7组本地工作，不等于7个原父项。保留已独立通过的156范围回归、锁箱省略玩法防绕过/同号变箱拒绝/塔顶/空池原子拒绝、goods奖励3真实发3扣3、本人地址/首屏提货成功。旧“45父/119条件PASS”、R18“6卡全关/514或563项”不能直接继承为完整原条件通过，也不要求从头重做已好功能。

唯一活跃任务源保持docs/catpaw-r15-package/TASKS.json及CONDITIONS.json，入口保持R15。本包三份reconciliation/closure只作新增返修与原条件覆盖核验，不代替台账。原49ID/acceptance/trace/independent_status/TASK_BASELINE_LOCK/PACKAGE_BASELINE/33TODO/123原条件/67/93/10/12分母不得改，可追加适用子例但不删原要求。只写自验字段，不修改独立列。J04不是第四类外部。

先审写/停止/恢复工具，再prepare_next_run.ps1 -PreflightOnly和正常准备，建新SQLite只读backup一致性副本、新随机合成会员/四角色正常登录。完整API/H5/Admin profile登记，冲突换整组，启动核实际PID/run/DB/profile/端口和自建启动实例。所有旧runtime含R15/R18/Codex库、主库、原图/快照/hash/旧证据只读；3430及全部现有/未知进程不接管、不重启、不停止。只127.0.0.1，不读旧凭据/.env秘密/旧Cookie，不原站登录探查采集、不私人第三方/真实外联、不规避验证码验证或工具拦截。恢复到另一全新目标，不覆盖活动库。结束只清理本轮证明自有服务/fixture/浏览器。

优先R19-01：PickOrder只读page1/limit20导致第21/101条本人奖品提货失败；提交后跳未注册/pages/warehouse/index。按本人prize_id精确读取实体，修真实仓库路由，前后页/越权/空失效/互斥/重复并发幂等/回滚/发货收货及浏览器DB全验。再R19-02：goods类型数量守恒保留，旧consecutive_up_bonus配置不得静默成功发0；盘点来源/枚举并明确迁移兼容或写前拒绝，全部十玩法原规则/资格费用状态结算/退出/失败与真实页面逐行补全，福利房不能拿福利池代签。

R19-03修产品PWA导航、安装、更新、离线与私密缓存；服务器404 sw.js/registerSW.js或测试屏蔽SW只是绕过，不算通过。R19-04原67/93每行真实实体动作/状态/API/DB/截图，四角色各测真实资源动作允许拒绝，正确finalUrl/目标实体，不用快照长度/非空/登录页签过，补同状态视觉与多尺寸UX/无障碍。缺原图明确逐项限制不造像素率。

R19-05九语递归全部叶键（124只是顶层命名空间）、语义/变量/复数/同文例外，H5/Admin/UI/业务字段/API错误三层及阿语导航图标表格弹窗金额混排。R19-06同条件前后真实性能：原始LCP/真实交互INP/有效CLS、API P95成功样本与错误率/请求体积含图/实际服务资源；最大资源结束时间不是LCP，null/无样本/不可测不得记PASS。R19-07恢复目标实际启动三服务核DB身份和同源资源，订单钱包冻结库存奖品流水幂等outbox一致、恢复后同号重放/变参/新交易/失败与迁移回滚；原全范围台账和唯一FINAL收口。

严格批次0至7持续循环：下一未关原条件→核已有实现/真实可复用证据→补实际缺口→正常/失败/有效双主体跨进程竞争/同参一次变参拒绝新号/故障回滚/重启与必要真实浏览器→断言响应DB资产库存订单流水幂等最终状态与UI→保存实际命令/cwd/非秘密环境/run/PID/DB/profile/代码构建hash/退出码/对象/原始结果→更新自验台账、本包三份覆盖记录和CHECKPOINT→继续。不能只修7组就漏原资金商城账号运营/53盒500奖品来源/素材三服务HTTP解码/127collector/后台专用工作流/币种IANA日切/暗色动画站点MySQL准备/代码及其余原acceptance。

199CNY×2=39800分，汇率20扣7960JPY；129CNY扣2580JPY。历史混合单位按来源版本隔离dry-run备份迁移回滚，不能全表盲除100。每个PASS必须全部适用原条件完成，真实非空evidence_current数组、本次command_current/exit_code_current/actual_current及断言预期实值；部分先记子例/PARTIAL。必要失败非零，不warning/skip/删断言，不用HTTP200/文件/键/静态token/计数替业务，不改旧失败证据。无法测量修方法或保留未验证，不能降标准。

X01原后台会话、X02原素材刷新、X03真实供应商仅对应外部子项登记，继续所有本地项；不把本地未完改BLOCKED。固定保留“无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失”。原父项夹外部条件保留PARTIAL并精确列本地完成/外部未测，J04由独立审查者执行。

原49/123/33TODO/67/93/10/12全部逐条件核清；完成全部本地和新增子条件、公开比较有依据决议、必要回归/浏览器与原报告齐全，才运行原validate_package.py及--completion和本包validate_loop.py及--completion。校验只是结构/门槛，不证明产品通过。交唯一FINAL及UI/UX/CODE/I18N/ASSET五专项、完整矩阵、证据索引、已知差异/外部3类、性能迁移部署与自有进程清理。上下文不足精确CHECKPOINT未完父/子ID、源码、最后命令退出、run实体证据、下一动作，下一轮续接，不造全完。不要要求Codex补开发，不发布公网/生产或接真实资金。最终称“本地自验交付，待Codex独立复审”。
''')
text('LOOP_SHORT.txt','''继续E:\\逆向\\1的docs/catpaw-r20-loop-package完整目标。先读最新CHECKPOINT与LOOP.txt，再按EXECUTION_GUIDE批次0至7从未完成的原父/子条件续接；不是只跑本批或7组返修。唯一活跃台账仍R15，所有原ID/acceptance/trace/独立列/锁/分母不变。核当前新run实际PID/DB/profile/端口，不写旧库旧证据、不停未知进程、仅127合成主体正常登录，不旧凭据/原站/真实外联。已修与有效证据先复用，补缺口后正常/失败/有效竞争/幂等/回滚/重启/必要浏览器，保存实际命令退出与对象断言，更新三份覆盖记录及唯一台账/CHECKPOINT，继续直到全部适用本地条件完成。无样本/禁用功能/静态计数不能签过；未完整父项PARTIAL。原校验及本包--completion只是门槛。会话结束精确续跑点，不造全完，不修改独立状态；最终本地自验交付待Codex复审。
''')
# Review evidence is copied read-only for handoff; no DB, credential or actor-account files included.
evidence=pack/'REVIEW_EVIDENCE';evidence.mkdir(exist_ok=True)
ev=root/'docs/evidence/codex-r19-20261110T121338Z'
for n in ['independent-checks.json','tower-reward-goods-quantity.json','tower-reward-quantity.json','pickup-older-than-first20.png','bootstrap.json','cleanup-final.json']:
 shutil.copyfile(ev/n,evidence/n)
print(str(pack))
