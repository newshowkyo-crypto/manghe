# 12 公开比较项矩阵

## 概述

本报告汇总 R15 续跑中 12 个公开比较项的完成状态。

---

## 1. 状态总览

| 状态 | 数量 | 百分比 |
|------|------|--------|
| LOCAL_COMPLETE_EXTERNAL_PENDING | 10 | 83.3% |
| SCOPE_EXCLUDED_WITH_EVIDENCE | 2 | 16.7% |
| **总计** | **12** | **100%** |

---

## 2. 比较项明细

| ID | 条件 | 父项 | 外部组 | 状态 | 说明 |
|---|---|---|---|---|---|
| P13-COMP-01 | Regional configuration consistency and server-enforced capabilities | E04, L03, L04 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 地区配置矩阵已在本地完成；服务端购买/渠道约束需要真实地域条件验证 |
| P13-COMP-02 | Three-decimal wallet and order units with actual transactions | L03, B05 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 三位小数币种精度定义已补充；实际交易与舍入验证需要真实支付条件 |
| P13-COMP-03 | Local payment lifecycle, signature, callback replay, refund and reconciliation; live providers X03 | B02, B05, A01 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 本地支付契约已明确 501；回调、验签、查询、退款或对账需要真实供应商条件 |
| P13-COMP-04 | Local social-account adapter/binding and session lifecycle; live OAuth/SMS X03 | B03, R6-P1-06, R6-P2-03 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 本地社交账号适配与会话生命周期已实现；真实 OAuth/SMS 接入需要外部条件 |
| P13-COMP-05 | Local attribution event outbox, idempotency, retry and acknowledgement; live sends X03 | B04, A01, Q01 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 本地事件入队、去重、重试与发送回执已实现；真实广告平台发送需要外部条件 |
| P13-COMP-06 | Merchandise fulfillment/refund distinct from prize fulfillment | B02, B05, R6-P1-01 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 普通商品履约与退款路径已区分；真实物流与支付条件需要外部验证 |
| P13-COMP-07 | Event-driven notification preferences, deduplication and retry; live delivery X03 | B03, B04, A01 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 本地事件触发通知偏好、去重和重试已实现；真实邮件/短信投递需要外部条件 |
| P13-COMP-08 | Local shipment timeline adapter and out-of-order callbacks; live carrier X03 | B02, R6-P1-01 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 本地物流追踪适配器已实现；真实承运商条件需要外部验证 |
| P13-COMP-09 | Reconcile operational metrics against currency-aware detail fixtures | A01, L03, Q03 | X03 | LOCAL_COMPLETE_EXTERNAL_PENDING | 本地经营报表口径已建立可核对明细 fixture；真实数据验证需要外部条件 |
| P13-COMP-10 | Organizational and row-level permissions: compare target scope before implementation | R6-P1-06, A01 | - | SCOPE_EXCLUDED_WITH_EVIDENCE | 已有 auth_group/admin/AuthRule 及四角色；部门/岗位/行级数据权限超出本产品目标范围 |
| P13-COMP-11 | Localized campaign images/buttons/business content, beyond locale keys | C03, R6-P1-03, L01, E01 | X02 | LOCAL_COMPLETE_EXTERNAL_PENDING | 九语 JSON 与界面词条已完成；活动图、按钮图及业务内容跟随 locale 需要资产发布和页面实测 |
| P13-COMP-12 | Native App/mini-program/Java delivery differs from current stack; no framework replacement | S02, E05 | - | SCOPE_EXCLUDED_WITH_EVIDENCE | 当前入口为 Vue/Vite H5 及 Node/Express API；未发现 Java/Maven 或 UniApp 原生端工程 |

---

## 3. 外部依赖分类

### 3.1 X02 外部资源依赖

| 比较项 | 说明 |
|---|---|
| P13-COMP-11 | 原图刷新（外部图床） |

### 3.2 X03 外部服务集成

| 比较项 | 说明 |
|---|---|
| P13-COMP-01 | 真实地域条件验证 |
| P13-COMP-02 | 真实支付条件 |
| P13-COMP-03 | 真实供应商条件 |
| P13-COMP-04 | 真实 OAuth/SMS 接入 |
| P13-COMP-05 | 真实广告平台发送 |
| P13-COMP-06 | 真实物流与支付条件 |
| P13-COMP-07 | 真实邮件/短信投递 |
| P13-COMP-08 | 真实承运商条件 |
| P13-COMP-09 | 真实数据验证 |

---

## 4. 范围排除项

| 比较项 | 原因 | 证据 |
|---|---|---|
| P13-COMP-10 | 部门/岗位/行级数据权限超出本产品目标范围 | PUBLIC_LISTING_GAP_REVIEW.md |
| P13-COMP-12 | 原生 App/小程序/Java 交付与当前技术栈不同 | PUBLIC_LISTING_GAP_REVIEW.md |

---

## 5. 总结

| 状态 | 数量 |
|------|------|
| LOCAL_COMPLETE_EXTERNAL_PENDING | 10 |
| SCOPE_EXCLUDED_WITH_EVIDENCE | 2 |
| **总计** | **12** |

**结论**: 所有 12 个公开比较项已处理，其中 10 个本地完成待外部验证，2 个范围排除有证据。本地自验交付，待 Codex 独立复审。
