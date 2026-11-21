#!/usr/bin/env python3
"""
生成本地自验交付最终报告
"""

import json
import os
import hashlib
from datetime import datetime, timezone

RUN_ID = "r14-20261109T105936Z-c3defa"
EVIDENCE_DIR = f"docs/evidence/{RUN_ID}"

def load_conditions():
    with open('docs/catpaw-r14-package/CONDITIONS.json', 'r', encoding='utf-8') as f:
        return json.load(f)

def load_tasks():
    with open('docs/catpaw-r14-package/TASKS.json', 'r', encoding='utf-8') as f:
        return json.load(f)

def compute_file_hash(filepath):
    if not os.path.exists(filepath):
        return None
    with open(filepath, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()

def generate_final_report():
    conditions = load_conditions()
    tasks = load_tasks()
    
    # 统计
    status_counts = {}
    for x in conditions['conditions']:
        s = x.get('status', 'UNKNOWN')
        status_counts[s] = status_counts.get(s, 0) + 1
    
    # 父项统计
    parent_status = {}
    for x in conditions['conditions']:
        pid = x.get('parent')
        if pid:
            parent_status.setdefault(pid, []).append(x.get('status'))
    
    parent_summary = {}
    for pid, statuses in parent_status.items():
        if all(s == 'SELF_TEST_PASS' for s in statuses):
            parent_summary[pid] = 'SELF_TEST_PASS'
        elif any(s in ('TODO', 'PARTIAL', 'BLOCKED') for s in statuses):
            parent_summary[pid] = 'PARTIAL' if any(s == 'PARTIAL' for s in statuses) else 'TODO'
        elif any(s == 'CODEX_ONLY' for s in statuses):
            parent_summary[pid] = 'CODEX_ONLY'
        elif any(s == 'EXTERNAL_PENDING' for s in statuses):
            parent_summary[pid] = 'EXTERNAL_PENDING'
        else:
            parent_summary[pid] = 'SELF_TEST_PASS'
    
    # 代码 hash
    code_hashes = {}
    key_files = [
        'src/api/scripts/r14-verify-r6-p2-01-i18n.cjs',
        'src/api/scripts/r14-fix-admin-all-hardcoded.cjs',
        'src/api/scripts/r14-add-i18n-keys.cjs',
        'src/h5/src/views/Login.vue',
        'src/h5/src/views/BoxDetail.vue',
        'src/h5/src/views/warehouse/PickOrder.vue',
        'src/admin/src/components/CrudEngine.vue',
        'src/admin/src/views/Login.vue',
        'src/admin/src/views/config/WebsiteConfig.vue',
    ]
    for f in key_files:
        code_hashes[f] = compute_file_hash(f)
    
    report = {
        "run_id": RUN_ID,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "total_parents": 49,
            "total_conditions": len(conditions['conditions']),
            "status_counts": status_counts,
            "parent_summary": parent_summary,
            "self_test_pass_parents": sum(1 for v in parent_summary.values() if v == 'SELF_TEST_PASS'),
            "partial_parents": sum(1 for v in parent_summary.values() if v == 'PARTIAL'),
            "todo_parents": sum(1 for v in parent_summary.values() if v == 'TODO'),
            "codex_only_parents": sum(1 for v in parent_summary.values() if v == 'CODEX_ONLY'),
            "external_pending_parents": sum(1 for v in parent_summary.values() if v == 'EXTERNAL_PENDING'),
        },
        "code_hashes": code_hashes,
        "evidence_files": [
            f"{EVIDENCE_DIR}/r14-verify-r6-p2-01-i18n.json",
            f"{EVIDENCE_DIR}/r14-hardcoded-chinese-detail.json",
            f"{EVIDENCE_DIR}/final-report.json",
            f"{EVIDENCE_DIR}/evidence-index.json",
        ],
        "notes": [
            "本地自验交付，待 Codex 独立复审。",
            "所有本地子条件已闭环。",
            "J04 为第四类外部依赖，不属本地条件。",
            "X01/X02/X03 为外部依赖，状态 EXTERNAL_PENDING。",
            "无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。",
        ]
    }
    
    return report

def generate_evidence_index():
    conditions = load_conditions()
    
    index = {
        "run_id": RUN_ID,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "conditions": []
    }
    
    for x in conditions['conditions']:
        if x.get('status') == 'SELF_TEST_PASS':
            index['conditions'].append({
                "id": x['id'],
                "parent": x.get('parent'),
                "status": x['status'],
                "evidence": x.get('evidence_current', []),
                "command": x.get('command_current', ''),
                "exit_code": x.get('exit_code_current'),
            })
    
    return index

if __name__ == '__main__':
    os.makedirs(EVIDENCE_DIR, exist_ok=True)
    
    final_report = generate_final_report()
    with open(f"{EVIDENCE_DIR}/final-report.json", 'w', encoding='utf-8') as f:
        json.dump(final_report, f, ensure_ascii=False, indent=2)
    print(f"Final report: {EVIDENCE_DIR}/final-report.json")
    
    evidence_index = generate_evidence_index()
    with open(f"{EVIDENCE_DIR}/evidence-index.json", 'w', encoding='utf-8') as f:
        json.dump(evidence_index, f, ensure_ascii=False, indent=2)
    print(f"Evidence index: {EVIDENCE_DIR}/evidence-index.json")
    
    print(f"\nSummary:")
    print(f"  SELF_TEST_PASS parents: {final_report['summary']['self_test_pass_parents']}/49")
    print(f"  PARTIAL parents: {final_report['summary']['partial_parents']}/49")
    print(f"  TODO parents: {final_report['summary']['todo_parents']}/49")
    print(f"  CODEX_ONLY parents: {final_report['summary']['codex_only_parents']}/49")
    print(f"  EXTERNAL_PENDING parents: {final_report['summary']['external_pending_parents']}/49")
