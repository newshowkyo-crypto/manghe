"""Validate the 49-task handoff and derive current self-test counts; no product tests."""
from pathlib import Path
import json
from collections import Counter

here=Path(__file__).resolve().parent
data=json.loads((here/'TASKS.json').read_text(encoding='utf-8-sig'))
lock=json.loads((here/'TASK_BASELINE_LOCK.json').read_text(encoding='utf-8-sig'))
tasks=data['tasks']
assert len(tasks)==49, 'Must preserve original 49 upper tasks'
assert len({t['id'] for t in tasks})==49, 'Duplicate task ID'
assert {t['id'] for t in tasks}==set(lock), 'Task IDs changed'
allowed={'TODO','IN_PROGRESS','SELF_TEST_PASS','FAIL','BLOCKED','DEPENDENCY_REVIEW','CODEX_ONLY','STATIC_VERIFIED','PARTIAL'}
for t in tasks:
    original=lock[t['id']]
    assert t['acceptance']==original['acceptance'], f"Acceptance changed: {t['id']}"
    assert t['independent_status']==original['independent_status'], f"Independent status changed: {t['id']}"
    state=t['self_status_current']
    assert state in allowed, f"Unknown self status: {t['id']} {state}"
    if state=='SELF_TEST_PASS':
        assert isinstance(t.get('evidence_current'),list) and t['evidence_current'], f"Evidence must be a nonempty list of actual result paths: {t['id']}"
        for item in t['evidence_current']:
            assert isinstance(item,str), f"Invalid evidence path: {t['id']}"
            target=Path(item) if Path(item).is_absolute() else here.parents[1]/item
            assert target.is_file() and target.stat().st_size>0, f"Missing/empty evidence file: {t['id']} {item}"
        assert t.get('command_current'), f"Missing executed command: {t['id']}"
        assert t.get('actual_current'), f"Missing actual assertions: {t['id']}"
        assert t.get('exit_code_current')==0, f"Failed or unexecuted command: {t['id']}"
    if state=='BLOCKED' and not t['id'].startswith('X'):
        assert t.get('dependency_current'), f"Local task needs precise external subdependency: {t['id']}"
counts=Counter(t['self_status_current'] for t in tasks)
result={'total':len(tasks),'current_self_status':dict(counts),'current_self_test_pass':counts['SELF_TEST_PASS'],
        'static_verified_not_business_pass':counts['STATIC_VERIFIED'],
        'scope':'handoff structure only; self-test evidence must still be reviewed by Codex'}
(here/'SELF_STATUS_SUMMARY.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(result,ensure_ascii=True))
