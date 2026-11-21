> 当前交接校准（2026-11-08，R6 v2）：本页为历史需求/交付记录，不代表当前通过。当前唯一入口为 [CATPAW_LOOP_PROMPT.md](CATPAW_LOOP_PROMPT.md)，实际状态见 [PROJECT_COMPLETION_R6.md](PROJECT_COMPLETION_R6.md) 和 [ACCEPTANCE_MATRIX_R6.md](ACCEPTANCE_MATRIX_R6.md)。本轮范围见 [CATPAW_LOCAL_SCOPE.md](CATPAW_LOCAL_SCOPE.md)，不自动执行历史远程登录/采集命令；原五语、扩展语言与RTL等需求均已迁入当前台账，不以旧键数、缺陷或全绿声明代替新事实。

当前执行依据（2026-11-08复审）：CODEX_AUDIT_REPORT.md、CATPAW_LOOP_PROMPT.md / .txt、CATPAW_ROADMAP.md、ASSET_COLLECTOR_REQUIREMENTS.md。最新结论 FAIL；批次日志中的全完成声明未通过独立复验。历史报告/loop已保存在 docs/audit-evidence-20261108/，以本轮 R2 问题与新采集器规格为准。

# V6MAX 复刻项目 — 外部 IDE 交接索引

## 使用顺序

1. Codex 首先读取：
   - `docs/CODEX_AUDIT_HANDOFF.md`
   - `docs/CONTEXT.md`
   - `docs/PROGRESS.md`
   - `docs/ARCHITECTURE.md`
   - `docs/PLAN_FULL.md`
2. Codex 只做审查和验收，输出：
   - `docs/CODEX_AUDIT_REPORT.md`
3. Catpaw 读取：
   - `docs/CATPAW_EXECUTION_HANDOFF.md`
   - `docs/CODEX_AUDIT_REPORT.md`
4. Catpaw 按 P0 → P1 → P2 修复和开发。
5. 每批完成后重新交给 Codex 复审。

## 协作闭环

```text
Catpaw 实现
  ↓
真实构建 / API / E2E / 截图
  ↓
Codex 审查
  ↓
CODEX_AUDIT_REPORT.md
  ↓
Catpaw 修复
  ↓
Codex 复验
```

## 角色边界

- **Codex**：独立审查、验证、发现缺陷、给出验收等级。
- **Catpaw**：实际写代码、接 API、补页面、修复缺陷、运行测试。
- **用户**：决定是否进入下一批。

## 重要约束

- 主数据库：`E:\逆向\1\database\v6max.db`
- 概率模型：`odds_group → odds_item → blind_box_goods`
- `odds_item.id` 是全局唯一，不能按盲盒复制等级行。
- 不得删除数据库、素材、探查产物和源数据。
- 不得输出或提交 cookie、密码、API key、支付密钥。
- 不得把构建成功直接等同于复刻完成。
- 后台没有有效会话时，不得宣称后台目标站像素级验收通过。

## 当前文档

| 文件 | 用途 |
|---|---|
| `CODEX_AUDIT_HANDOFF.md` | Codex 完整审查规范 + Codex 提示词 + Catpaw 提示词 |
| `CATPAW_EXECUTION_HANDOFF.md` | Catpaw 执行规范 + Codex P0/P1/P2 报告转化 |
| `CATPAW_LOOP_PROMPT.md` | Catpaw 持续开发 Loop 提示词，直到全部验收完成 |
| `CATPAW_LOOP_PROMPT.txt` | 可直接复制给 Catpaw 的精简版 Loop 提示词 |
| `CATPAW_ROADMAP.md` | Catpaw 分阶段开发路线、自检计划和验收顺序 |
| `CONTEXT.md` | 长期上下文、逆向发现、概率模型、踩坑记录 |
| `PROGRESS.md` | 实际进度、已完成和未完成事项 |
| `ARCHITECTURE.md` | 完整架构规划和技术栈 |
| `PLAN_FULL.md` | UI/UX、国际化、素材采集、后台/H5 完整计划 |
| `ORIGINAL_REFERENCE.md` | **原版对照基准**：原版技术栈、67 页页面、DOM/截图/样式、117 API、5 语言、后台菜单、概率快照、500 奖品和素材来源 |

## 给 Codex 的最短提示词

```text
进入 E:\逆向\1。先读取 docs/ORIGINAL_REFERENCE.md（原版对比基准）、docs/CODEX_AUDIT_HANDOFF.md、CONTEXT.md、PROGRESS.md、ARCHITECTURE.md、PLAN_FULL.md，然后只做独立审查：必须将原版的真实截图、DOM、计算样式、API net.json、i18n、后台菜单、概率快照和奖品数据与复刻逐项对照。运行真实构建、API、E2E、数据库和素材完整性检查，重点审查 odds_group→odds_item→blind_box_goods 两级概率模型、H5 页面、后台 93 页架构和安全问题。不要大规模改代码，不要输出敏感凭据。将完整结果写入 docs/CODEX_AUDIT_REPORT.md，并给出 PASS / CONDITIONAL PASS / FAIL 以及 P0/P1/P2 修复清单。
```

## 给 Catpaw 的最短提示词

```text
进入 E:\逆向\1。先读取 docs/CATPAW_EXECUTION_HANDOFF.md、CONTEXT.md、PROGRESS.md、ARCHITECTURE.md、PLAN_FULL.md，以及存在的 docs/CODEX_AUDIT_REPORT.md。先跑基线构建、API health、E2E，再按 Codex 报告 P0→P1→P2 实现和修复。保持 odds_group→odds_item→blind_box_goods 概率模型，不删除数据库/素材/探查证据，不用静态假数据冒充真实 API。每个任务贴真实命令和输出，完成一批后更新 PROGRESS.md 和 CONTEXT.md，再交 Codex 复审。
```

## 最终验收维度

Codex 最终必须分别给出：

1. 数据复刻分数
2. 视觉复刻分数
3. 交互复刻分数
4. 后台覆盖分数
5. 工程质量分数

最终结论只能是：

- `PASS`
- `CONDITIONAL PASS`
- `FAIL`

---

本索引是外部 IDE 的入口文件。不要删除。 

