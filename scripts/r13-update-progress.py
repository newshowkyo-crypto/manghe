from pathlib import Path
from collections import Counter
import json,hashlib,datetime,shutil
r=Path(__file__).resolve().parents[1];p=r/'docs/catpaw-r13-package'
active=json.loads((p/'ACTIVE_RUN.json').read_text('utf8'));out=r/'docs/evidence'/active['run_id']
original=json.loads((out/'before-TASKS.json').read_text('utf8'));data=json.loads((p/'TASKS.json').read_text('utf8'))
baseline={t['id']:t for t in original['tasks']}
assert len(data['tasks'])==49 and {t['id'] for t in data['tasks']}==set(baseline)
assert (p/'TASK_BASELINE_LOCK.json').read_bytes()==(out/'before-TASK_BASELINE_LOCK.json').read_bytes()
for task in data['tasks']:
 assert all(task.get(key)==baseline[task['id']].get(key) for key in ['acceptance','trace','independent_status'])
ref=lambda f:f.relative_to(r).as_posix()
success=[]
for attempt in sorted(out.glob('shop-attempt-*')):
 summary=attempt/'shop-summary.json'
 if summary.exists():
  result=json.loads(summary.read_text('utf8'))
  if result.get('failed')==0 and result.get('completed'):success.append(attempt)
assert success,'No complete successful integration in the active run'
attempt=success[-1];results=json.loads((attempt/'shop-results.json').read_text('utf8'));names={c['name'] for c in results if c['pass']}
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
for name in ['TASKS.json','TASK_MATRIX.md','CHECKPOINT.md']:
 dest=out/('before-progress-'+stamp+'-'+name)
 if not dest.exists():shutil.copy2(p/name,dest)
flags=[('R13_GUARDS','write preflight binds actual owned service PID/run/DB'),('R13_OPEN','atomic open replay survives actual service restart'),('R13_ROOMS','welfare persisted settlement replay after process restart'),('R13_WITHDRAWAL_ALIASES','withdrawal restart replay retains immutable currency contract'),('R13_PRIZE','BOX92 ten-draw paid order'),('R13_ADMIN','normal admin login role superadmin'),('R13_WITHDRAWAL','withdrawal complete corrected regression'),('R13_BROWSER','browser real purchase CNY'),('R13_ROOMS_BROWSER','welfare actual browser workflow no uncaught exceptions'),('R13_ADMIN_BROWSER','admin CRUD UI has no uncaught exceptions'),('R13_WITHDRAWAL_BROWSER','withdrawal H5 and admin browser no uncaught exceptions'),('R13_LOGIN','successful logins do not exhaust shared-IP failure limit')]
flags += [('R13_DRAW_BROWSER','ordinary draw browser no uncaught exceptions'),('R13_GAME_TRUTH','unfinished gameplay no fake success or asset writes lock_box')]
command="PowerShell: $a=Get-Content docs/catpaw-r13-package/ACTIVE_RUN.json -Raw | ConvertFrom-Json; $env:DB_PATH=$a.database; $env:RUN_ID=$a.run_id; $env:TEST_API_URL='http://127.0.0.1:3440'; "+'; '.join(f"$env:{key}='1'" for key,name in flags if name in names)+"; & C:/Users/Administrator/AppData/Local/hermes/node/node.exe src/api/scripts/r13-verify-shop.cjs"
common=[ref(attempt/n) for n in ['shop-results.json','shop-summary.json','shop-cleanup.json']]
updates={
'R6-P1-05':'62历史测试脚本及9个额外旧工具加入先行保护，两个旧隔离运行器改用自有服务harness；扩查74脚本222次缺配置/主库/相对路径均非零。实际PID/run/DB/端口/profile、错误证明、别名/硬链接、占用前置拒绝已实测。未审完所有历史业务断言与固定旧账号/危险清理，保护清点仍需扩至tests/collector，保持PARTIAL。',
'B01':'共享open两种契约、资金/开奖/库存/幂等事务与CNY/JPY实际浏览器丢响应重试/刷新均通过。福利房预约/参与/结算链通过，但仅显式本地模拟分配规则，默认不开启，未证明原版。12个假成功专用端点改为明确501，资格缺失不静默下普通单；这只是止损不是玩法完成。一番赏箱号选择、队列/锁箱、配对/保底、领主/擂台/爬塔/池/排行专用链未闭环。',
'D02':'新盲盒订单增加同事务币种/源金额/汇率快照与舍入规则，列表/详情按记录返回，调汇率不改历史；未知旧订单显式legacy_unverified。尚未完成全原快照/转换来源/已知组/各玩法全部关联验收，保持PARTIAL。',
'B03':'新增本人银行卡脱敏查询与提现归属检查；会员改密撤销仍有上轮证据。完整绑卡/解绑/佣金/认证/隐私等账号动作仍未全验，保持PARTIAL。',
'B05':'原提现30项故障/恢复/重放/D-3保持通过；member/withdrawal与order/withdraw共用事务、本人银行卡、CNY/JPY/KWD精度、同号跨入口/两进程重放、不同ID抢余额、4存储故障和重启重放已测。拒绝佣金误扣钱包；冻结按可用余额移入冻结桶。管理员拒绝退回同事务含审计；通过为状态3待外部打款。佣金真实账本、旧数据迁移及其他资金入口仍需补，保持PARTIAL。',
'R6-P1-06':'四角色权限/会话撤销保留；提现review专用动作授权和拒绝无金融变更已测，通用CRUD不可改提现单。全93后台专用动作矩阵尚未全覆盖。',
'R6-P2-03':'实际生产实例不暴露诊断元数据、所有本轮写脚本保护与图片解码权限保留；登录限制修为实际失败/在途请求按账户限制并有共享IP总失败限制，不再把成功登录耗尽5次。完整凭据默认值、所有端点与上传边界还需清查。',
'R6-P1-02':'原版缓存开盒order_no契约已补，商城/仓库动作适配保留；修box/list忽略box_type与a_type，以及详情概率版本跨盒混用。原版支付确认/队列/福利池GET等更多方法和参数适配未齐。',
'R6-P1-07':'通用商品工作流与提现专用审核实际浏览器通过；修复嵌套专用视图动态import失败后空白，改显式glob映射，不能以构建或通用CRUD证明这些专用页。93全部菜单、业务、过滤/角色/浏览器仍未全覆盖。',
'A01':'新增提现专用review权限、拒绝退回/审批待外部支付、资金流水与审计同事务，历史未确认金额拒绝审核；原统计/版本/地区风控/投诉/富文本等其余专用工作流仍未齐。',
'L03':'8币种商品、JPY/KWD提现与后台、CNY/JPY普通购单/开奖浏览器通过；新盲盒订单同事务保存币种/源金额/汇率/舍入，调汇率不改历史，未知旧值不猜单位。全入口国家绑定、佣金、旧数据迁移/报表仍未齐。',
'V01':'新增普通盲盒两币种快照/购单/开奖重试、福利房及钱包提现/后台审核真实浏览器链；商城与67入口证据保留。尚不是67页全功能、视觉或原版像素签收。',
'V02':'商城、福利房、提现的丢响应同号重试、加载/失败和多视口子例已测。全67页状态、输入、键盘与可访问性尚未齐。',
'Q01':'共享商城、奖品动作、开盒和提现事务逻辑减少平行实现；其余重复/统一schema与全规则审查未齐。',
'J01':'本轮双构建、多个真实双进程/浏览器子集执行，结果路径见证据。最终全业务/十玩法/全专项未齐，不能将脚本检查数当总验收。'
}
for task in data['tasks']:
 if task['id'] in updates:
  text=updates[task['id']];task.update(self_status_current='PARTIAL',self_status='PARTIAL',implementation_current=text,actual_current=text,next_action=text,command_current=command,exit_code_current=0,evidence_current=list(dict.fromkeys(task.get('evidence_current',[])+common)))
  history=task.setdefault('command_history_current',[])
  if not any(row.get('evidence')==common[1] for row in history):history.append({'command':command,'exit_code':0,'evidence':common[1],'scope':'Partial examples only'})
 if task['id']=='S01':
  task.update(command_current=command,exit_code_current=0,actual_current=f"Active consistent run {out.name}; {len(results)} scoped integration checks, all pass; no original main DB or unknown process writes.",evidence_current=list(dict.fromkeys(task['evidence_current']+[ref(out/'bootstrap.json')]+common)))
counts=Counter(t['self_status_current'] for t in data['tasks'])
progress={'run_id':out.name,'status':'IN_PROGRESS_NOT_FINAL_DELIVERY','counts':dict(counts),'local_parents_not_closed':sum(counts[x] for x in ['PARTIAL','TODO','IN_PROGRESS','FAIL','STATIC_VERIFIED']),'last_successful_integration':ref(attempt/'shop-summary.json'),'scoped_checks':len(results),'actual_command':command,'independent_fields_unchanged':True,'lock_bytes_unchanged':True,'note':'Scoped self-test examples are not original acceptance closure.'}
full=[item for item in success if any(c['name']=='withdrawal H5 and admin browser no uncaught exceptions' for c in json.loads((item/'shop-results.json').read_text('utf8')))]
progress['last_full_scoped_browser_integration']=ref(full[-1]/'shop-summary.json') if full else None
data['summary']['current_implementation']=progress
(p/'TASKS.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
lines=['# R13 执行期当前台账','','原49条件/trace/独立状态与锁保持；PARTIAL不表示整个父项完成。','','| ID | 当前自验 | 独立基线 | 原acceptance | 本轮进展与剩余 |','|---|---|---|---|---|']
for task in data['tasks']:lines.append('| '+' | '.join(str(x).replace('|','/') for x in [task['id'],task['self_status_current'],task['independent_status'],task['acceptance'],task.get('implementation_current') or task.get('next_action','')])+' |')
(p/'TASK_MATRIX.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
unfinished=[t['id'] for t in data['tasks'] if t['self_status_current'] not in ['SELF_TEST_PASS','CODEX_ONLY','BLOCKED','DEPENDENCY_REVIEW']]
checkpoint=f'''# R13 当前续跑点（执行中，非最终交付）

当前run-id：{out.name}；新一致性隔离库：{ref(out/'runtime.db')}；r13完整固定端口组API/H5/Admin=3440/5513/5514。源run r13-20261109-103231保持原样，3430未知用户服务不停止。

最新成功子集：{ref(attempt/'shop-summary.json')}，{len(results)} checks/0 failures。清理：{ref(attempt/'shop-cleanup.json')}。实际命令：

```powershell
{command.removeprefix('PowerShell: ')}
```

原49项动态分类：{json.dumps(dict(counts),ensure_ascii=False)}。仅S00/S01完整自验签收；{progress['local_parents_not_closed']}个本地父项未完整关闭。未改independent_status、acceptance、trace或TASK_BASELINE_LOCK。X01/X02/X03是3类外部条件；J04不是第四类。

本轮新增：64脚本192负向保护；实际PID/DB/run证明和端口先于写入；修Express5监听失败仍输出成功身份。共享open两种契约、事务和JPY重放；box/list真实类型过滤和盒级版本。福利房真实预约/参与/结算及浏览器链，但分配算法只有显式本地模拟，默认不开启；不称原版已验。提现两入口统一、银行归属、精度/竞争/故障/重放；后台审核拒绝退回与审计原子提交，通过=待外部打款；佣金请求不得误扣余额。登录成功不再耗尽共享IP失败限额。

当前精确未完成父项：{', '.join(unfinished)}。逐项剩余见TASKS/矩阵，不能将本段进展扩大为它们全部通过。

立即下一动作：先检查最新集成是否同时包含提现H5/Admin浏览器与login负向例，若有失败则修实际问题保留失败目录。随后继续B01：缓存原版AST契约在gameplay-public-call-contracts.json。一番赏changeBox原是箱号选择/事件返回，当前UI却指向不存在的order/exchange，须修；lock/unlock/队列/碰撞等仍有假成功存根；福利池与爬塔不得用普通下单冒称原规则。type与box_type源数据冲突尚需逐盒来源核对。并行含义不指另开代理，本会话继续顺序实施。

R6-P1-05：74历史入口222负向保护通过；补9工具和两个旧运行器，旧进度脚本也禁止重写run-1证据。仍须扩扫tests/collector和更广的旧工具，并审历史断言/初始化固定账号/清理操作，未逐业务通过的旧脚本不裸跑；禁止check-password等旧凭据输出。

其余本地工作完整保留：93后台全部专用动作、67页功能状态/视觉UX、九语三层/RTL（约843种长英文候选仍需语义审校）、国家/币种/历史金额迁移和报表、UTC/IANA/活动日切、PWA/暗色/动画/多站点/MySQL准备、素材字段与三服务HTTP解码、真实性能比较/部署恢复及最后集成交付。原33TODO没有删减，推进只转PARTIAL。

历史失败已保留；一个旧负向报告曾被覆盖，确切首轮控制台189/3摘要保存在legacy-negative-first-console-summary.json，未伪造丢失明细。后续每次结果用唯一attempt/时间戳。

无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。没有生成全完成FINAL；初始ZIP/MANIFEST仍是原交接快照，不是当前完成包。下一会话继续所有本地项，不能要求独立审查者补开发。
'''
(p/'CHECKPOINT.md').write_text(checkpoint,encoding='utf8')
entry=f'''# 当前 R13 执行入口（未完成）

活动续跑点：[CHECKPOINT](catpaw-r13-package/CHECKPOINT.md)。当前{counts['SELF_TEST_PASS']}父项自验完成、{counts['PARTIAL']}部分、{counts['TODO']}待办，另J04及3类外部条件；尚有{progress['local_parents_not_closed']}个本地父项未全闭环。原独立结论未改。

先读当前TASKS与矩阵，再按GUIDE批次0至7继续全部原条件。新的实际结果在{ref(out)}，最新成功子集是{ref(attempt/'shop-summary.json')}。自验检查数不替代49/67/93/10原分母。福利分配只有显式本地模拟规则，不是原版规则通过；佣金账本未知不得误扣余额。原主库/图/快照/旧证据与未知用户PID保持保护。

公开页补充对比及12个子项仍在catpaw-r13-package/PUBLIC_LISTING_GAP_REVIEW.md和PUBLIC_COMPARISON_SUBTASKS.json，继续挂原父项。本轮不是独立验收报告或全完成交付。
'''
for ext in ['md','txt']:(r/f'docs/CATPAW_LOOP_PROMPT.{ext}').write_text(entry,encoding='utf8')
(out/('progress-'+stamp+'.json')).write_text(json.dumps(progress,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
hashes={}
for base in ['src/api/lib','src/api/routes','src/api/middleware','src/api/scripts','src/h5/src','src/admin/src','scripts']:
 for file in (r/base).rglob('*'):
  if file.is_file() and file.suffix in ['.js','.cjs','.mjs','.vue','.py','.json'] and 'node_modules' not in file.parts:hashes[ref(file)]=hashlib.sha256(file.read_bytes()).hexdigest()
(out/('code-hashes-'+stamp+'.json')).write_text(json.dumps(hashes,indent=2)+'\n',encoding='utf8')
print(json.dumps(progress,ensure_ascii=True))
