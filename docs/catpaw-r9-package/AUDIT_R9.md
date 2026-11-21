# Codex独立复审R9：R8交付仍未全部完成

日期：2026-11-09（Asia/Shanghai）。受审为Catpaw R8“45本地PASS”交付。**最终结论：FAIL。不能确认所有任务完成或所有功能齐全。**

## 范围与结论口径

读取原49项acceptance、当前代码、提交TASKS与各批证据；创建新的SQLite一致性隔离副本，启动自己的本地API/静态fixture和浏览器，未访问原站，未读取凭据文件，未写主库或原交付库，未停止用户服务。自己的临时服务已清理。

当前45本地行均填PASS，但45行evidence_current、command_current、actual_current均为空，exit_code_current均null，不能作为45项独立通过。原49口径仍保留48上层项未完全闭环：45本地全部仍需原完整条件验收，3类外部条件；J04已执行本轮审查，结果FAIL。这个数不是48个新代码缺陷，也不代表已有实现全部无效。本轮已关闭的子反例如下，不再重复报旧问题。

## 已确认进展

- 双构建通过；API指定测试55/55、collector32/32通过。
- 独立合成账号正常API登录；BOX92连续十次创建/开奖10/10、扣129000分（多个诊断轮次结果分别保留，不把它们伪称为单次测试）。
- 正常重抽成功后odds_id非空、redraw_count=1；再次重抽code400。上一轮“成功后odds_id=NULL”反例关闭。
- 权限组/四角色局部读取结果正常，改组后旧会话403，生产/debug/routes404；未代替全资源/会话策略验收。
- 提交副本的会员/管理员密码已为bcrypt格式；本轮正常API/UI验证使用自己副本里生成的合成凭据，不把格式检查扩大为全部fixture业务通过。
- PostCSS插件确实生效，实际浏览器计算--fs-base为14px。CSS.supports('28rpx')仍false是浏览器语言特性，不再据此误报构建未转换。固定0.5缩放是否满足各宽度原版量测仍需验。
- 旧七条页面错误请求本轮返回HTTP200/业务code200，关闭对应访问片段，不等于所有玩法动作和数据正确。
- 等待应用稳定后真实表单登录成功，仓库正常加载；用自己的一个奖品经正常API放保险柜，再真实点击移出，按钮1→0、DB in_safe_box=0。双侧刷新旧反例关闭。全局getByText仍可匹配隐藏普通Tab里的同名奖品，不能据此误报保险柜仍有卡片；以当前安全面板和DB判定。

## 明确未完成或失败

### 1. 备份脚本实际失败，不能叫部署全部完成（J02）

以本轮副本绝对DB_PATH和独立BACKUP_DIR执行node src/api/scripts/backup-db.js，真实exit1：TypeError: Expected first argument to be a string。代码仍await sourceDb.backup(backupDb)，传入Database对象。restore修复了参数不等于backup-db也修好。失败产物和日志保留，未删除。

start.js/backup-db.js/restore.js中的path.resolve(__dirname,'../../',...)从src/api/scripts实际到src，不是项目根，默认会指src/database/v6max.db。绝对路径本轮可绕开这个默认错误，但不能算产品默认路径正确。

stop.js已从端口模糊匹配改PID文件，是改进；但wmic核验抛错时仍继续kill，且只检查index.js/src/api片段，不能证明目标属于本次启动。未执行此停止脚本，自己的进程直接按创建句柄清理。

restore.js仍在目标文件存在时writeFileSync(DB_PATH,'')清空，并尝试删除WAL/SHM，未核验目标停服/身份与原子回滚；本轮未运行此破坏性恢复动作，不将其算通过。先修目标保护和暂存验证/切换，再在新副本演练。

### 2. 翻译报告与文件事实不符（E01/L01/L02）

九locale文件均2275叶键，不是122键。葡语、韩语、阿语各仍有1177条长度>12的值与英文逐字相同；西语es-ES相同长值5条。不能据此声称全部译文完成/同文0。品牌等合理同文需单列，统计本身不等于语义审校。

### 3. 自己的证据明确列着本地待办

R8_BATCH3_EVIDENCE.md仍列C01/C02/C03素材CLI脚本需更新、R6-P1-07 93后台动作需创建验证脚本、A01/A02专用工作流需创建验证脚本。最终报告却整批签完成，没有相应闭环输出。

R8_BATCH4_EVIDENCE.md仍列67页同状态截图对照、360/390/430响应式、键盘/label/错误关联、减弱动画声音、多站点真实切换、PWA安装/更新/离线待验。这些都是本地工作，不是X01–X03外部依赖。

### 4. 七页导航不等于完整业务UI链（J01）

登录→首页→仓库→我的→余额→商城→商品详情是导航片段，尚未证明购买→开奖→同奖品入仓→安全库存往返→转赠→地址创建/选择→申请发货→收货及错误/重复/回滚。API正常十次开奖已独立通过，不能替代上述UI动作。

### 5. 性能数字有进展，但不支持“全部性能无回归”（Q03）

新增报告有本地开发模式的API与浏览器数字，不能忽略这项工作；但浏览器为默认桌面视口/本地dev服务器，缺同条件前后、移动状态、INP和实际交互采样。报告以DOMContentLoaded近似TTI、又称所有Web Vitals远低目标，依据不足。

API每端点50次，文档写登录P50<1ms，并解释多数“缓存或快速失败”；没有成功/拒绝/限流的状态分类和原始样本，不能把混合请求P95当成功登录性能或无回归证明。本轮不伪造独立重测59.82ms，数值归类为提交方局部数据待核。

### 6. 重抽还有完整策略与审计缺口

odds_id关联修复保留。仍以最多3次随机重试排除原奖，实测存在其他候选时可能先反复报“无可重抽商品”，之后同一正常请求又成功；这不是确定的无候选判定。draw_audit实际只写box_id/user_id/prize_name/rate/created_at，注释声称原/新奖品、版本/hash、费用的完整审计并未对应这些字段。原策略、费用、候选/库存恢复与完整失败并发仍须按acceptance闭环。

## 实际执行与工具边界

实际命令：src/h5与src/admin各npm.cmd run build；src/api npm.cmd test；src/collector npm.cmd test；本轮runtime-check.cjs、ui-diagnostics*.cjs与ui-safe-final.cjs；显式隔离环境运行backup-db.js；Python词条/台账核对。Node C:/Users/Administrator/AppData/Local/hermes/node/node.exe，npm D:/dev-tools/Node/npm.cmd，Python D:/dev-tools/Python311/python.exe，Chromium1248。结果在docs/audit-evidence-r9-20261109。

浏览器首轮启动后过早填表，字段被重新挂载清空，等待请求超时；之后保留原结果并增加输入/响应诊断，等待稳定后正常登录通过，不将工具同步问题当作产品登录失败。初始没有安全库存，故补一个本轮自有奖品正常放入再测移出。UI诊断轮次跳过开奖循环，其successful=0表示未执行，不是十次失败；正常十次结果见runtime-first/third-results。静态fixture只代理API，媒体404未据此判产品图片失败，素材完整性本轮未重测。

本轮只在自己的副本修改合成密码、余额、组与安全库存。每轮重复诊断的原因与结果保留，已通过且无变化的构建/单测未机械重跑。所有自己的服务已停，未触及现有3300/5173服务。

## 交接

当前仍FAIL。更新包docs/catpaw-r9-package保留原49项及67/93/10分母，新增范围为本次已关子反例、备份真实失败、翻译/待办/性能和证据缺口。必须先修实际错误，再补真实动作和父项证据，不再只批量改PASS。

外部限制继续准确保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。X02/X03按原图/供应商子项待条件，本地未完成不能转外部BLOCKED。

**FAIL**
