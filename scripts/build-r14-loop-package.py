from pathlib import Path
from collections import Counter
import json,hashlib,shutil,datetime,zipfile
r=Path(__file__).resolve().parents[1];old=r/'docs/catpaw-r13-package';p=r/'docs/catpaw-r14-package';p.mkdir(exist_ok=True)
if (p/'TASKS.json').exists():raise SystemExit('Existing handoff TASKS must not be overwritten; update deliberately.')
data=json.loads((old/'TASKS.json').read_text('utf8'));counts=Counter(t['self_status_current'] for t in data['tasks'])
current=data['summary']['current_implementation'];run=r/'docs/evidence'/current['run_id'];attempt=r/current['last_successful_integration'];attempt=attempt.parent
assert json.loads((attempt/'shop-summary.json').read_text('utf8'))['failed']==0
def write(name,text):
 q=p/name;q.parent.mkdir(parents=True,exist_ok=True);q.write_text(text.strip()+'\n',encoding='utf8')
def dump(name,obj):write(name,json.dumps(obj,ensure_ascii=False,indent=2))
def relative(q):return q.relative_to(r).as_posix()
for name in ['TASKS.json','TASK_BASELINE_LOCK.json','PUBLIC_COMPARISON_SUBTASKS.json','PUBLIC_LISTING_GAP_REVIEW.md','SHOP_CONTRACT.md','H5_67.md','ADMIN_93.md','GAMEPLAY_10.md']:
 shutil.copy2(old/name,p/name)
for name in ['README.md','AUDIT_R13.md','VERIFIED_PROGRESS.md','CONSTRAINTS.md','LOCAL_SCOPE.md','GUIDE.md','ORIGINAL_FULL_SCOPE.md','BASE_EXECUTION_GUIDE_R7.md','ORIGINAL_R8_GUIDE.md','ORIGINAL_R9_GUIDE.md','ORIGINAL_R10_GUIDE.md','ORIGINAL_R11_GUIDE.md','ORIGINAL_R12_GUIDE.md','CHECKPOINT.md','TASK_MATRIX.md']:
 dest=p/'reference'/name;dest.parent.mkdir(exist_ok=True);shutil.copy2(old/name,dest)
for name in ['spec/frontend/h5_pages.md','spec/backend/admin_menu.md','spec/backend/config_fields.md','spec/api/h5_real_endpoints.md','spec/design/tokens.md','spec/assets/harvest.md']:
 dest=p/'reference'/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(r/name,dest)
dump('PACKAGE_BASELINE.json',{'created_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'role':'Implementation/self-test handoff; not a new independent audit','source_package':'docs/catpaw-r13-package','source_tasks_sha256':hashlib.sha256((old/'TASKS.json').read_bytes()).hexdigest(),'original_task_count':49,'h5':67,'admin':93,'gameplay':10,'counts':dict(counts),'immutable':{t['id']:{k:t.get(k) for k in ['acceptance','trace','independent_status']} for t in data['tasks']},'lock_sha256':hashlib.sha256((old/'TASK_BASELINE_LOCK.json').read_bytes()).hexdigest(),'last_verified_scope':current})
dump('SOURCE_REFERENCE.json',{'database':str(run/'runtime.db'),'run_id':run.name,'sha256':hashlib.sha256((run/'runtime.db').read_bytes()).hexdigest(),'policy':'READ_ONLY_SOURCE_ONLY; create a fresh consistent backup before any write','evidence':relative(attempt/'shop-summary.json')})
local=[t['id'] for t in data['tasks'] if not t['id'].startswith('X') and t['id']!='J04'];remaining=[t['id'] for t in data['tasks'] if t['id'] in local and t['self_status_current']!='SELF_TEST_PASS']
dump('REMAINING_TASK_IDS.json',{'total':49,'local_parent_count':45,'local_completed':[t['id'] for t in data['tasks'] if t['id'] in local and t['self_status_current']=='SELF_TEST_PASS'],'local_not_fully_closed':remaining,'external_groups':['X01','X02','X03'],'independent_only':['J04'],'original_33_TODO_ids':[t['id'] for t in data['tasks'] if t.get('submitted_self_test',{}).get('self_status_current')=='TODO'],'note':'The original 33 TODO scope is retained through unchanged IDs/acceptance/trace and the complete historical guides; current partials are not dropped.'})

# Each parent keeps the exact original acceptance. These are executable child conditions, not replacement criteria.
details={
'S00':['保持49个原ID/acceptance/trace及独立状态，原33TODO和12公开页子项逐一可追溯；只保留一个当前入口与状态源。','动态重算自验/独立/外部三口径，所有旧全完声明标历史；持续更新CHECKPOINT，不用本批完成代替总目标。'],
'S01':['新run目录、SQLite只读源backup一致性副本、源/目标hash、integrity与代码/构建hash；不写任何旧runtime。','新合成会员/两有效业务主体/四角色，bcrypt正常登录，身份由真实服务PID/run/DB/端口/profile和DB标识交叉核对。','完整登记端口组，三个端口全量查占用后启动；未知进程不停止，全部自有进程最后核实清理。'],
'S02':['逐原67路由解析别名/参数到实际视图，记录额外86实现视图多对一/新增关系，不能替换分母。','逐原93菜单定位专用/通用组件、资源/动作/字段/权限与真实API；动态嵌套视图已改glob但必须真浏览器验证。','追踪组件/store/公共客户端的间接和动态调用、后端挂载/鉴权与源数据/素材/九locale；未解析项具体登记不等于缺实现。'],
'R6-P1-05':['清点src/api/scripts、tests、collector、根scripts、部署启停/备份恢复/迁移所有写入口，扩展现有74项清单。','缺DB/API/run、错误PID/证明/profile/端口、主库、相对路径、符号链接/硬链接均在写前非零退出。','真实受控服务与新fixture正向执行，不能仅靠包装；检查旧固定账户、HTTP字面量、删表/覆盖报告和错误仍exit0。','92×10与两有效主体fixture完整；旧业务脚本逐个审完再裸跑，不把222负向通过称全业务通过。'],
'R6-P0-01':['按原两级重抽规则核费用/次数/原奖归属、同盒同等级或原配置候选、版本/hash/审计；未知历史NULL不能当未重抽。','正常、重复、两有效主体/同奖真实竞争、无候选/限量/-1库存、审计/存储故障和恢复重试；逐奖库存及资产守恒。','关联本地原规则证据，保留已过双进程反例；止损措施与完整规则实现分别记录。'],
'R6-P1-06':['四角色逐资源/动作配对允许与拒绝，不以登录角色名或会员等级代替权限。','改组/规则降权/禁用/启用/改密/会话恢复后旧令牌持续失效；所有专用路由也校验实时权限。','93后台动作、上传/导入/导出/维护/审核全部覆盖；审计脱敏与拒绝无DB变更。'],
'R6-P2-03':['生产模式诊断限制、默认JWT密钥/配置校验、异常/审计/构建产物脱敏、用户/管理员会话边界。','保持登录失败/在途次数限制和共享IP保护；正常成功登录不耗尽失败额度，不因测试而放宽保护。','上传角色/格式魔数/实际解码/像素/体积/路径及访问边界，所有敏感配置不得返回旧秘密。'],
'R6-P1-01':['同一真实中奖ID保险柜往返；普通/保险柜分别分页，超过100无丢重并核UI列表。','同奖转赠竞争唯一所有人/流水、错误接收者/外人无变更；申请发货/收货按实际状态链。','同奖兑换、重抽、转赠、履约互斥与故障回滚；福利预约status5不得被其他资产动作消耗。'],
'R6-P1-02':['按原接口方法/路径/参数/响应与8个关键页面逐条做实际请求，不接受错误码200或字段名碰巧存在。','普通开盒原order_no契约与新原子购买契约已修；继续原支付确认、队列GET、福利房/池等具体差异。','动态ID别名、权限/归属、状态和存储故障均断言；未实现返回明确失败，不用空数组/null成功掩盖。'],
'B01':['GAMEPLAY_10每行补规则来源、资格/费用/次数/保底/锁箱/队列、候选、参与/开奖或排行/结算/退出。','先修一番赏changeBox：原版选择箱号返回，不是调用不存在的order/exchange兑换奖品。','对对碰愿望/选卡/碰撞/累积保底，领主/擂台/爬塔各独立状态；不能套普通下单冒称实现。','福利房原版分配细则待本地证据确认；local_uniform_per_gift_v1仅显式模拟，默认关闭，不得宣称原版通过。','福利池资格/额度/次数/奖励结算与排行榜统计/奖励链；每类至少正常/无资格/空候选/重复竞争/回滚与浏览器。'],
'B02':['保留已修商城199 CNY×2：CNY扣39800分、JPY汇率20扣7960日元，按记录单位和币种显示已付款。','券/运费/地址/售后/取消/退款/仓库/真实发货收货完整链，商品订单和奖品履约分开。','支付结果、返回/刷新/丢响应重试、全订单分页/筛选及错误状态UI/DB一致；历史混合单位逐行来源迁移及回滚。'],
'B03':['账号注册/登录/改密/重置/绑定/解绑/注销/会话、资料和资产/佣金/邀请全动作。','本人银行卡绑定/解绑/默认/国家、提现仅本人银行卡；不得将佣金请求静默扣钱包。','地址CRUD/默认/外人拒绝；认证/隐私/投诉/协议/消息的本地状态与持久化；外部发送适配仅本地模拟。'],
'B04':['签到/VIP/积分商城/兑换码/红包/邀请团队/佣金的资格、额度、重复请求和有效竞争。','奖励发放和消费、流水、库存同事务；日切/期限/次数/禁用和失败恢复；佣金累计与可提语义明确。','新增通知偏好/事件去重/重试和本地归因outbox，真实外发只归X03。'],
'B05':['全部扣款/冻结/下单/开奖/购买/兑换/提现/退款/充值回调逐入口列币种与整数最小单位、余额/冻结桶、状态/幂等事务。','保留原提现30项与新两个入口的归属/精度/竞争/回滚修复；后台审核拒绝退回与审计同事务，通过状态3等外部打款。','真实重启后重放、同号变参、不同ID竞争、每个关键存储故障；钱包/冻结/库存/订单/流水/幂等和元数据逐项守恒。','继续佣金独立账本/银行卡生命周期、签名回调/退款/对账本地fixture；不要把明确拒绝或501止损签为完成。','历史商城/盲盒/提现未知来源用legacy_unverified，逐行判定dry-run迁移/备份/回滚，禁止全表除100。'],
'B06':['逐回归原已关闭反例：金额不再二次放大、-1库存、动态ID、普通仓库、收货后券拒绝、8字段契约。','充值只创建pending不直接到账、用户不能伪造已支付/已收货；盲盒已付款意图不允许无退款假取消。','追加新发现问题回归清单，必要失败不能降warning/skip/删断言或exit0；无新变更不反复凑次数。'],
'D01':['53盒500奖品按本地source_goods/admin_boxes/odds逐字段和值、图片/等级/概率/运营关系比较。','type与box_type源数据冲突逐盒解释，不能靠补插空盒凑十玩法；合成fixture不冒充原运营数据。','额外实体来源、变换、缺值/派生/占位和审计清单，保留原来源hash且只改新运行版本。'],
'D02':['原快照到新运行版本转换与候选作用域、hash不可变、订单/奖品/审计关联和已知组/玩法。','新盲盒订单币种/源金额/汇率/舍入快照同事务，调汇率/改配置不重算历史；未知旧单不猜单位。','正常/旧版本/无版本/错盒/坏hash/缺字段/存储故障逐例，不能仅按表有行或ID相同通过。'],
'R6-P1-03':['逐素材URL字段映射、缺文件、远程按钮/背景/无前导斜杠引用，本地来源与派生/占位分开。','API/H5/Admin三服务实际HTTP、MIME、字节解码、hash与实体相符；200 HTML不是图片。','字体/音效/动画/按钮及本地locale活动图覆盖，原缺失资源归精确X02子项，本地fallback仍完成。'],
'C01':['采集器discover/collect/verify/plan/apply/dry-run完整CLI与说明，所有网络目标强制127.0.0.1 fixture。','广告/背景/嵌套JSON/CSS/字体/音效/动画/chunk来源发现和明确范围；历史远程脚本不运行。'],
'C02':['缓存双跑实际下载数/稳定引用、断点续跑、损坏恢复、中断、并发/限速/超限/坏格式。','重定向目标边界/回环fixture、HTTP失败、实际转码/尺寸/字节校验与非零错误；未执行原站刷新不写新采集。'],
'C03':['来源→manifest→实体字段→原图/去重/派生→发布映射逐项可追溯，105非成功/223等历史口径重新解释。','应用映射/回滚仅新隔离DB和新输出目录，三服务真实HTTP解码，500主图不能代表全部素材。'],
'R6-P1-07':['原93菜单逐行具体工作流、字段、过滤/排序/分页、允许CRUD/批量/导入导出及四角色。','保留76资源CRUD与现商品/提现浏览器证据；所有嵌套专用视图真实加载，不能以通用引擎代签。','逐专用统计/审计/权限/地区/风控/投诉/标签/维护补动作和DB；无需机械新增75个Vue。'],
'A01':['统计真实聚合对明细、币种分组和时区区间；版本差异/审计导出、地区风控和权限树。','合作审批/投诉流转/协议富文本/标签看板等专用状态与角色；提现审核保留实际链和待外部打款。','历史金额来源未知不混币求和，不用静态装饰图表或会员等级充管理员角色。'],
'A02':['真实上传/本地素材管理、导入/全量分页导出/批量操作、维护/清理/配置动作，允许和拒绝边界。','文件/DB内容、记录数量/顺序/实际下载和故障回滚核实；不覆盖原素材或旧证据。','清理只在新fixture自己的输出，不运行未知目标stop/restore/rollback；原导出105和解码保护保留。'],
'R6-P1-04':['H5_67逐页同实体/状态/viewport/DPR/字体/locale图、DOM计算样式/网络与原图对比。','用差图/颜色/布局/字体/间距/金额测量；原证据为空写限制，不编造95%或像素一致率。'],
'R6-P2-02':['原主色#FFA933/背景#EAEEFF等由原DOM落实，有效CSS/rpx、图片裁切、Tab/布局与金额单位。','移动360/390/430与后台1280/1440、长文案/混排/安全区，实际测量而非token或文件存在。'],
'V01':['67行各含路由/共享视图/参数/实体状态、真实API、正常与空/错/加载/过期/提交动作、DB结果和截图。','商城/普通开奖/福利模拟/提现当前链仅作子集，入口67截图不能代替全功能或视觉。','后台93本地功能另列；原后台全DOM/像素受X01限制不扩大成本地全部阻塞。'],
'V02':['防重复提交、输入保存/丢响应同号重试、刷新/返回、失败恢复和登录过期状态。','键盘/焦点/label错误关联、约44px目标、长文本/弹窗/安全区和实际业务状态，不止截图。'],
'V03':['可访问性与动效/声音偏好、reduced-motion降级、可读对比和不遮挡结果。','与原动画证据能比部分逐帧/状态，缺原证据标未验证；本地降级和无异常仍执行。'],
'R6-P2-01':['原五语九语扩展之前先扫页面/组件/store/API错误/格式化全部实际键、参数/命名空间/硬编码。','三层locale一致、持久化和请求lang、boxDetails/Warehouse露键反例；Admin同样纳入，不止H5。'],
'L01':['UI/业务字段/服务端错误/数字日期金额格式三层统一，H5/Admin所有硬编码清理。','用稳定错误码映射本地化，原五语/九语键覆盖与实际调用匹配；不存在/回退/漏译单列。'],
'L02':['原五语术语/语义、参数/复数、长文案/金额混排审校，例外同文有逐键理由。','核心业务真实浏览器切换并保存UI和请求lang；机器翻译/129术语检查不能代表完整语言质量。'],
'L03':['至少原5币种及三位小数扩展、国家绑定、源价/钱包/报价/订单/奖品/提现/退款/报表统一单位。','有效汇率/版本/缺失/变更/舍入，CNY/JPY/KWD边界；历史按成交快照，混合单位分来源迁移回滚。'],
'L04':['UTC持久化/IANA校验，跨日/夏令时边界、站点活动/签到/排行榜日切。','年龄/允许购买/仅浏览/禁止地区由本地配置fixture验证，不自行作法律推断或真实外部定位。'],
'Q01':['在行为回归下局部合并鉴权、输入schema、订单/资金/开奖/仓库，不能另造平行简化服务。','归属/状态/错误与事务统一，不大换框架/DB；必要失败可靠上抛和非零退出。'],
'Q02':['实际运行语法/静态/构建/现有必要测试；查询计划/索引/N+1/字段白名单/分页上限和依赖/产物检查。','184文件语法与55单元仅现子集，构建没有证明专用页正常，禁止再做这种替代。'],
'Q03':['同fixture/代码基线与优化后、viewport/浏览器/网络/设备/冷热缓存对照；保存原始样本和方法。','LCP/INP/CLS/请求数/全部传输包体含图/API P95，INP必须真实交互，空/不足样本失败。','基础2.5s/200ms/.1与历史更严目标分别评估，不拿本机单次快请求或构建时间宣称性能通过。'],
'E01':['九语全部词条语义、业务内容/服务端错误/活动图及Admin，原五语也不能漏。','逐键处理约843种长英文候选，品牌/代码同文允许有理由，其余补译、参数和真实UI。','阿语dir/导航/图标/表格/弹窗/金额双向混排，不能一个rtl选择器冒充完成。'],
'E02':['暗色手动/系统/持久化/对比，不改变默认原版基线。','flip/shake/wheel/lottery/burst五动画配置/真实选择/结果一致、减弱动画与声音偏好/失败降级。'],
'E03':['manifest/图标/安装/更新/离线壳与缓存升级真实浏览器，SW被禁用应可正常运行。','个人信息/令牌/资产/订单不共享离线缓存；离线交易明确失败，不能显示伪成功。'],
'E04':['多站点配置/租户隔离、自动locale/手动覆盖/fallback、币种/时区/地区一致且服务端强制。','本地地理服务适配和fallback，真实外部IP国家服务归X03，不伪造已接入。'],
'E05':['当前含新资金元数据/福利表的MySQL类型/索引/事务/迁移/回滚评估和可审阅脚本。','有可用本地实例才真实迁移演练；没有就准确写未实测，SQLite模拟不写成已迁移，不本轮生产切换。'],
'J01':['最终双构建及API/collector必要测试、新92×10/两会员四角色/十玩法和全业务UI链。','源与构建hash、实际PID/DB/端口/run、命令退出和断言对象/资产状态关联；271子例不能代替全部。'],
'J02':['从部署包实际启动API/H5/Admin，验证同源API/媒体/JS/CSS、健康、冲突和身份保护。','仅自有进程启停、备份恢复/迁移回滚/重启重放，恢复后记录/资产一致；真实生产发布不执行。'],
'J03':['唯一FINAL与五专项UI/UX/CODE/I18N/ASSET报告、49任务/67/93/10矩阵、证据索引与依赖/未测/已知差异。','动态计数、代码/来源hash、部署迁移回滚和自有进程清理记录；旧ZIP/清单不冒当前交付。','所有本地子条件闭环才称本地自验交付；有剩余则保存精确续跑点，不造全完、不让审查员补开发。'],
'J04':['独立审查者复核自验交付；本实现代理仅准备可重跑材料，不修改independent_status/锁或签独立通过。'],
'X01':['仅登记有效原后台会话缺失对应的原版DOM/像素条件；不得尝试登录或获取会话，本地93功能继续。'],
'X02':['仅登记原图/素材真实远程刷新及确实缺失来源；存量核验、fallback、三服务发布和fixture采集继续。'],
'X03':['逐供应商登记支付/邮件短信/OAuth/归因/承运/地域服务真实外联条件，本地签名/回调/队列/失败/恢复适配继续。']}
assert set(details)=={t['id'] for t in data['tasks']},set(details)^{t['id'] for t in data['tasks']}
conditions=[];cards=['# 49父项完整实施与验收卡','','原acceptance/trace逐字保留；下列是补充测法，必须连同reference历史指导细节执行，不能替换原条件。部分通过只填子条件。']
for t in data['tasks']:
 scope='INDEPENDENT' if t['id']=='J04' else 'EXTERNAL' if t['id'].startswith('X') else 'LOCAL'
 cards += ['',f"## {t['id']} · {t['self_status_current']}",'',f"原验收：{t['acceptance']}",f"追溯：{t['trace']}",'',f"当前进展/剩余：{t.get('implementation_current') or t.get('next_action') or '尚未完整验证；必须依原条件实施。'}",'']
 for n,text in enumerate(details[t['id']],1):
  cid=t['id']+f'-C{n:02d}';cards.append(f'- `{cid}`：{text}')
  conditions.append({'id':cid,'parent':t['id'],'scope':scope,'condition':text,'status':('CODEX_ONLY' if scope=='INDEPENDENT' else 'EXTERNAL_PENDING' if scope=='EXTERNAL' else 'SELF_TEST_PASS' if t['id'] in ['S00','S01'] else 'TODO'),'baseline_partial_evidence':t.get('evidence_current',[]),'evidence_current':t.get('evidence_current',[]) if t['id'] in ['S00','S01'] else [],'command_current':t.get('command_current','') if t['id'] in ['S00','S01'] else '', 'exit_code_current':0 if t['id'] in ['S00','S01'] else None,'actual_current':t.get('actual_current','') if t['id'] in ['S00','S01'] else '', 'note':'TODO means this complete child acceptance is not yet signed; preserve/reuse verified subcases, do not restart already repaired work.'})
 cards += ['','实施入口：先用`rg`定位当前代码与原证据，依 `EXECUTION_GUIDE.md` 同一循环验证正常/失败/有效并发/幂等/回滚及必要浏览器。','父项签收：上述全部适用原条件及其历史细节有证据、必要失败为零，才SELF_TEST_PASS；结构检查或子例数量不算业务。']
write('TASK_WORKCARDS.md','\n'.join(cards));dump('CONDITIONS.json',{'note':'Additional measurable decomposition, not a reduced replacement of original acceptance. Any newly discovered applicable condition must be appended.','parents':49,'conditions':conditions})

issues=[
('ENV-01',['S01','R6-P1-05'],'PARTIAL','74旧入口222负向已过；tests/collector、固定旧账号/破坏清理/旧断言未全审。','src/api/lib/test-config.js; src/api/scripts; scripts/r13-guard-negative-tests.cjs'),
('GAME-01',['B01','R6-P1-02'],'OPEN','一番赏changeBox原版是箱号列表选择返回，当前实现误作奖品兑换并调用不存在接口。','src/h5/src/views/gameplay/YfsChangeBox.vue; local cached public changeBox chunk'),
('GAME-02',['B01'],'MITIGATED_NOT_COMPLETE','锁箱/队列/愿望卡/碰撞/批次列表/挑战人数共12端点原假成功现明确501，全部专用状态与规则仍需实现。','src/api/routes/blind_box.js'),
('GAME-03',['B01','D01'],'OPEN','源admin_boxes.type与运行type/box_type有冲突；逐盒追溯，不能补空盒凑玩法或把所有类型映射普通开奖。','assets/data/admin_boxes.json; source_goods.json; src/api/routes/box.js'),
('GAME-04',['B01'],'PARTIAL','福利房真实预约/参与/结算已测，但分配仅显式local_uniform_per_gift_v1模拟，原规则未核实，默认关闭。','src/api/lib/welfare-room.js'),
('GAME-05',['B01','B05'],'MITIGATED_NOT_COMPLETE','福利池原无状态参与已改501，前端改读真实pool且不再普通下单；资格/额度/奖励/结算未实现。','src/api/routes/welfare_pool.js; WelfarePoolDetail.vue'),
('GAME-06',['B01','B05'],'MITIGATED_NOT_COMPLETE','tower/welfare_pool play_type不再静默普通下单；爬塔独立进度/升降层/保底/排行等仍未闭环。','src/api/routes/order.js; gameplay/PtDetails.vue; routes/common.js'),
('GAME-07',['B01','B04','A01'],'OPEN','领主/擂台与排行榜统计/奖励链、币种/时区聚合尚未验证；不能以列表或数量证明规则。','routes/lord_record.js; ranking.js; rank.js; common.js'),
('MONEY-01',['B02','B05','L03'],'VERIFIED_SUBCASE','商城199 CNY×2的CNY/JPY、同号/变参/竞争/故障/恢复/刷新及CNY/JPY/KWD UI已过；保留修复。','lib/shop.js; r13-verify-shop.cjs'),
('MONEY-02',['B02','B05'],'OPEN','商品券/运费/取消/退款/发货收货/售后与支付回调对账仍不完整。','routes/pay.js; order-ext.js; shop.js'),
('MONEY-03',['B03','B04','B05'],'MITIGATED_NOT_COMPLETE','佣金累计/可提/冻结/结算语义未确认；明确拒绝误扣钱包，不等于佣金完成。','lib/withdrawal.js; views/Withdraw.vue'),
('MONEY-04',['B03','B05'],'PARTIAL','提现本人银行卡/两入口/冻结/拒绝退回/审核待外部打款已测；绑定解绑、外部打款、本地回调生命周期仍需补。','lib/withdrawal.js; admin-withdrawal.js'),
('MONEY-05',['B05','D02','L03'],'PARTIAL','新盲盒订单加入金额/币种/来源/汇率/舍入元数据并验证历史不重算；旧混合商城/盲盒/提现逐行判定迁移未做。','lib/box-order-contract.js; order-ext.js; SHOP_CONTRACT.md'),
('STATE-01',['B05','B06'],'MITIGATED_NOT_COMPLETE','旧盲盒取消不退款、无状态直接收货已禁止；真实允许取消/退款与实物履约完整契约仍须原依据。','routes/order-ext.js; lib/prize-actions.js'),
('ADMIN-01',['R6-P1-07','A01'],'PARTIAL','嵌套专用视图import退回空组件的空白缺陷已修；93页所有专用动作仍未实测完。','src/admin/src/router/index.js; registry/pages.js'),
('ADMIN-02',['A01','A02'],'OPEN','统计/权限树/地区风控/版本审计/投诉审批/富文本/标签/导入批量维护需真实工作流与角色。','src/admin/src/views; src/api/routes/admin.js; admin-crud.js'),
('UI-01',['V01','V02','V03','R6-P1-04'],'PARTIAL','67入口截图与已过几条UI链不能证明67全功能/视觉/UX；每页状态与原图测量仍欠。','H5_67.md; docs/evidence/r13-20261109-103231'),
('I18N-01',['E01','L01','L02','R6-P2-01'],'OPEN','约843种长英文同文候选需逐键例外/翻译/语义；H5/Admin/业务字段/错误三层、阿语RTL真实验证。','src/h5/src/locales; src/admin/src; locales-gap evidence'),
('ASSET-01',['D01','D02','R6-P1-03','C01','C02','C03'],'OPEN','500/53逐字段/来源/版本与全素材映射、三服务实际HTTP解码、collector本地完整故障/缓存/恢复未全闭环。','assets/data; src/collector; spec/assets/harvest.md'),
('EXTEND-01',['L03','L04','E02','E03','E04','E05'],'OPEN','国家币种/IANA活动日切、暗色五动画/PWA/多站点/MySQL准备与隔离演练未齐。','TASK_WORKCARDS.md; reference/BASE_EXECUTION_GUIDE_R7.md'),
('QUALITY-01',['Q01','Q02','Q03'],'PARTIAL','55单元/184语法/双构建不是全部质量；真实查询/索引/分页/依赖产物/性能同条件对比仍需完成。','syntax-current.json; api-unit-current.log; TASK_WORKCARDS.md'),
('SHIP-01',['J01','J02','J03'],'OPEN','最终全业务集成、部署包同源媒体/备份恢复/迁移回滚和唯一FINAL及专项报告未齐。','EXECUTION_GUIDE.md; FINAL_DELIVERY_REQUIREMENTS.md')]
dump('KNOWN_ISSUES.json',{'exhaustiveness':'All currently known open/partial/mitigated issues from this session; newly found issues must be appended, not hidden.','items':[{'id':i,'parents':parents,'state':state,'issue':text,'entry_points':entry,'evidence':relative(attempt/'shop-results.json') if state in ['PARTIAL','VERIFIED_SUBCASE','MITIGATED_NOT_COMPLETE'] else None} for i,parents,state,text,entry in issues]})
write('KNOWN_ISSUES.md','# 已知问题与未完成范围\n\n'+ '\n\n'.join(f"- **{i} / {state} / {','.join(parents)}**：{text}\n  入口：{entry}" for i,parents,state,text,entry in issues)+'\n\n父项完整条件以TASK_WORKCARDS和原acceptance为准，不能只修本表就宣称全部完成。')

write('README.md',f'''# R14 全范围实现与自验 loop 套件

这是下一轮实现交接包编号，不是新的Codex独立审查结论。工作目录 E:/逆向/1。Catpaw负责实现和自验，后续独立审查者负责验收。

当前49项：{dict(counts)}。45个本地父项中2个完整自验，43个仍未完整关闭；另X01/X02/X03三类外部条件、J04独立审查。自验不冒充独立通过。

## 开始顺序

1. CONSTRAINTS.md、VERIFIED_PROGRESS.md、KNOWN_ISSUES.md、REMAINING_TASK_IDS.json。
2. EXECUTION_GUIDE.md、TASKS.json、TASK_WORKCARDS.md、CONDITIONS.json。
3. H5_67.md、ADMIN_93.md、GAMEPLAY_10.md与PUBLIC_COMPARISON_SUBTASKS.json。
4. reference/ORIGINAL_FULL_SCOPE.md、BASE_EXECUTION_GUIDE_R7.md及R8至R12指导保留全部细节。历史README/AUDIT/VERIFIED只作旧基线；禁止执行其中远程步骤。
5. 使用LOOP.txt完整提示词；运行prepare_run.py建新一致性副本，再按run_regression.ps1本地执行已有修复回归，然后持续所有剩余原条件。

唯一当前台账：本目录TASKS.json和CONDITIONS.json。旧R13及其旧入口是冻结基线，不得让旧进度生成器覆盖当前事实。PACKAGE_BASELINE.json、TASK_BASELINE_LOCK.json不可改。

## 包里有什么

- 49父项逐项验收卡和子条件清单，43未闭环父项明确列出；额外问题不是新造父项。
- 批次0至7、隔离/端口/资金/状态/角色/证据/退出规则、精确续跑点及最终交付清单。
- 新run准备、已有回归运行、状态结构/冻结基线/完成门槛校验；工具不会自动把未完业务判通过。
- 原67/93/10、历史完整指导、公开商品介绍12子项、现有实际证据索引。

`python validate_package.py`只查结构与证据引用；`python validate_package.py --completion`另检查所有本地子条件及12公开页范围决议。二者都不证明产品正确。

ZIP包含文档和工具，不包含DB、.env、Cookie、密码或原素材；需在现有项目中使用。原运行库只作只读backup源，不能继续写旧证据。
''')
write('CONSTRAINTS.md','''# 最高执行约束

用户本轮指示优先。本文件约束优先于所有历史指导中的操作步骤；保留历史需求细节，禁止恢复历史远程流程。

1. 仅本地代码、存量非敏感产品证据、缓存、127.0.0.1 HTTP fixture和新合成账号。不得原站登录/探查/采集、访问第三方私人系统或真实外部联调。公开商品页仅作已保存需求比较，不跟随演示站/登录/下载/购买入口。
2. 不读取旧凭据文件（cj.txt/cj2/cj3等）、旧Cookie/签名、.env秘密或check-password等口令输出；不输出密码/令牌/验证码/密钥到命令、日志、截图、提示词。fixture密码随机在内存、bcrypt正常登录，不能复用源库账号。
3. 不处理验证码、平台验证或工具拦截，不换工具/代理/身份绕过。受限操作只停止对应动作、保存简短原因，继续独立本地项。
4. 原主库database/v6max.db、原图/快照/hash、所有旧evidence和已交付runtime均不可写。新run必须SQLite readonly backup一致性副本；不裸拷运行中主文件，不全表盲除100，不改原来源hash掩盖差异。
5. 固定服务完整profile登记API/H5/Admin三个端口；冲突换完整组，不能只递增单端口。禁止停止/接管未知用户PID，原3430和其他服务不因旧后台通知重启；启动后核实际PID/run/DB/端口/profile。fixture临时端口必须真实传给客户端。
6. 先核所有写入口保护，再执行业务。显式DB/API/run、实际受控服务证明、主库/路径别名/硬链接/profile拒绝。运行器不能重定向旧坏脚本后声称脚本已修。不得裸跑未审旧种子/清理/恢复脚本。
7. 原49 ID/acceptance/trace、67/93/10和独立状态不变；TASK_BASELINE_LOCK和PACKAGE_BASELINE不可修改。自验只写self字段/子例，J04留独立审查者；X01/X02/X03是三类，不把J04算第四类。
8. 同号同参仅一笔；同号变参拒绝，新ID新动作。金额按记录币种/最小单位和成交快照，资金/冻结/库存/订单/流水/幂等/元数据同事务。失败/竞争/重放/重启均查DB，不能凭HTTP200。
9. 当前501、明确拒绝、legacy_unverified是止损，不是功能完成。福利local_uniform_per_gift_v1只是显式本地模拟，默认关闭；不得猜原规则或静默拿普通开奖替代专用玩法。没有规则依据继续查本地原证据，保持PARTIAL，不捏造PASS。
10. 必要失败非零；不能warning/skip/删断言/把缺样本当通过。code200、文件存在、非空词条、静态token、断言计数和通用CRUD均不能替代业务/视觉/语义/性能。
11. 禁止大换框架/DB、付费服务或生产发布；公开页Java/17国/原生多端等宣传先作范围决议，不擅自替换本项目栈或把宣传当目标原版事实。
12. 每批更新真实非空evidence数组、实际命令/退出码/对象断言与CHECKPOINT。原33TODO不得丢；只完成子例不签父项，不要求独立审查者补开发。

固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。只阻塞对应原对照子项，本地93页业务继续。
''')
write('VERIFIED_PROGRESS.md',f'''# 当前事实与保留修复

本包继承的是实现代理自验结果，不是新的独立通过。原独立FAIL/各independent_status保持。最新本地集成 {relative(attempt/'shop-summary.json')}：{current['scoped_checks']}/0，含17个“未完玩法不假成功/不误扣款”的止损断言；这些不能计作玩法完成。

保留：商城199×2多币种/八币种、同号/变参/有效竞争/存储故障/重启重放与金额/付款状态；CNY/JPY/KWD真实浏览器；普通已付order_no开盒与原子购抽两契约、概率盒级版本、有限库存/重抽/仓库流转；普通购单/开奖丢响应与刷新；新盲盒成交金额/汇率快照、未知旧单不猜单位。

保留：两个提现入口统一、本人银行卡、CNY/JPY/KWD精度、不同ID争余额、全部关键存储回滚与重放；原提现套件30/30；后台拒绝退回/审计原子提交，通过状态3等待外部打款；佣金请求不会误扣钱包。钱包不是“余额再减冻结”：本次合同balance为可用桶、freeze_balance为已预留桶，不能二次冻结。

保留：四角色资源动作/实时会话撤销/脱敏/图片解码，商品后台浏览器增改删/上传/105条完整导出与只读按钮；嵌套专用视图改glob修空白、提现后台真实审核链。登录失败/在途按账户并有共享IP总保护，成功登录不耗尽失败额度。

福利房只有本地显式模拟政策下的真实奖品预约/参与/到期结算/故障/重启/浏览器通过，默认不开启；原分配规则未知不能称原版通过。十玩法中其余专用链仍大量未完，详KNOWN_ISSUES。原后台DOM/像素固定限制保持。

另有55/55 API单元、184文件语法0错、H5/Admin构建exit0、74入口222负向保护。均为各自范围，不代表全产品。旧67入口图不等于67页功能/视觉，76资源CRUD不等于93动作，321翻译不等于三语全译。

失败目录/退出1日志保留，包括监听身份、缺fixture资金、选择器/路由、专用页空白、启动超时、证明中转漏port等修复前记录；不得删改旧失败。新源码/产物hash在成功attempt/source-hashes-at-start.json，运行结束有未变化断言与清理记录。

后续若发现回归，复现后重开对应子条件，不为保留本段声明降低测试要求。
''')
write('EXECUTION_GUIDE.md','''# 持续执行流程与批次

目标是全部原本地可执行条件闭环，不能只跑现有271子例就交“全部完成”。每批内部都循环：取下一未完成原条件→读原要求与本地证据/已有实现→最小修复真实缺口→正常/失败/有效并发/幂等/回滚/必要浏览器→响应+DB+资产+库存+状态+UI断言→保存命令退出码/源码hash/实际对象→更新条件/父项/CHECKPOINT→继续。

## 批次0：唯一台账、新run与保护

读本包所有主文件和reference完整原要求；确认49/67/93/10与12公开页子项。prepare_run.py建新一致性副本并登记完整空闲端口组；绝不写SOURCE_REFERENCE中的旧DB。原源hash前后、目标初hash、SQLite integrity、工具/代码版本与端口登记记录。

先审脚本再运行；run_regression.ps1只执行本轮已审的自有服务harness，会正常创建新合成会员/四角色、真实核身份、自动清理自有进程。它不是全部任务执行器。扩查tests/collector/部署及未审旧工具，修硬编码/旧账户/删除/假退出等再逐个运行。结构校验不能证明业务通过。

## 批次1：剩余资金、商城、账号和数据

保留已修商城/提现/普通购抽与UI，不反复重造原反例。优先完成商品券/运费/售后/取消退款/实物履约、充值签名回调/幂等/对账本地fixture；真实外联另列X03。佣金必须有独立账本定义及冻结/可提/累计合同，不允许换个标签扣钱包。

金额例子必须保留：199 CNY×2，CNY=39800分，汇率20时JPY=7960日元；129 CNY盲盒JPY=2580。三位币种按正确精度。历史订单逐来源/版本做判定清单、dry-run/隔离备份/迁移/回滚，不能全表除100。新盲盒/提现元数据表必须加入迁移准备。

## 批次2：十玩法、仓库、运营

逐GAMEPLAY_10核原缓存chunk/DOM/net/配置，不拿R11旧列表49/49。先一番赏箱号选择和数据类型来源，再锁箱/队列、愿望卡/碰撞/累积保底、领主/擂台/爬塔/池/排行各独立状态。17个止损测试不是玩法PASS；501必须继续实现有证据的本地规则。未知规则保留未验证，继续可确认子项，不猜原版、不将本地未完改外部BLOCKED。

仓库同真实奖品ID保险柜/转赠/兑换/重抽/发货/收货与超过100分页；status5福利预约资产互斥。签到/VIP/积分/兑换码/红包/邀请/佣金正常/资格/次数/日切/竞争/回滚。福利模拟与原版规则独立列证据。

## 批次3：来源、素材、collector与后台

53盒/500奖品字段/图片/等级/运营关系、源type与运行box_type冲突、不可变原hash和新运行转换关联。素材全字段/字体音效/活动图/按钮/派生/占位与API/H5/Admin HTTP+MIME+解码+实体语义。collector只接127 fixture，完整discover/plan/dry/apply/verify、缓存双跑/恢复/损坏/重定向边界/限速错误/实际下载数。

93菜单逐条字段/过滤排序分页/允许动作/四角色/真实工作流。通用CRUD保留；嵌套专用页已修路由，仍逐页浏览器验证。统计对明细、版本/审计、地区风控、权限树、投诉/合作审批、协议富文本、标签看板、导入导出/批量/维护都要有DB结果。不能用“无需75个Vue”当省略75个功能的理由。

## 批次4：67页功能、原视觉与UX

每行原路由/当前视图/实体参数/来源、真实动作、正常空加载错误提交失效、网络/DB/截图结果。动态别名和返回路径真实操作。已有几条链只是子集。原图同实体/状态/390×844/DPR2/字体/locale比较，保存差图与DOM颜色/布局/金额/间距；缺原证据写限制，不造像素率。360/390/430与1280/1440、键盘焦点/label/触控目标/安全区/长文案/错误恢复与减弱动画。

## 批次5：全部语言/币种/时区与扩展

原五语+四扩展九语，H5/Admin/UI/业务字段/错误/格式化三层。逐键长英文候选分类允许同文/待译/误译，新增词必须同步九语。实际核心链切换及请求lang，阿语导航/图标/表格/弹窗/金额双向混排。术语/参数/复数/长文案要语义审校，不以非空键通过。

国家币种/汇率快照/历史报表、UTC/IANA跨日/DST/签到活动排名日切、本地年龄地区规则。暗色和五动画真实选择/持久化/降级结果；PWA安装更新离线壳缓存隐私边界；多站点隔离/自动语言/手动覆盖；MySQL新表类型/索引/迁移回滚，有可用本地实例才实测，没实例不能模拟成已迁移。

## 批次6：质量、真实性能和部署恢复

行为回归保护下局部收敛schema/鉴权/事务，不大换架构。必要静态/依赖/构建产物与SQL计划/索引/分页白名单实际执行。同设备/浏览器/fixture/网络和冷热缓存做前后比较，保存LCP/INP/CLS/请求数/全部包体含图片/API P95原始样本，INP要真实交互，缺样本失败。

从真实部署包启动三服务核同源API/媒体/JS/CSS、健康/冲突/真实身份、自有PID启停、备份恢复/迁移回滚/重启重放，核资产记录恢复。预览代理不是生产部署通过。只新隔离目标，未知PID不停止。

## 批次7：全范围复核与退出

逐原acceptance及历史细节核查CONDITIONS，发现新适用子条件必须追加，不能把分解表当原条件删减。每个PASS真实非空证据数组、实际命令/退出码/关键断言。父项全部适用条件关闭才SELF_TEST_PASS，不修改独立列。运行validate_package.py及--completion；它只检查台账/门槛，不能代业务。

所有本地子条件闭环后交唯一FINAL和原要求专项报告、矩阵、证据索引、差异/未测/外部三类及自有清理记录，称“本地自验交付，待Codex独立复审”。若上下文需续接，精确CHECKPOINT：父ID/子ID、当前源码、最后命令/真实退出、对象/证据、下一动作；不能假报全完或要求审查员补开发。
''')
write('FINAL_DELIVERY_REQUIREMENTS.md','''# 最后交付清单与真实完成门槛

- 唯一FINAL_DELIVERY_REPORT.md；旧根/旧包报告仅索引并保存历史，不覆盖独立审查原文。
- TASKS/CONDITIONS动态分类，49之和正确，原33TODO追溯完整；67 H5/93后台/10模块逐行证据与状态；12公开页子项逐个实现或有依据的范围决议。
- UI/UX/CODE/I18N/ASSET五专项报告、语言逐键例外/语义、视觉同状态差图、性能原始样本/前后条件及部署恢复记录。
- 来源/版本/代码/构建hash、机器证据索引（命令、cwd、环境非秘密项、run/PID/DB/端口、退出码、对象断言、截图）、所有失败记录保留。
- 迁移dry-run/备份/回滚（历史混合单位不盲改）；当前新交易元数据/福利表纳入SQLite/MySQL准备。
- 外部X01/X02/X03逐子条件、原因/已做本地替代/未测，不含真实外联；J04仅独立审查。固定原后台会话限制原文保留。
- 自有API/预览/浏览器/临时fixture服务PID停止记录；未知进程没有触碰。没有启动过用户服务就不声称替用户恢复。

退出前先判所有LOCAL子条件均实测PASS、公共比较SCOPE_REVIEW逐个有决议、无未解决本地FAIL/TODO/IN_PROGRESS，再交自验。父项夹有真实外部原条件时保持PARTIAL并精确列仅外部剩余，不能冒全父项PASS。结构校验成功不等于产品通过。
''')
write('CHECKPOINT.md',f'''# R14 起始续跑点

先读README指定顺序；当前台账是本目录TASKS/CONDITIONS，43本地父项未完整关闭，不能照搬旧45/0。

第一动作：prepare_run.py建立新run与完整端口组，然后run_regression.ps1验证已修子集/真实身份。SOURCE_REFERENCE中的{run.name}及所有旧evidence只读，不用旧ACTIVE_RUN进行写测试。

最新父项分类：{dict(counts)}。最近已验子集见VERIFIED_PROGRESS/EVIDENCE_INDEX；独立列/原锁未改。

随后按EXECUTION_GUIDE批次0至7继续。优先剩余商品履约/退款与佣金资金合同、旧金额分来源迁移、十玩法专用状态和一番赏箱号选择；后台嵌套视图修复后补所有专用工作流。每轮保存精确未完子条件和下一条命令，不只总结本批。

本文件后续更新格式：活动run/profile/DB与自有PID；最后父ID/子ID；正常与失败/竞争/回滚/浏览器实测结果；命令和退出码；证据路径；还未验证的具体条件；下一动作。正文不能被“本轮完成”覆盖。
''')
write('LOOP.txt','''进入 E:\逆向\1，执行 docs/catpaw-r14-package/ 的完整续跑套件。你是 Catpaw 实现和自验代理；后续 Codex 负责独立复审。本包编号 R14 不表示已有新独立通过。

先按 README 顺序读 CONSTRAINTS、VERIFIED_PROGRESS、KNOWN_ISSUES、EXECUTION_GUIDE、TASKS、TASK_WORKCARDS、CONDITIONS，再读67/93/10和reference完整历史指导、公开商品页12个补充子项。当前49父项是2完整自验、22部分、21待办，加J04与X01/X02/X03；43本地父项未完整关闭。原33TODO不能丢，不把已修子例重造一遍，也不能用271子例或222保护断言冒称全产品完成。

保持49原ID/acceptance/trace、67/93/10分母、independent_status、TASK_BASELINE_LOCK、PACKAGE_BASELINE。只更新本包self字段/子条件/证据与CHECKPOINT；旧包是冻结历史。J04不是第四类外部依赖。公开页宣传先范围比较，不能大换Java/框架/DB或默认做原生多端。

第一步运行prepare_run.py从只读SOURCE_REFERENCE用SQLite backup新建一致性隔离DB，核完整登记端口profile。端口冲突换完整组，所有客户端传真实端口；不得停止未知PID或重启原3430。所有旧runtime/原主库/原图/快照/hash和旧失败证据不可写。新合成会员/两有效主体/四角色，bcrypt正常登录，秘密只在内存。确认实际PID/run/DB/端口/profile后才写测试。

只用127.0.0.1。不得读取旧凭据/Cookie/cj文件/秘密或执行check-password输出，不原站登录探查采集，不第三方私人系统和真实外联，不处理验证码或规避工具限制。真实支付/邮件短信/OAuth/归因/承运/地域条件仅登记X03对应子项；本地签名回调/错误/恢复继续。固定保留“无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。”其余本地功能不随之BLOCKED。

执行循环：取下一未完成原条件→查原证据与当前实现→修真实缺口→执行正常/失败/有效并发/幂等/回滚/重启重放及必要真实浏览器→断言响应、DB、钱包/冻结、库存、订单/流水/状态与UI→保存实际命令/退出码/对象证据/源码hash→更新条件/台账/CHECKPOINT→继续下一条件和下一批，直到所有本地条件完成。不要只跑第一批或现有回归就结束。

保留当前修复：商城199 CNY×2扣39800分，JPY汇率20扣7960日元；同号同参一次、变参409，新ID可买；资金库存订单流水幂等元数据同事务；金额/UI/已付款状态和丢响应重试。提现两个入口本人银行卡/精度/冻结/故障恢复重放、原30项、后台拒绝退回含审计，通过状态3只是待外部打款；佣金不能误扣钱包。普通购单/开奖重试/快照及历史元数据保留，未知旧单legacy_unverified，禁止全表除100。

继续全部剩余：商品券/运费/售后/退款履约、佣金/账号运营；十玩法逐规则与状态，先一番赏箱号选择（不是兑换奖品）、锁箱队列/愿望碰撞保底、领主擂台爬塔/福利池/排行。当前501或拒绝只属止损，必须补有原依据的本地实现；福利local_uniform_per_gift_v1只是显式本地模拟，默认关闭，不能冒原版。未知规则继续本地原证据核对，子项保持未验证，其他本地项继续。

继续500奖品53盒逐值/等级/来源/版本、素材与三服务HTTP实际解码、collector全部本地fixture分支、93后台专用工作流/四角色、67页功能/状态/原视觉/UX、九语三层/英文候选逐键/阿语RTL、至少五币种/国家/IANA日切、暗色五动画/PWA/站点/MySQL准备、代码/真实性能同条件比较、部署备份恢复及最终全量联调。既有76资源CRUD/67入口截图/321翻译不代表这些全集通过；无需凑Vue文件数量。

不能用code200/文件存在/非空键/静态token/断言数量替代正确性；必要失败不能warning/skip/删断言/exit0，性能缺样本失败，缺原图不造像素率。每个SELF_TEST_PASS须全部适用原条件与历史细节闭环，证据为真实非空路径数组，命令/退出码/actual填本次真实值；部分仅签子例，不签父项。

每批运行validate_package.py检查结构与冻结基线；最后再--completion查本地条件/公开比较范围决议。校验器不证明产品通过。不要运行旧r13-progress去覆盖当前包。

会话上下文需续接则精确更新CHECKPOINT的未完ID/子条件/最后命令/退出码/下一动作和自有进程清理，然后下轮继续；不得造“所有任务完成”。全部本地闭环后才交唯一FINAL、五专项、49/67/93/10矩阵、TASKS/CONDITIONS、证据索引、已知差异/外部三类和进程清理记录，称“本地自验交付，待Codex独立复审”。不要让Codex补开发或代签独立列。
''')
write('TASK_MATRIX.md','# 当前父项矩阵\n\n| ID | 自验 | 独立基线 | 原acceptance |\n|---|---|---|---|\n'+'\n'.join('| '+' | '.join(str(t[k]).replace('|','/') for k in ['id','self_status_current','independent_status','acceptance'])+' |' for t in data['tasks']))
dump('EVIDENCE_INDEX.json',{'baseline_scope':current,'actual_files':[relative(attempt/name) for name in ['shop-results.json','shop-summary.json','shop-cleanup.json','source-hashes-at-start.json'] if (attempt/name).exists()]+[relative(run/name) for name in ['api-unit-current.log','syntax-current.json','expanded-guard-console.log','expanded-write-test-inventory.json','legacy-negative-guards-latest.json','gameplay-public-call-contracts.json']],'historical_first_run':'docs/evidence/r13-20261109-103231/IMPLEMENTATION_PROGRESS.md','note':'Local evidence references; ZIP intentionally excludes DBs/screenshots/secrets.'})
dump('IMMUTABLE_INPUTS.json',{name:hashlib.sha256((p/name).read_bytes()).hexdigest() for name in ['PACKAGE_BASELINE.json','TASK_BASELINE_LOCK.json','SOURCE_REFERENCE.json','H5_67.md','ADMIN_93.md','GAMEPLAY_10.md']})
print(json.dumps({'package':relative(p),'counts':dict(counts),'remaining_local':len(remaining),'conditions':len(conditions),'latest_scoped_checks':current['scoped_checks']},ensure_ascii=True))
