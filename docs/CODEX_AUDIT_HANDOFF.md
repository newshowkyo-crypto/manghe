# V6MAX 复刻工程 —— Codex 审查与验收交接文档

> 本文件给 Codex 使用。Codex 的职责是：**审查、验证、列出缺陷、给出验收结论**，默认不负责大规模开发。
>
> **原版对照基准必须读取：** `E:\逆向\1\docs\ORIGINAL_REFERENCE.md`。没有它，不得进行高相似度验收。
> 项目目录：`E:\逆向\1`
> 目标：高相似度复刻 V6MAX 国际版盲盒系统。

---

## 1. Codex 开始前必须读取的文件

按顺序读取：

```text
E:\逆向\1\docs\CONTEXT.md
E:\逆向\1\docs\PROGRESS.md
E:\逆向\1\docs\ARCHITECTURE.md
E:\逆向\1\docs\PLAN_FULL.md
E:\逆向\1\spec\design\tokens.md
E:\逆向\1\spec\api\h5_real_endpoints.md
E:\逆向\1\spec\backend\admin_menu.md
E:\逆向\1\spec\frontend\h5_pages.md
E:\逆向\1\spec\assets\harvest.md
```

同时检查实际目录，不得只相信文档：

```text
E:\逆向\1\src\api
E:\逆向\1\src\h5
E:\逆向\1\src\admin
E:\逆向\1\database
E:\逆向\1\assets
E:\逆向\1\src\probe\out\h5
```

**原则：文档是上下文，代码和命令实际输出才是验收证据。**

---

## 2. 已确认的目标站事实

### 前台

- uni-app 编译到 H5
- Vue 3 + Vite
- uView Plus 视觉/组件体系，不是纯 Vant
- mescroll + renderjs
- vue-i18n
- 5 种语言：`zh-CN / zh-TW / en-US / es-419 / ja-JP`
- 67 个前台页面 chunk
- 目标站真实调用端点约 117 个
- 设计稿基准 750，使用 rpx
- 主色 `#FFA933`
- 辅色 `#B2A8FF / #A478FF / #874CFF`
- 页面底色 `#EAEEFF`
- 卡片底色 `rgba(245,247,255,.8)`
- 字体 `Microsoft YaHei`

### 后台

- layui/PHP 风格后台
- 1 个首页 + 92 个子页面，共 93 个后台页面
- 后台菜单来源：`E:\逆向\github\v6max-probe\admin_menu.json`
- 当前有效后台会话可能已过期，不能伪造后台真实页面验收

### 概率模型

```text
odds_group
  └── odds_item（等级条目，全局唯一 id）
        └── blind_box_goods（具体奖品，通过 odds_id / goods_level 关联）
```

必须遵守：

1. `odds.id` 是全局唯一，不可按盲盒重复建立同一等级行。
2. `odds_item.rate` 是等级总权重。
3. 同等级的具体奖品在等级内均分权重。
4. 一番赏类 `rate_sum` 可以不是 100，不能强行认为所有原始快照都已经是百分比。
5. 抽奖流程必须是“等级加权 → 等级内奖品选择”。
6. 每次抽奖必须保留概率版本和审计信息。

---

## 3. 当前状态（以实际代码为准）

### 已完成或已有实现

- Node.js + Express + SQLite 后端骨架
- Vue 3 + Vite H5 前台
- Vue 3 + Vite + Element Plus 管理后台
- 数据库 schema 与迁移脚本
- 真实素材采集与本地化
- 真实盲盒、奖品、商城、广告、协议、前端按钮、爬塔、福利池等数据导入
- 5 语言 i18n 词表
- H5 设计令牌
- H5 67 页探查产物
- H5 页面已扩展到当前进度文档记录的数量
- 后台 93 页注册表 + 通用 CRUD 架构
- 概率快照 SHA-256 校验
- 登录、盲盒、下单、开盒、余额、资金日志、幂等性流程
- `scripts/e2e-draw.js` 端到端抽奖验证脚本

### 必须现场核实的状态

Codex 不得直接复述以上数量，必须重新运行命令验证：

```bash
cd E:/逆向/1/src/h5 && npm run build
cd E:/逆向/1/src/admin && npm run build
cd E:/逆向/1/src/api && node scripts/e2e-draw.js 92 10
```

同时验证：

```bash
curl http://localhost:3000/health
curl "http://localhost:3000/api/box/list?box_type=all&limit=10"
```

如果服务没有运行，可以启动；但不得修改数据库业务数据来“制造通过结果”。

---

## 4. Codex 审查范围

### A. 架构审查

- 前台、后台、API、数据库是否分层
- 业务逻辑是否错误地写死在 Vue 页面
- CRUD 是否由注册表驱动
- 数据库路径是否统一到：
  `E:\逆向\1\database\v6max.db`
- 是否存在 `src/database/v6max.db` 被误用
- 是否存在重复 schema、重复模型、重复 API
- 是否存在脚本覆盖素材映射或覆盖数据库的危险行为

### B. 概率与抽奖审查（最高优先级）

检查：

- `odds_item` 是否存在且结构正确
- `blind_box_goods.odds_id` 是否存在且正确
- 抽奖是否过滤 `rate <= 0`
- 是否按生效概率版本工作
- 是否误把多个概率版本叠加
- 是否误把共享概率组复制成多个等级主键
- 是否保存 `snapshot_hash` / `version_id`
- 是否存在 rate_sum 翻倍、概率重复计算、等级行被当奖品重复抽取
- 运行至少 1000 次模拟，检查分布和理论值的偏差

### C. 数据审查

检查：

- 500 条源站奖品是否全部存在或有明确缺失原因
- `goods_image` / `image` / `lottery_bg` 是否是可用本地路径
- 数据库中是否残留不应直接访问的远程 URL
- 本地图片是否真实存在
- 403 私有桶是否使用了占位图而不是悬空远程 URL
- 运营数据是否与源数据字段对应

### D. H5 审查

- 页面是否都有真实路由
- 是否还有占位页、空白页、假的 API 调用
- i18n 是否真的接入，而不是只复制 JSON
- 是否存在硬编码中文/英文
- 设计令牌是否被真实页面使用
- 390×844 截图是否布局正常
- 页面是否有加载、空态、错误态、登录态
- 玩法页是否真的接后端，而不是展示静态假数据

### E. 后台审查

- 注册表是否真的覆盖 93 页
- 动态路由是否 93 条
- 每个 CRUD 页面是否有字段、列表、表单、分页、保存、删除
- API 是否存在对应资源路由
- 专用页面是否有真实数据接口
- 没有后台真实会话时，必须明确标记“无法对目标后台像素验收”，不得伪造通过

### F. 安全与工程质量

- 密钥、cookie、PHPSESSID、真实支付密钥不得提交或输出
- `.env` 不得进入 git
- SQL 是否参数化
- 文件上传是否限制类型/大小
- 管理员接口是否有权限检查
- 余额扣减是否事务化
- request_id 是否幂等
- 并发抽奖是否会重复扣款或越权
- 错误是否被静默吞掉

---

## 5. Codex 验收输出格式

Codex 必须输出一份文件：

```text
E:\逆向\1\docs\CODEX_AUDIT_REPORT.md
```

报告必须包含：

```markdown
# Codex 审查报告

## 1. 审查时间与环境
- 命令
- Node/npm/Python 版本
- 数据库路径

## 2. 实际运行结果
| 命令 | 实际输出摘要 | PASS/FAIL |

## 3. 架构问题
| 严重级别 | 文件 | 问题 | 证据 | 建议 |

## 4. 概率/抽奖问题
| 项 | 结果 | 证据 |

## 5. H5 页面覆盖
| 页面/模块 | 路由存在 | 构建 | API | UI状态 | 结论 |

## 6. 后台页面覆盖
| 模块 | 注册数 | 路由数 | CRUD | 专用页 | 结论 |

## 7. 素材完整性
- 映射数
- 本地文件数
- 悬空路径数
- 403 占位数

## 8. 安全问题

## 9. 必须修复清单
按 P0/P1/P2 排序。

## 10. 验收结论
- PASS / CONDITIONAL PASS / FAIL
- 当前相似度判断必须分为：数据、视觉、交互、后台、工程五项
```

**Codex 不得把“构建成功”写成“复刻完成”。**

---

## 6. Codex 工作边界

默认只审查，不大规模修改代码。

允许：

- 运行构建、测试、静态扫描
- 读取代码、数据库、截图、JSON
- 生成审查报告
- 如发现阻断验收的低风险问题，可提出精确修复建议

未经用户明确授权，不要：

- 删除数据库
- 删除素材
- 修改源站采集证据
- 重建概率数据
- 改变概率模型
- 改动用户余额/订单
- 改支付逻辑
- 提交真实凭据
- 猜测后台登录凭据

---

## 7. 结论分级标准

### PASS
- 构建全部通过
- 核心 API 和抽奖流程通过
- 概率模型没有结构性错误
- 没有 P0/P1 阻断问题
- 报告中的数量都有命令证据

### CONDITIONAL PASS
- 核心流程通过
- 存在页面、后台、视觉或数据覆盖缺口
- 缺口已明确列出，不影响当前核心链路

### FAIL
- 构建失败
- API 无法启动
- 抽奖概率错误或可被 0 权重行污染
- 余额/订单/幂等性错误
- 存在严重安全问题
- 报告无法给出真实证据

---

## 8. 给 Codex 的执行要求

> 你现在是 V6MAX 复刻项目的独立审查员，不是聊天助手。读取本文件和项目文档后，必须先执行基线检查，再做审查。所有结论必须绑定到实际命令输出、代码行、数据库查询或截图。禁止凭感觉说“应该完成”。审查结束后，把完整报告写入 `docs/CODEX_AUDIT_REPORT.md`，并在最终回复中只报告真实结果、阻断项和验收等级。

---

## 9. 给 Catpaw 的关系

- Codex：审查、验收、发现缺陷、复核 Catpaw 的实现
- Catpaw：按 `docs/ARCHITECTURE.md`、`docs/PROGRESS.md`、Codex 报告修复和完善
- Catpaw 每完成一批任务，必须重新让 Codex 审查
- Codex 报告是下一轮 Catpaw 的输入，不允许只口头转述

推荐循环：

```text
Catpaw 实现一批
  → npm build / API / E2E
  → Codex 审查
  → CODEX_AUDIT_REPORT.md
  → Catpaw 读取报告并修复
  → Codex 复验
```

---

## 10. 已知不可直接宣称完成的事项

- 后台 93 页的目标站像素级对照：后台有效会话过期前无法完成真实 DOM 对照
- 开盒动画逐帧一致性：需要录屏/逐帧采集，不能仅凭静态截图宣称完成
- 403 私有桶原图：不能声称已恢复，只能使用占位或可访问替代图
- 所有 67 页完全相同：必须逐页构建、截图和交互验证后才能宣称
- “高相似度”必须拆成数据/视觉/交互/后台/工程五项分别评分

---

**文档版本：Codex Handoff v1.0**

最后更新：由主规划代理根据项目实际文件和已完成任务生成。

不要将本文件中的密码、cookie 或私有凭据复制到外部系统。

---

## 11. Codex 审查提示词（可直接复制）

```text
你现在接手 E:\逆向\1 目录中的 V6MAX 国际版盲盒复刻工程，担任独立审查员和验收员。

先读：
- E:\逆向\1\docs\CODEX_AUDIT_HANDOFF.md
- E:\逆向\1\docs\CONTEXT.md
- E:\逆向\1\docs\PROGRESS.md
- E:\逆向\1\docs\ARCHITECTURE.md
- E:\逆向\1\docs\PLAN_FULL.md
- E:\逆向\1\docs\ORIGINAL_REFERENCE.md（原版对照基准，必须读取）
- E:\逆向\1\spec\design\tokens.md
- E:\逆向\1\spec\api\h5_real_endpoints.md
- E:\逆向\1\spec\backend\admin_menu.md
- E:\逆向\1\spec\frontend\h5_pages.md

你必须：
1. 检查真实目录、真实代码、真实 SQLite 数据，不得只相信进度文档。
2. 运行 H5 build、Admin build、API health、核心 API、e2e-draw。
3. 审查 odds_group → odds_item → blind_box_goods 的两级概率模型。
4. 检查 odds_id 是否存在、rate 是否正确、0 权重行是否被抽奖过滤。
5. 检查 500 条奖品、402 条图片映射、本地文件和数据库引用完整性。
6. 检查 H5 路由、页面、i18n、设计令牌和 API 接入。
7. 检查后台 93 页注册表、动态路由、CRUD 引擎和专用页架构。
8. 区分“静态探查证据”“真实运行证据”“推断”，不得把推断当事实。
9. 后台会话过期时，明确标注无法做目标后台像素验收，不得猜凭据。
10. 生成 E:\逆向\1\docs\CODEX_AUDIT_REPORT.md。

输出必须包含：
- 实际命令和实际输出摘要
- PASS/FAIL
- P0/P1/P2 缺陷
- 数据/视觉/交互/后台/工程五项评分
- 给 Catpaw 的精确修复任务

不要大规模改代码，不要删除数据库或素材，不要改概率模型，不要读取或输出 cookie、密码、API key、支付密钥。
``` 

---

## 12. Catpaw 执行提示词（可直接复制）

```text
你现在接手 E:\逆向\1 目录中的 V6MAX 国际版盲盒复刻工程，担任实现代理。

先读：
- E:\逆向\1\docs\CONTEXT.md
- E:\逆向\1\docs\PROGRESS.md
- E:\逆向\1\docs\ARCHITECTURE.md
- E:\逆向\1\docs\PLAN_FULL.md
- E:\逆向\1\docs\ORIGINAL_REFERENCE.md（原版对照基准，必须读取）
- E:\逆向\1\docs\CODEX_AUDIT_HANDOFF.md
- 如果存在：E:\逆向\1\docs\CODEX_AUDIT_REPORT.md

所有实现必须遵守：
1. 项目目录固定为 E:\逆向\1。
2. 不改变技术栈：Node 22 + Express + SQLite/mysql2、Vue3 + Vite、Pinia、vue-i18n、Element Plus、ECharts。
3. 不改变概率模型：odds_group → odds_item（全局等级）→ blind_box_goods（具体奖品）。
4. 不按盲盒重复创建 odds_item。
5. 抽奖只使用 rate>0 的具体奖品，并保留 probability_version_id 和审计信息。
6. 不删除已有素材、探查证据、数据库或文档。
7. 不输出或提交 cookie、密码、API key、支付密钥。
8. 不把远程 403 URL 直接写进生产展示字段；使用本地资源或占位图。
9. 不使用静态假数据替代真实 API，除非文件中明确标记为 demo。
10. 每次修改必须运行对应 build/test/e2e 命令并记录真实输出。

执行顺序：

阶段 0：基线
- 检查 git status、目录结构、当前 Node/npm 版本。
- 运行 H5 build、Admin build、API health、`node src/api/scripts/e2e-draw.js 92 10`。
- 基线失败先修复或停下报告，不要继续堆新代码。

阶段 1：读取 Codex 报告
- 如果存在 CODEX_AUDIT_REPORT.md，按 P0 → P1 → P2 顺序处理。
- 每个修复必须记录：文件、原因、修改、验证命令、实际结果。

阶段 2：前台完成
- 优先实现剩余 H5 页面和真实路由。
- 先做一番赏、对对碰、领主赏、福袋、擂台、爬塔、福利池、排行榜。
- 接入真实 API、加载态、空态、错误态、登录态、合规年龄门、前端按钮配置。
- 使用目标站真实设计令牌：#FFA933、#EAEEFF、#B2A8FF、rpx。
- 使用 5 语言词表，不得新增不必要的语言假设。
- 逐页用 src/probe/out/h5 的 DOM/样式/截图作为参考。

阶段 3：后台完成
- 使用 registry + CrudEngine 架构，不要为 93 页复制 93 套逻辑。
- 逐页接入真实资源 API。
- 通用页必须具备筛选、分页、增删改、状态切换、导出或明确不适用说明。
- 专用页实现图表、概率审计、风控大屏、权限树、协议富文本、审批流等。

阶段 4：联调
- 运行 API、H5 build、Admin build。
- 运行核心购买→开盒→入仓/订单→资金日志流程。
- 运行概率分布测试。
- 检查数据库中所有本地图片路径都存在。
- 对 H5 页面逐页检查空白页、假数据、控制台错误和路由 404。

阶段 5：交付
- 更新 docs/PROGRESS.md。
- 记录实际修改文件。
- 记录真实命令输出。
- 说明未完成项目，不得用“基本完成”掩盖缺陷。
- 建议再次交给 Codex 复审。

每完成一项都用下面格式记录：

### Task N
- 目标：
- 修改文件：
- 实际命令：
- 实际输出：
- 结果：PASS / FAIL
- 遗留问题：

任何时候如果发现任务与概率模型、数据完整性或安全约束冲突，立即停止并报告，不要自行改模型。
``` 

---

## 13. 复核结果交接格式

Catpaw 每批完成后，交给 Codex 的信息必须包含：

```text
本批任务：
修改文件：
新增接口：
新增页面：
数据库迁移：
构建结果：
E2E 结果：
截图/视觉验证结果：
已知缺陷：
```

Codex 每次复审后必须更新：

```text
E:\逆向\1\docs\CODEX_AUDIT_REPORT.md
```

不要只在聊天中口头说明。

---

## 14. 最终审查要求

最终不能只给“完成/未完成”两个字，必须给出五项评分：

| 维度 | 分数 | 证据 |
|---|---:|---|
| 数据复刻 | /100 | 数据表、字段、数量、图片映射 |
| 视觉复刻 | /100 | 逐页截图和像素差异 |
| 交互复刻 | /100 | 关键流程和状态 |
| 后台复刻 | /100 | 93 页注册、路由、CRUD、专用页 |
| 工程质量 | /100 | 构建、测试、安全、可维护性 |

最终结论只能使用：

- `PASS`
- `CONDITIONAL PASS`
- `FAIL`

不得用未经证据支持的“像素级完成”“功能全部完成”“高度相似”等表述。

---

## 15. 交接结束

本文件和项目中的 `CONTEXT.md`、`PROGRESS.md`、`ARCHITECTURE.md`、`PLAN_FULL.md` 共同组成完整交接包。

Codex 负责审查与验收。
Catpaw 负责按报告实现与修复。
用户负责决定是否进入下一轮开发。

不要删除本文件。

---

## 16. 当前交接边界说明

当前项目已经具备：

- 真实逆向证据
- 真实素材与数据
- 概率模型与抽奖闭环
- H5 页面和后台页面的结构性实现
- Codex 审查入口和 Catpaw 执行入口

但最终“高相似度”仍必须由 Codex 通过实际截图、实际交互、实际 API 和实际数据库检查后确认，不能由历史进度文字直接推定。

本文件的目标是避免 Codex 与 Catpaw 因上下文丢失而重复调研、误改概率模型、误删数据或把骨架当作完成品。

---

## 17. 用户交接指令

用户将把项目目录直接交给 Codex，并让 Catpaw 执行实际开发。

Codex 首轮只做审查和验收，不要直接大规模改动。
Catpaw 读取 Codex 报告后再按优先级实现。
每一轮完成后重新交给 Codex 复核。

这是本项目的固定协作流程。

---

**End of Codex Audit Handoff**

---

## 18. 补充：如果 Codex 运行在 Windows

Codex 使用 PTY，并在项目 git 仓库目录执行：

```bash
cd /e/逆向/1
codex exec --sandbox workspace-write "$(cat docs/CODEX_AUDIT_HANDOFF.md)"
```

如果 sandbox 在当前环境失败，使用明确的项目工作目录，并改用 Codex 可用的完整访问模式；但仍必须保留 `git diff`、构建、测试和报告审查流程。

不要在项目外运行 Codex，也不要在临时目录重新复制项目后丢失数据库和素材。

---

## 19. 补充：Codex 不能宣称的事项

- 未拿到后台有效会话前，不能宣称后台目标站像素级对齐。
- 只看构建成功不能宣称功能完成。
- 只看静态页面不能宣称交互完成。
- 只看数据库数量不能宣称概率正确。
- 只看一张截图不能宣称 67 页视觉相似。
- 只看注册表不能宣称 93 页 CRUD 可用。

---

## 20. 补充：Catpaw 不能做的事情

- 不得绕过 Codex 报告直接大规模重构概率模型。
- 不得把缺失接口用静态假数据长期掩盖。
- 不得删除失败采集记录或用脚本覆盖历史证据。
- 不得覆盖 `database/v6max.db` 而不先备份。
- 不得修改或提交敏感 cookie、密码、支付配置。
- 不得将目标站私有图片 URL 直接作为最终生产资源。

---

## 21. 补充：最终交付内容

最终交付必须包括：

```text
E:\逆向\1\docs\CODEX_AUDIT_REPORT.md
E:\逆向\1\docs\PROGRESS.md
E:\逆向\1\docs\CONTEXT.md
E:\逆向\1\docs\ARCHITECTURE.md
E:\逆向\1\database\schema.sql
E:\逆向\1\src\api
E:\逆向\1\src\h5
E:\逆向\1\src\admin
E:\逆向\1\assets
```

并附带：

- 构建命令和真实输出
- API 启动命令和真实输出
- E2E 命令和真实输出
- 视觉回归结果
- 未完成项
- 风险与替代方案

---

## 22. Codex 首轮推荐命令

```bash
cd /e/逆向/1
pwd
git status --short
python --version
node --version
npm --version

# 读取交接文档
python -c "from pathlib import Path; print(Path('docs/CONTEXT.md').read_text(encoding='utf-8'))"
python -c "from pathlib import Path; print(Path('docs/PROGRESS.md').read_text(encoding='utf-8'))"
python -c "from pathlib import Path; print(Path('docs/ARCHITECTURE.md').read_text(encoding='utf-8'))"

# 前台构建
cd src/h5 && npm run build

# 后台构建
cd ../admin && npm run build

# API 健康检查（服务已启动时）
curl http://localhost:3000/health

# 端到端抽奖
cd ../api && node scripts/e2e-draw.js 92 10
```

如果任意命令失败，先记录失败，不要伪造通过结果。

---

**交接包完成。**

---

## 23. 版本说明

本文件是针对当前项目状态生成的 Codex/Catpaw 交接文档。未来每次重大修改后，应由执行代理更新：

- 当前实际页面数量
- 当前实际数据库表数和关键表行数
- 当前构建输出
- 当前 E2E 输出
- 当前剩余 P0/P1/P2 问题
- 当前视觉回归差异率

不要把历史数字继续当作当前数字。

---

## 24. 最终原则

**所有结论以当前代码、当前数据库、当前构建输出、当前截图和当前 API 响应为准。**

文档不能替代验收。

---

## 25. 完成

Codex 读取本文件后，先审查；Catpaw 读取本文件后，按报告实施；每轮都留下真实报告。 