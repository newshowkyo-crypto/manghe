import json, sqlite3

import os
if not os.environ.get('DB_PATH') and not os.environ.get('MX_DB_PATH'):
    print('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90，不设默认库路径）')
    raise SystemExit(1)
db = sqlite3.connect(os.environ.get('MX_DB_PATH') or os.environ['DB_PATH'])
rows = db.execute('SELECT id, odds_group_id, version_code, snapshot_hash, snapshot_data FROM probability_version').fetchall()
print('快照数:', len(rows))

allgroups = {}
for vid, gid, vc, h, sd in rows:
    try:
        s = json.loads(sd)
    except Exception as e:
        print(f'  快照#{vid} 解析失败: {e}')
        continue
    odds = s.get('odds') or s.get('odds_list') or []
    bb = s.get('blind_box') or {}
    print(f'  #{vid} group={gid} ver={vc} odds={len(odds)} box={bb.get("id")} {str(bb.get("title"))[:26]}')
    for o in odds:
        g = o.get('group_id', gid)
        allgroups.setdefault(g, set()).add(int(o['id']))

print('\n按 group 汇总:')
for g, ids in sorted(allgroups.items()):
    print(f'   group {g}: {len(ids)} 个等级  ids={sorted(ids)[:12]}')

# 看一个快照的完整 odds 结构
vid, gid, vc, h, sd = rows[0]
s = json.loads(sd)
print('\n=== 快照#%d 结构 ===' % vid)
print('顶层键:', list(s.keys()))
print('odds[0]:', json.dumps(s['odds'][0], ensure_ascii=False))
print('odds 样例(3):')
for o in s['odds'][:3]:
    print('  ', json.dumps(o, ensure_ascii=False)[:300])
