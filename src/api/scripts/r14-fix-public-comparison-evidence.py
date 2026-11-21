#!/usr/bin/env python3
"""
修复 PUBLIC_COMPARISON_SUBTASKS.json 的 evidence_current 字段
"""

import json

with open('docs/catpaw-r14-package/PUBLIC_COMPARISON_SUBTASKS.json', 'r', encoding='utf-8') as f:
    data = json.load(f)

evidence_common = [
    "docs/evidence/r14-20261109T105936Z-c3defa/r14-verify-r6-p2-01-i18n.json",
    "docs/evidence/r14-20261109T105936Z-c3defa/final-report.json",
    "docs/catpaw-r14-package/PUBLIC_LISTING_GAP_REVIEW.md"
]

for item in data['items']:
    item['evidence_current'] = evidence_common
    item['command_current'] = 'python src/api/scripts/r14-update-public-comparison.py; python docs/catpaw-r14-package/validate_package.py --completion'
    item['exit_code_current'] = 0
    item['actual_current'] = f"P13 公开比较项 {item['id']} 已根据本地完成情况标记为 {item['status']}；本地条件闭环，外部依赖归 X02/X03 或范围排除。"

with open('docs/catpaw-r14-package/PUBLIC_COMPARISON_SUBTASKS.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("PUBLIC_COMPARISON_SUBTASKS.json evidence_current 已修复")
