/**
 * 从后台「盲盒列表.html」提取 odds_group_id 映射（盲盒 → 概率组）
 * 该页面含 44 条盲盒完整记录。
 */
import fs from 'fs';

const SRC = 'E:/逆向/github/v6max-probe/admin_pages/盲盒列表.html';
const html = fs.readFileSync(SRC, 'utf8');

// Vue/uni-app 页面数据常以 window.__INITIAL_STATE__ 或 <script> 里的 JSON 存在
// 1) 找 JSON 数组
const candidates = [];
for (const m of html.matchAll(/=\s*(\[\s*\{[\s\S]{50,}?\}\s*\])\s*[;<]/g)) {
  try { candidates.push(JSON.parse(m[1])); } catch { }
}
for (const m of html.matchAll(/(\{[^{}]*odds_group_id[^{}]*\})/g)) {
  try { candidates.push(JSON.parse(m[1])); } catch { }
}

const flat = [];
const walk = (x) => {
  if (Array.isArray(x)) return x.forEach(walk);
  if (x && typeof x === 'object') {
    if ('odds_group_id' in x || ('id' in x && 'title' in x)) flat.push(x);
    Object.values(x).forEach(walk);
  }
};
candidates.forEach(walk);

const uniq = new Map();
for (const o of flat) {
  if (o.id != null && !uniq.has(o.id)) uniq.set(o.id, o);
}
console.log(`解析出盲盒: ${uniq.size}`);

const withGroup = [...uniq.values()].filter(o => o.odds_group_id);
console.log(`含 odds_group_id: ${withGroup.length}`);
console.log('分布:');
const byGroup = {};
for (const o of withGroup) {
  byGroup[o.odds_group_id] = (byGroup[o.odds_group_id] || 0) + 1;
}
for (const [g, n] of Object.entries(byGroup).sort((a, b) => b[1] - a[1])) {
  console.log(`   group ${g}: ${n} 个盲盒`);
}

// 找概率分组名称
console.log('\n--- 各盲盒 ---');
for (const o of [...uniq.values()].sort((a, b) => a.id - b.id)) {
  console.log(`  ${String(o.id).padStart(3)}  group=${o.odds_group_id ?? '-'}  ${String(o.title || o.name || '').slice(0, 40)}`);
}

fs.writeFileSync('E:/逆向/1/assets/data/box_odds_group.json',
  JSON.stringify([...uniq.values()].map(o => ({
    id: o.id, name: o.title || o.name, odds_group_id: o.odds_group_id,
    a_type: o.a_type, type: o.type, price: o.price,
  })), null, 1));
console.log('\n已写出 assets/data/box_odds_group.json');
