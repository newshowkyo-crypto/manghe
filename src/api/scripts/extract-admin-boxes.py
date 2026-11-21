import json, re, sys

SRC = r'E:\逆向\github\v6max-probe\admin_pages\盲盒列表.html'
s = open(SRC, encoding='utf-8').read()


def extract_json_blocks(text):
    """扫描所有平衡的 JSON 数组/对象起点"""
    out = []
    n = len(text)
    for start in range(n):
        ch = text[start]
        if ch not in '[{':
            continue
        depth = 0
        instr = False
        esc = False
        for j in range(start, min(n, start + 500000)):
            c = text[j]
            if instr:
                if esc:
                    esc = False
                elif c == '\\':
                    esc = True
                elif c == '"':
                    instr = False
                continue
            if c == '"':
                instr = True
            elif c in '[{':
                depth += 1
            elif c in ']}':
                depth -= 1
                if depth == 0:
                    try:
                        out.append((start, json.loads(text[start:j + 1])))
                    except Exception:
                        pass
                    break
    return out


blocks = extract_json_blocks(s)
print('解析出 JSON 块:', len(blocks))

best = None
for pos, d in blocks:
    if isinstance(d, list) and d and isinstance(d[0], dict):
        keys = set(d[0].keys())
        if 'odds_group_id' in keys:
            if best is None or len(d) > len(best[1]):
                best = (pos, d)

if not best:
    # 回退：找含 odds_group_id 的单个对象
    for pos, d in blocks:
        if isinstance(d, dict) and 'odds_group_id' in d:
            best = (pos, [d])
            break

if not best:
    print('未找到含 odds_group_id 的数据')
    sys.exit(1)

data = best[1]
print('找到盲盒记录:', len(data))
print('字段样例:', ', '.join(list(data[0].keys())[:18]))

groups = {}
for o in data:
    g = o.get('odds_group_id')
    groups[g] = groups.get(g, 0) + 1
print('\n概率组分布:')
for g, n in sorted(groups.items(), key=lambda x: -(x[1] or 0)):
    print(f'   group {g}: {n} 个盲盒')

with open(r'E:\逆向\1\assets\data\admin_boxes.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=1)
print('\n已写出 assets/data/admin_boxes.json')
print('\n--- 前 5 条 ---')
for o in data[:5]:
    print(f"  id={o.get('id')} group={o.get('odds_group_id')} {str(o.get('title'))[:36]}")
