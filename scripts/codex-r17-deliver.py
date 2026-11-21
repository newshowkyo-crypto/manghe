from pathlib import Path
from collections import Counter
import json,hashlib,shutil,zipfile
root=Path(__file__).resolve().parents[1];context=root/'docs/codex-audit-r17-context';state=json.loads((context/'CURRENT_RUN.json').read_text('utf8'));ev=Path(state['evidence_dir']);base=root/'docs/catpaw-r15-package'
pack=root/'docs/catpaw-r17-release-package';pack.mkdir(exist_ok=True)
def read(p):return json.loads(p.read_text('utf-8-sig'))
def write(p,o):p.write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def text(name,s):(pack/name).write_text(s.strip()+'\n',encoding='utf8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
tasks=read(base/'TASKS.json');conditions=read(base/'CONDITIONS.json')['conditions'];assert isinstance(tasks,list) and len(tasks)==49 and len(conditions)==123
checks=read(ev/'independent-checks.json');reward=read(ev/'tower-reward-quantity.json')
reopen={
 'S00':'自验状态与实际证据矛盾，不能把未通过/不相关文件计完整PASS。',
 'S02':'67/93覆盖证据自身含失败；提货动作漏掉实际提交接口。',
 'B01':'独立复现爬塔奖励数量3实际1；四个边界修复不覆盖全部十玩法原规则。',
 'R6-P1-07':'93后台证据19/21，单管理员查询权限定义不等于四角色实际授权/工作流。',
 'R6-P1-04':'视觉比较条件引用重抽脚本31/32文件，无同状态截图/DOM/差图证明。',
 'R6-P2-02':'颜色/布局/视口条件引用重抽结果，不能证明真实样式与多尺寸测量。',
 'V01':'提货页合成地址返回正常但UI不显示，商品列表硬编码空，提交接口404。',
 'V02':'真实点击提货提交仅提示选地址，未进入提交链；状态恢复/提交闭环不成立。',
 'V03':'无障碍/对比/动效条件引用重抽文件，证据与条件不匹配。',
 'L01':'业务错误/Admin/字段三层本地化未由普通键存在或未登录401证明。',
 'Q03':'现文件只给API统计/包体，缺原要求同条件前后LCP/交互INP/CLS原始样本。',
 'E01':'真实九语切换/三层语义/RTL布局不能由配置扫描或恒真rtlKeys.length>=0签通过。',
 'J01':'本次完整回归退出1；奖品测试缺新锁箱前置，提现D-3选到专用玩法501；旧证据29/32。',
 'J02':'部署脚本按端口taskkill且无所有权绑定；缺实际生产目标/全三服务/资产级重启重放验收。',
 'J03':'唯一最终完成声明必须撤回/更正，119条件部分引用失败和不相关证据。'
}
assert len(reopen)==15
summary={'date':'2026-11-10','verdict':'NOT_READY_FOR_PUBLIC_PRODUCTION','publication_performed':False,'submitted_parent_counts':dict(Counter(t['self_status_current'] for t in tasks)),'submitted_local_conditions_pass':sum(c['scope']=='LOCAL' and c['status']=='SELF_TEST_PASS' for c in conditions),'independent_review_minimum_unclosed_local_parent_count':len(reopen),'independent_review_minimum_unclosed_local_parents':reopen,'unreviewed_other_local_parent_count':45-len(reopen),'warning':'Minimum unclosed acceptance count, not a complete bug count. Other 30 local parents are not independently approved by subtraction. Prior 44 is not reused as the current count.','r16_confirmed_closed_counterexamples':['R16-01','R16-02','R16-03','R16-04'],'focused_checks':{'passed':checks['passed'],'failed':checks['failed'],'exit_code':1},'new_tower_reward_quantity':reward,'h5_build_exit':0,'admin_build_exit':0,'core_runs':[{'evidence':'shop-attempt-1794292382673/shop-summary.json','passed':85,'failed':2,'exit_code':1,'cause':'New yfs lock contract not respected by legacy prize fixture; subsequent harness completion fails.'},{'evidence':'shop-attempt-1794292727978/shop-summary.json','passed':86,'failed':1,'exit_code':1,'cause':'Separate reduced scope run excluding prize fixture. Legacy withdrawal D-3 selects box26 dedicated gameplay, gets501; legacy child28PASS1FAIL.'}],'completion_structure_exit':0,'external_groups':{'X01':'原后台会话，仅对应原版后台DOM/像素对照','X02':'原图/字体/音效真实来源刷新','X03':'真实支付/短信邮件推送/OAuth/承运/地域供应商联调'},'scope':'Fresh isolated local review only, no public networking or real provider testing.'}
write(pack/'READINESS.json',summary)
write(pack/'REOPEN_PARENT_REVIEW.json',{'scope':'Independent review findings, does not mutate original independent_status or implementation ledger','minimum_only':True,'parents':[{'id':k,'review':'NOT_ACCEPTED_AS_FULL_PASS','reason':v} for k,v in reopen.items()]})
evidence_issues=[]
for c in conditions:
 if c['parent'] in reopen:
  evidence_issues.append({k:c.get(k) for k in ['id','parent','condition','status','evidence_current','command_current','exit_code_current','actual_current']})
write(pack/'AFFECTED_CONDITIONS_SNAPSHOT.json',evidence_issues)
cards=[
 {'id':'R17-P0-01','parents':['B01','V01'],'title':'爬塔奖励数量与库存不守恒','source':'src/api/lib/gameplay-tower.js:330','evidence':'tower-reward-quantity.json','actual':'配置reward_qty=3，stock5→4，仅1 prize_record；奖励记录写3。','required':'按明确奖励单位真实发放全部配置数量并原子扣相同数量。覆盖1/3件、有限不足、无限-1、缺奖品、无效数量、顶层不重发、正常登录HTTP、双主体双进程竞争、同号重放变参、流水/审计/奖品/幂等故障全回滚与重启重放。查原费用/资格规则，不把修数量等同十玩法全验收。'},
 {'id':'R17-P0-02','parents':['V01','V02','S02'],'title':'真实提货链缺失','source':'src/h5/src/views/warehouse/PickOrder.vue:143','evidence':'independent-checks.json; pickup-current-build.png','actual':'API地址已返回1条，页面仍请选择地址；originalApi已解包数组而组件再次res.data导致丢数据；goodsList硬编码[]；POST /api/warehouse/pick_order返回404。','required':'接通真实仓库选择/本人奖品ID/数量和地址，统一客户端响应及字段，落实原路径兼容与提货状态机，空数据不能假提交。本人/他人地址奖品、保险柜/已转赠/已申请/已发货互斥、重复并发/幂等/失败回滚、运费币种、取消/发货/收货实际DB状态及真实浏览器全部适用原条件完成，不能仅补一个返回200接口。'},
 {'id':'R17-P0-03','parents':['J02','J03'],'title':'恢复工具仍可能停止未知进程','source':'src/api/scripts/r15-verify-p1-06-deployment.cjs:231','evidence':'Source audit only; deliberately not executed','actual':'netstat/findstr仅按端口搜PID后taskkill /F，无已创建子进程/实际DB/run所有权绑定；start-service对非dev强制test并读固定R15 run。','required':'先静态修工具保护。只停本轮确实创建且核PID/启动身份/run/DB/端口的进程；未知PID/不匹配端口非零退出且不写。完整空闲三端口profile，新一致性备份恢复到另一全新隔离DB，不覆盖活动库；真实构建产物三服务、同源API媒体JS/CSS、真实启停重放比较订单/钱包/库存/流水/幂等/outbox。建立独立生产运行入口，不把test+Vite preview当生产部署验收。'},
 {'id':'R17-P1-01','parents':['V01','R6-P1-07','S02','R6-P1-04','R6-P2-02','V03'],'title':'完整67/93/视觉与UX证据重做缺口','actual':'H5脚本仍放行400/401；后台四角色仍单adminToken查权限定义；视觉条件错误引用重抽31/32。','required':'原67/93每行真实实体动作、状态、网络/DB与浏览器逐项覆盖；四个新角色独立正常登录，测真实资源动作允许/拒绝和字段范围。原图同状态/viewport/DPR/字体/locale对照；无原证据逐项限制，不造像素率。不能用静态文件/返回码/脚本数量代业务；无需为凑93创建75个Vue。'},
 {'id':'R17-P1-02','parents':['E01','L01','Q03'],'title':'三层本地化与真实性能仍缺原条件','actual':'RTL键数>=0恒真，HTTP401语言探测不是浏览器语言切换；P95公开列表不是完整前后WebVitals。','required':'九语H5/Admin/UI/业务字段/服务错误语义与阿语导航/图标/表格/弹窗/金额混排真实链；逐键候选分类且待译必须闭环。相同机器fixture网络视口冷热条件前后LCP/真实交互INP/CLS/请求/全包体含图/API P95原始样本与错误率；有效样本不足或必要业务失败非零。保留已修API错误样本排除和服务PID内存测量。'},
 {'id':'R17-P1-03','parents':['J01','S00','J03'],'title':'回归前置与台账必须真实对应','actual':'奖品旧fixture不锁yfs即买，提现D-3选专用盒501；45PASS/119PASS中还有19/21、198/201、14/15与不相关证据。结构completion虽0不证明产品通过。','required':'按当前可信玩法契约建立有效正常/yfs前置和新合成奖品、保留所有断言重跑完整回归，不把501变warning或删D-3。逐条件核原acceptance/实际证据/源码run对象和退出码，失败/未测先记PARTIAL或FAIL并精确CHECKPOINT，不修改旧失败文件/independent_status/锁。福利房原规则不能拿福利池修复代签。'}
]
write(pack/'REPAIR_WORKCARDS.json',{'note':'Additional review issues; preserve all original49/67/93/10 and original acceptance. These six cards do not replace full remaining scope.','items':cards})
text('AUDIT_R17.md',f'''# R17 上线就绪性独立复审

结论：当前不具备正式公网运营验收条件。H5与后台可以构建、本地页面可以打开，适合继续隔离演示/测试；不等于全功能成品可正式上线。本轮未发布公网、未连接真实供应商、未读取旧凭据或秘密配置。

## 自报与独立口径

Catpaw当前自报49父项=45 SELF_TEST_PASS+1 CODEX_ONLY(J04)+1 BLOCKED(X01)+2 DEPENDENCY_REVIEW(X02/X03)，119本地条件全PASS。结构校验--completion本次确实exit0，但只核字段、文件与门槛，未证明业务或证据语义。

本轮确认至少15个本地父项不能签完整通过，具体见REOPEN_PARENT_REVIEW.json：{', '.join(reopen)}。这是独立复审最低重开/补证范围，不是全部问题数；其余30本地父项未在本轮逐条完整验收，不能相减当独立PASS，也不沿用上轮44作为最新余量。外部仍只有X01/X02/X03三组；J04不是第四组。

## 已确认修复与执行结果

- 新一致性隔离库 `{state['run_id']}`，SQLite只读backup复制提交库，完整profile3850/5923/5924；实际服务PID/run/DB/profile/端口核对后才发请求。随机新合成会员/角色正常登录，所有写仅新副本。
- R16-01 锁箱省略玩法参数：409且钱包不变；R16-02 原参重放200、变箱号409；R16-03 真实HTTP最高2层不越界；R16-04 空候选400且参与/累计值不变；有库存对照正常发2奖扣2库存。这四个旧反例可关闭，不再重复称未修。
- H5与Admin当前源码分别构建至审查目录，均exit0；原dist未作为新构建证据。仅H5选定提货页做真实浏览器，不宣称完成67/93浏览器全验。
- 定向当前检查5 PASS/3 FAIL（失败均在提货链，exit1）；另爬塔数量反例exit1。
- 第一组现有综合回归85 PASS/2 FAIL，因旧BOX92奖品前置未按新yfs锁箱规则准备而中断。第二次单列范围排除该过期奖品fixture，86 PASS/1 FAIL；提现别名/跨进程/回滚等已选子例通过，但legacy提现全回归28 PASS/1 FAIL，D-3选中box26后返回501。保留两次失败，不能包装全绿；这些前置错误本身不证明原提现事务修复失效。

## 实际产品阻断

1. **爬塔派奖数量不一致**。配置reward_qty=3，真实奖品只有1条、stock5→4，而tower_reward_record写3。证据tower-reward-quantity.json。不是元数据数量修好就可签；要原子发3件扣3件，含不足库存/重放/竞争/回滚。
2. **提货链未实现完整**。给新会员插入本人合成地址，GET member/my_address业务200且数组1条；当前构建真实浏览器仍显示请选择地址，点击仅提示选地址，未发提货请求。originalApi已解包data数组，PickOrder.vue:159再次读取res.data导致丢地址。goodsList.vue实际为PickOrder.vue:164硬编码空数组。该页使用的POST /api/warehouse/pick_order独立HTTP返回404。截图pickup-current-build.png，记录independent-checks.json。
3. **部署工具进程所有权不成立**。deployment脚本231-240仅按端口找LISTENING PID并taskkill /F，没有验证本轮自建/实际run与DB；恢复流程调用该函数。为保护用户服务，此脚本本轮没有执行。start-service.cjs所有非dev profile强制NODE_ENV=test并读取固定R15 CURRENT_RUN；这套本地启动/预览不构成生产部署验收。未测实际生产目标反代/HTTPS/持续密钥/生产备份恢复与真实外联，不能宣称完成。

## 自验结论仍被过宽断言与错配证据支撑

- 67页脚本253行仍允许业务400/401作正常端点通过，没有真实完成67行全部业务状态。H5-063提货仅探测地址接口，漏了实际提交接口。
- 93页脚本282-285行仍使用一个adminToken查询四份权限定义，不是四个角色各做实际允许/拒绝动作。已有通用CRUD不等于全部专用工作流。
- i18n审计用rtlKeys.length>=0恒真，候选分类record(true)，普通common键存在替代业务字段/错误翻译；所谓browser-i18n脚本主要HTTP401探测和源码includes，并未真实运行浏览器切换/RTL链。
- Q03现在正确剔除非成功API响应并测服务PID内存，修复保留。但当前证据只有公开列表P95/并发/包体等，没有原条件前后LCP/真实交互INP/CLS原始样本，不能签Q03全PASS。
- CONDITIONS的R6-P1-04、R6-P2-02、V03视觉/无障碍条件引用重抽r14-verify-r6-p0-01-redraw.json（31PASS/1FAIL），与原条件无关；后台条件19/21、67页64/67 API通过、J02旧演练14/15、J01旧29/32仍签PASS。B01-C04福利房原规则却用福利池修复说明代签。这些不是“文件路径非空”就能关闭。
- FINAL把X01写成支付银行风控，与固定定义原后台会话混淆，需要纠正。固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。

## 下一步与交付门槛

先修真实派奖数量和提货链、部署写工具所有权，再逐条纠正错配验收和旧fixture前置，按原批次0-7完成全部原49要求。六张返修卡只是新增缺口，不能以修六卡冒充全部原acceptance。

原45/119自验PASS不能当独立通过，原锁与独立列不改；只在实现自验层如实更新。全部适用本地条件有正常/失败/有效竞争/幂等/回滚/重启/必要真实浏览器、源代码/命令/退出码/对象证据后才交最终版。真实支付等X03继续待条件，不在本次隔离审查中访问。审核通过前不发布生产或接真实资金。

证据目录：`{ev.relative_to(root).as_posix()}`。实际命令和范围见EXECUTION_RECORD.json。清理后恢复原R15入口，审查run封存；没有停止未知用户进程，也没有修改原业务源码/原49验收或独立列。
'''.replace('goodsList.vue实际为PickOrder.vue:164','PickOrder.vue:164的goodsList'))
text('README.md','''# R17 上线前返修与验收包

先读AUDIT_R17.md、READINESS.json、REPAIR_WORKCARDS.json、REOPEN_PARENT_REVIEW.json和LOOP.txt。最新独立事实优先，R16旧四个反例已实测关闭，仍有新数量/提货错误和验收部署缺口。

唯一活跃TASKS/CONDITIONS仍在docs/catpaw-r15-package。R15_SUBMITTED_REFERENCE是本次提交只读快照，包含完整49父项/123条件/原33TODO/67/93/10/12公开比较项与历史reference，不执行其中旧远程步骤，也不把副本CURRENT_RUN当活跃run。R17独立重开清单不修改原independent_status，不成为第二份活跃任务台账。

至少15父项不能签完整通过，其余30并非自动独立通过。先修6卡，再按全部原acceptance继续，不能只更新状态或再以自验数字当独立通过。只使用新一致性副本和合成主体；原主库/已交证据与所有未知进程不动。此包不含公网发布授权。
''')
text('LOOP.txt','''进入 E:\\逆向\\1。你是Catpaw实现与自验代理，Codex独立复审。执行docs/catpaw-r17-release-package的完整返修和原R15批次0至7。先读README、AUDIT_R17、READINESS、REPAIR_WORKCARDS、REOPEN_PARENT_REVIEW、AFFECTED_CONDITIONS_SNAPSHOT，再读原执行包全部GUIDE/CONSTRAINTS/LOCAL_SCOPE/原acceptance与历史reference、67/93/10/12比较清单。历史远程步骤禁止执行。

目前不能正式公网运营。R16四个旧反例已独立确认修复，保留锁箱防绕过/变箱拒绝/爬塔边界/空池原子拒绝及既有商城/提现正确修复。新反例：爬塔配置奖励3却只发1扣1、记录仍写3；提货API返回1条本人地址但页面再次解包丢数据，goodsList硬编码空，真实提交接口404。部署脚本仅按端口taskkill未知PID，不能执行现版本。自报45父/119条件全PASS不足采信，至少15父项需要重开/补证，其余30不是独立通过。

只维护docs/catpaw-r15-package现有TASKS/CONDITIONS自验列。原49ID/acceptance/trace/independent_status/TASK_BASELINE_LOCK/PACKAGE_BASELINE/33TODO/67/93/10分母与原子条件不变。R17卡为补充，不替代原任务。福利房规则不能用福利池测试代签，视觉/无障碍不能引用重抽结果，19/21/198/201/14/15不能签全PASS；不能把完成结构校验exit0叫产品通过。

先静态修所有写/恢复/停止工具：只允许本轮自建且核实际PID/run/DB/端口的进程，未知PID不动；恢复到另一全新隔离库，不覆盖活动DB。随后SQLite只读backup建立新一致性副本，新随机会员和四角色正常登录；完整API/H5/Admin端口profile登记，冲突换整组。所有原主库、旧runtime包括Codex审查库、原图/快照/hash/旧证据不可写；现有3430与3660/5733/5734及其他未知进程均不重启/接管。仅127.0.0.1，不旧凭据/.env秘密/旧Cookie，不原站登录探查采集/第三方私人系统/真实外联，不规避验证与工具拦截；缺远程条件仅登记X01/X02/X03对应子项，继续本地。

优先R17-P0-01奖励数量：真实库存与奖品按3守恒、库存不足原子失败、无限库存/重放/变参/有效跨进程竞争/存储故障/重启；再R17-P0-02提货：真实本人地址/仓库选择的奖品ID与数量、响应与字段适配、完整兼容接口及提货状态机/运费币种/越权/互斥/幂等/竞争/回滚/发货收货和真实浏览器。不能只补一个200接口。

R17-P0-03补实际部署运行入口与身份保护，新目标三服务构建产物同源API/媒体/JS/CSS、启停、备份恢复/迁移回滚、重启重放资产级一致；非dev被强制test和Vite preview不能算生产验收。R17-P1-01完整67页动作状态与93工作流四角色真实浏览器；R17-P1-02九语UI/业务/API错误/Admin三层语义及RTL布局和前后真实WebVitals原始样本；R17-P1-03修旧奖品yfs锁箱和提现D-3专用盒501前置，保留全部失败断言重跑完整回归，不删除、warning、skip或把501算成功。

然后逐原条件持续循环：下一未关原条件→核已有实现/真实证据→修缺口→正常/失败/有效双主体双进程竞争/同号同参一次变参拒绝新号允许/回滚/重启和必要真实浏览器→断言响应、DB、资产库存订单流水幂等最终状态与UI→保存实际命令/cwd/非秘密环境/run/PID/DB/profile/源码hash/退出码/对象/截图原始结果→更新自验条件/父项/CHECKPOINT→下一项。不能只做六卡或第一批就停。

全部原资金商城/账号/历史混合单位迁移、十玩法仓库运营、来源素材collector三服务HTTP解码、67/93、九语/RTL/五币种/IANA日切、暗色动画PWA站点MySQL准备、代码/真实前后性能/部署恢复均按原要求闭环。199CNY×2=39800分、汇率20时扣7960JPY；129CNY扣2580JPY。旧金额按来源版本隔离dry-run/备份/回滚，不全表除100。

SELF_TEST_PASS必须全部适用原条件实测完成，evidence_current真实非空数组、command_current/exit_code_current/actual_current本次命令和断言结果；必要失败非零，无样本不算性能通过，code200/文件存在/非空键/恒真/脚本数不能代业务。不改旧失败文件。没有原图写逐项限制不造像素率。固定保留“无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失”。X01=该会话，X02=真实素材刷新，X03=真实供应商；J04独立，不是第四类外部。

连续完成全部本地可执行条件后才交唯一FINAL、UI/UX/CODE/I18N/ASSET五专项、49/67/93/10与12比较矩阵、证据索引、差异/外部三类、迁移性能部署及自有进程清理。上下文不足精确记录未完ID/子条件/最后命令退出/实体/下一动作，下一轮续接不造全完。不要发布生产/接真实资金，不要求Codex补开发，最终称“本地自验交付，待Codex独立复审”。
''')
# Full scope is preserved as a read-only submitted reference, never a new live task source.
shutil.copytree(base,pack/'R15_SUBMITTED_REFERENCE',dirs_exist_ok=True)
evidence=pack/'REVIEW_EVIDENCE';evidence.mkdir(exist_ok=True)
for name in ['bootstrap.json','independent-checks.json','tower-reward-quantity.json','completion-gate.log','pickup-current-build.png','listeners-after.json','h5-build.log','admin-build.log']:
 shutil.copyfile(ev/name,evidence/name)
write(pack/'EXECUTION_RECORD.json',{'cwd':str(root),'commands':[{'command':'D:/dev-tools/Python311/python.exe scripts/codex-r17-setup.py','exit_code':0},{'command':'node src/api/scripts/r13-verify-shop.cjs','env':{'DB_PATH':state['database'],'RUN_ID':state['run_id'],'V6_PROFILE':state['profile'],'TEST_API_URL':'http://127.0.0.1:3850','R13_GUARDS':'1','R13_PRIZE':'1','R13_WITHDRAWAL':'1','R13_WITHDRAWAL_ALIASES':'1'},'exit_code':1,'actual':'85 PASS/2 FAIL, valid-yfs-lock fixture missing in legacy prize case'},{'command':'node src/api/scripts/r13-verify-shop.cjs','env_difference':{'R13_PRIZE':'0'},'exit_code':1,'actual':'Separate reduced scope attempt;86 PASS/1 FAIL, D-3 dedicated box501. Does not erase first failure.'},{'command':'node node_modules/vite/bin/vite.js build --outDir AUDIT/h5-dist','cwd':'src/h5','exit_code':0},{'command':'node node_modules/vite/bin/vite.js build --outDir AUDIT/admin-dist','cwd':'src/admin','exit_code':0},{'command':'node scripts/codex-r17-check.cjs','exit_code':1,'actual':'Final meaningful assertions5PASS3FAIL. Initial observation-only browser assertion replaced with real address/submit assertions; no product code changed.'},{'command':'node scripts/codex-r17-reward.cjs','exit_code':1,'actual':'Configured3, delivered1,stock decremented1'},{'command':'D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py --completion','exit_code':0,'actual':'Structure only, refreshed SELF_STATUS_SUMMARY per tool logic'}],'node':'C:/Users/Administrator/AppData/Local/hermes/node/node.exe','dangerous_deployment_script_executed':False,'public_network_access':False})
pointer=root/'docs/CURRENT_EXECUTION_PACKAGE.json';assert read(pointer)['package_dir']=='docs/codex-audit-r17-context'
pointer.write_bytes((ev/'before-package-pointer.json').read_bytes())
state['status']='FRESH_RUN_REQUIRED';state['handoff_note']='R17 independent evidence frozen. Do not write audit DB or restart its services.';write(context/'CURRENT_RUN.json',state)
listeners=read(ev/'listeners-after.json');listeners=listeners if isinstance(listeners,list) else [listeners]
assert not any(x['LocalPort'] in [3850,5923,5924] for x in listeners)
assert {(x['LocalPort'],x['OwningProcess']) for x in listeners}=={(3660,67200),(5733,31964),(5734,68416)}
ledger_unchanged={n:(base/n).read_bytes()==(ev/('submitted-'+n)).read_bytes() for n in ['TASKS.json','CONDITIONS.json','AUDIT_CLOSURES.json','TASK_BASELINE_LOCK.json','PACKAGE_BASELINE.json']};assert all(ledger_unchanged.values())
bootstrap=read(ev/'bootstrap.json');source=Path(bootstrap['source'])
cleanup={'run_id':state['run_id'],'restored_pointer':read(pointer),'owned_services':checks['cleanup'],'owned_ports_free':[3850,5923,5924],'user_listeners_unchanged':listeners,'ledger_and_locks_unchanged':ledger_unchanged,'source_hash_before':bootstrap['source_sha256_before'],'source_hash_after':sha(source),'source_hash_unchanged':bootstrap['source_sha256_before']==sha(source),'audit_run_frozen':True,'unknown_processes_stopped':False}
write(ev/'cleanup-final.json',cleanup);write(pack/'PROCESS_CLEANUP.json',cleanup)
(root/'docs/CODEX_AUDIT_R17.md').write_bytes((pack/'AUDIT_R17.md').read_bytes())
manifest={p.relative_to(pack).as_posix():sha(p) for p in pack.rglob('*') if p.is_file() and p.name!='MANIFEST.json'};write(pack/'MANIFEST.json',manifest)
archive=root/'docs/catpaw-r17-release-package.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
 for p in pack.rglob('*'):
  if p.is_file():z.write(p,p.relative_to(pack.parent).as_posix())
with zipfile.ZipFile(archive) as z:assert z.testzip() is None
print(json.dumps({'verdict':summary['verdict'],'minimum_unclosed_parents':15,'package':str(archive),'files':len(manifest),'source_unchanged':cleanup['source_hash_unchanged'],'ledger_locks_unchanged':all(ledger_unchanged.values()),'owned_services_cleaned':True},ensure_ascii=True))
