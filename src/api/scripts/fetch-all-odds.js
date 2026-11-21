/**
 * 全量概率采集 —— 遍历所有盲盒 ID，从源站拉取其概率等级明细
 * 接口：/api/common/get_blind_box_odds?blind_box_id=<id>&lang=zh-CN
 *
 * 输出：assets/data/odds_all.json（按盲盒归组的完整等级权重 + 三语标题 + 背景图）
 */
import fs from 'fs';

const BASE = 'https://v6maxint.68api.cn';
const OUT = 'E:/逆向/1/assets/data/odds_all.json';

// 已知盲盒 id 范围 1..120（源站最大 93，探测留余量）
const IDS = [];
for (let i = 1; i <= 120; i++) IDS.push(i);

const cache = {};
async function fetchBox(bid) {
  const url = `${BASE}/api/common/get_blind_box_odds?blind_box_id=${bid}&lang=zh-CN`;
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 15000);
    const r = await fetch(url, {
      signal: c.signal,
      headers: {
        'Accept': 'application/json',
        'Referer': 'https://v6maxint.68api.cn/admin/index/index',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    clearTimeout(t);
    const j = await r.json();
    if (j.code === 1 && Array.isArray(j.data) && j.data.length) return j.data;
    return null;
  } catch { return null; }
}

const result = {};
let hit = 0, miss = 0;
const allOdds = new Map();   // odds_id -> 等级记录
const groupMap = new Map();  // group_id -> odds_id[]

let idx = 0;
async function worker() {
  while (idx < IDS.length) {
    const id = IDS[idx++];
    const data = await fetchBox(id);
    if (!data) { miss++; continue; }
    hit++;
    const g = data[0].group_id;
    result[id] = data.map(o => ({
      id: o.id, group_id: o.group_id, title: o.title,
      title_en: o.title_en, title_es: o.title_es,
      rate: o.rate, demo_rate: o.demo_rate, star_rate: o.star_rate,
      active_rate: o.active_rate, active_rate_field: o.active_rate_field,
      sort: o.sort, image: o.image, image_bg: o.image_bg, lottery_bg: o.lottery_bg,
      update_time: o.update_time,
    }));
    for (const o of data) {
      if (!allOdds.has(o.id)) allOdds.set(o.id, result[id].find(x => x.id === o.id));
      if (!groupMap.has(o.group_id)) groupMap.set(o.group_id, []);
      if (!groupMap.get(o.group_id).includes(o.id)) groupMap.get(o.group_id).push(o.id);
    }
    if (hit % 10 === 0) console.log(`  ... ${hit + miss}/${IDS.length} (命中 ${hit})`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

console.log(`\n盲盒命中: ${hit} / ${IDS.length} (未命中 ${miss})`);
console.log(`唯一等级条目: ${allOdds.size}`);
console.log(`概率组: ${groupMap.size}`);
for (const [g, ids] of [...groupMap].sort((a, b) => a[0] - b[0])) {
  const sum = ids.reduce((s, id) => s + Number(allOdds.get(id)?.rate || 0), 0);
  console.log(`   group ${g}: ${ids.length} 等级, rate_sum=${sum.toFixed(3)}`);
}

fs.writeFileSync(OUT, JSON.stringify({
  byBox: result,
  odds: [...allOdds.values()],
  groups: Object.fromEntries(groupMap),
}, null, 1));
console.log(`\n已写出 ${OUT}`);
