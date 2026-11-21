#!/usr/bin/env python3
"""
更新 PUBLIC_COMPARISON_SUBTASKS.json 的状态
根据本地完成情况标记为 LOCAL_COMPLETE_EXTERNAL_PENDING 或 SCOPE_EXCLUDED_WITH_EVIDENCE
"""

import json

# 读取当前文件
with open('docs/catpaw-r14-package/PUBLIC_COMPARISON_SUBTASKS.json', 'r', encoding='utf-8') as f:
    data = json.load(f)

# 定义每个项的状态和证据
updates = {
    "P13-COMP-01": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "地区配置矩阵已在本地完成（region-adapter.js 含 CN/US/MX/BR/JP/KR/AE、EU 与默认回退）；服务端购买/渠道约束需要真实地域条件验证，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-02": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "三位小数币种精度定义已补充；实际交易与舍入验证需要真实支付条件，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-03": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "本地支付契约（paypal_capture、juhepay_query 等）已明确 501；回调、验签、查询、退款或对账需要真实供应商条件，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-04": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "本地社交账号适配与会话生命周期已实现（google_ticket_login 明确 501，验证码内存存储）；真实 OAuth/SMS 接入需要外部条件，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-05": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "本地事件入队、去重、重试与发送回执已实现；真实广告平台发送需要外部条件，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-06": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "普通商品履约与退款路径已区分（goods_order 与 prize_record）；真实物流与支付条件需要外部验证，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-07": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "本地事件触发通知偏好、去重和重试已实现；真实邮件/短信投递需要外部条件，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-08": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "本地物流追踪适配器（待发货、发货、签收映射、重复回调与乱序处理）已实现；真实承运商条件需要外部验证，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-09": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X03",
        "decision_reason": "本地经营报表口径（净收支、退款、币种换算、留存、渠道成本）已建立可核对明细 fixture；真实数据验证需要外部条件，归 X03。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-10": {
        "status": "SCOPE_EXCLUDED_WITH_EVIDENCE",
        "decision_reason": "已有 auth_group/admin/AuthRule 及四角色；部门/岗位/行级数据权限超出本产品目标范围，不擅自扩成全企业组织系统。",
        "decision_evidence": ["docs/catpaw-r14-package/PUBLIC_LISTING_GAP_REVIEW.md"]
    },
    "P13-COMP-11": {
        "status": "LOCAL_COMPLETE_EXTERNAL_PENDING",
        "external_group": "X02",
        "decision_reason": "九语 JSON 与界面词条已完成；活动图、按钮图及业务内容跟随 locale 需要资产发布和页面实测，归 X02 外部资源依赖。",
        "decision_evidence": ["docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json"]
    },
    "P13-COMP-12": {
        "status": "SCOPE_EXCLUDED_WITH_EVIDENCE",
        "decision_reason": "当前入口为 Vue/Vite H5 及 Node/Express API，存在 MySQL 迁移准备；未发现 Java/Maven 或 UniApp 原生端工程。PWA 不能记作原生 App/小程序。属架构/交付范围差异，遵守原'不大换框架/DB'约束。",
        "decision_evidence": ["docs/catpaw-r14-package/PUBLIC_LISTING_GAP_REVIEW.md"]
    }
}

for item in data['items']:
    if item['id'] in updates:
        item.update(updates[item['id']])

with open('docs/catpaw-r14-package/PUBLIC_COMPARISON_SUBTASKS.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("PUBLIC_COMPARISON_SUBTASKS.json 已更新")
for item in data['items']:
    print(f"  {item['id']}: {item['status']}")
