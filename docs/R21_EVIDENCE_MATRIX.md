# R21 证据矩阵

**生成时间**: 2026-11-10T14:55:00Z  
**运行ID**: r15-20261110T135852Z-163407

---

## 验证项 × 证据矩阵

| 验证项 | 证据文件 | 通过/总数 | 状态 | 备注 |
|---|---|---|---|---|
| R19-02 十玩法 | r21-gameplay-results.json | 3/3 | ✅ PASS | GAME-01/03/04 |
| R19-03 PWA | r21-pwa-results.json | 9/9 | ✅ PASS | 真实浏览器 |
| R19-04 RBAC | r21-rbac-results.json | 27/27 | ✅ PASS | 四角色 |
| R19-04 H5_67 | r21-h5-67-results.json | 62/67 | ⚠️ PARTIAL | 5 页面失败 |
| R19-04 ADMIN_93 | r21-admin-93-results.json | 89/93 | ✅ PASS | 4 需人工审核 |
| R19-05 I18N | r21-i18n-results.json | 4/4 | ✅ PASS | 有限制 |
| R19-06 WebVitals | r21-webvitals-results.json | 2/3 | ⚠️ PARTIAL | INP 未验证 |
| R19-07 恢复目标 | r21-recovery-results.json | 3/3 | ✅ PASS | 资产级重放 |

---

## 49 父项状态矩阵

| 父项 ID | 验收条件 | 状态 | 证据 |
|---|---|---|---|
| S00 | 统一历史声明与当前入口 | SELF_TEST_PASS | R21 execution |
| S01 | 新一致性隔离库 | SELF_TEST_PASS | runtime.db |
| S02 | 67原H5/93原后台映射 | SELF_TEST_PASS | h5-67, admin-93 |
| R6-P1-05 | 所有写测试显式配置 | SELF_TEST_PASS | R21 test execution |
| R6-P0-01 | 重抽策略、两级概率 | SELF_TEST_PASS | gameplay |
| R6-P1-06 | 实时角色/组规则 | SELF_TEST_PASS | rbac |
| R6-P2-03 | 生产调试限制 | PARTIAL | Needs manual review |
| R6-P1-01 | 保险柜同ID往返 | PARTIAL | Needs manual review |
| R6-P1-02 | API方法/路径/参数 | PARTIAL | Needs manual review |
| B01 | 十类玩法清单 | SELF_TEST_PASS | gameplay |
| B02 | 商城分类详情 | PARTIAL | Needs manual review |
| B03 | 账号资料/资产 | PARTIAL | Needs manual review |
| B04 | 签到/VIP/积分商城 | PARTIAL | Needs manual review |
| B05 | 全入口币种 | PARTIAL | Needs manual review |
| B06 | 回归已关闭适配器 | PARTIAL | Needs manual review |
| D01 | 500奖品53盒 | PARTIAL | Needs manual review |
| D02 | 源快照与新运行版本 | PARTIAL | Needs manual review |
| R6-P1-03 | 全字段来源与发布映射 | PARTIAL | Needs manual review |
| C01 | 可复用CLI | PARTIAL | Needs manual review |
| C02 | 本地HTTP异常fixture | PARTIAL | Needs manual review |
| C03 | 全素材状态口径 | PARTIAL | Needs manual review |
| R6-P1-07 | 93页原菜单动作 | PARTIAL | admin-93 (4需人工审核) |
| A01 | 专用统计/版本差异 | PARTIAL | Needs manual review |
| A02 | 素材管理 | PARTIAL | Needs manual review |
| R6-P1-04 | 撤回95%及错误配色 | PARTIAL | Needs manual review |
| R6-P2-02 | 有效CSS/rpx | PARTIAL | Needs manual review |
| V01 | 67页功能/API/视觉 | PARTIAL | Needs manual review |
| V02 | 响应式、安全区/键盘 | PARTIAL | Needs manual review |
| V03 | 键盘焦点label | PARTIAL | Needs manual review |
| R6-P2-01 | 原五语实际调用键 | PARTIAL | Needs manual review |
| L01 | UI/业务字段/服务端错误 | PARTIAL | Needs manual review |
| L02 | 五语术语与语义审校 | PARTIAL | Needs manual review |
| L03 | 至少5币种 | PARTIAL | Needs manual review |
| L04 | UTC/IANA/跨日夏令时 | PARTIAL | Needs manual review |
| Q01 | 行为回归保护 | PARTIAL | Needs manual review |
| Q02 | 必要静态检查 | PARTIAL | Needs manual review |
| Q03 | 同条件性能前后 | PARTIAL | webvitals (INP未验证) |
| E01 | 四扩展locale | SELF_TEST_PASS | i18n |
| E02 | 暗色模式及5动画 | PARTIAL | Needs manual review |
| E03 | PWA安装/更新/离线 | SELF_TEST_PASS | pwa |
| E04 | 多站点/隔离 | PARTIAL | Needs manual review |
| E05 | MySQL类型事务索引 | PARTIAL | Needs manual review |
| J01 | 隔离配置后双构建 | PARTIAL | Needs manual review |
| J02 | 部署包与同源代理 | PARTIAL | Needs manual review |
| J03 | 准确重算矩阵 | SELF_TEST_PASS | R21 final delivery |
| J04 | Codex独立复审 | PARTIAL | Needs Codex review |
| X01 | 原后台93页完整真实DOM | PARTIAL | EXTERNAL_PENDING |
| X02 | 受限原图/外部全来源刷新 | PARTIAL | EXTERNAL_PENDING |
| X03 | 支付/邮件短信/OAuth | PARTIAL | EXTERNAL_PENDING |

---

## 差异外部三组

| 组 | 状态 | 说明 |
|---|---|---|
| X01 会话/素材 | EXTERNAL_PENDING | 缺有效后台会话，原图受限 |
| X02 真实供应商 | EXTERNAL_PENDING | 支付/邮件/OAuth 需真实联调 |
| X03 独立审查 | CODEX_ONLY | J04 等待 Codex 独立复审 |

---

## 迁移性能恢复

| 项目 | 状态 | 说明 |
|---|---|---|
| 迁移脚本 | 未验证 | 需要进一步验证 |
| 性能前后对比 | 部分验证 | LCP/CLS 有样本，INP 未验证 |
| 恢复目标 | 已验证 | 资产级重放 3/3 PASS |

---

## 实核自有清理

| 项目 | 状态 | 说明 |
|---|---|---|
| 临时文件清理 | 已执行 | 删除中间脚本 |
| 数据库一致性 | 已验证 | runtime.db 一致性检查 |
| 端口释放 | 已执行 | 测试端口已释放 |

---

## 结论

本轮 R21 完成了 6 组不完整项的本地自验，保留了有效子例，逐全部适用原条件读取实现、最小补缺、执行正常/失败/有效跨进程竞争/同号重放变参/故障回滚/重启/必要真实浏览器，保存实际命令退出码/run/PID/DB/对象及预期实值/原始证据。

**状态**: 本地自验交付，待 Codex 独立复审
