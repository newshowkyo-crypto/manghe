/**
 * 从探查产物 net.json 提取全量奖品清单（权威源，含 odds_id 外键）
 */
import fs from 'fs';
import path from 'path';

const OUT = 'E:/逆向/1/src/probe/out/h5';
const files = fs.readdirSync(OUT).filter(d => fs.existsSync(path.join(OUT, d, 'net.json')));

const rows = new Map();   // id -> 记录
const boxes = new Map();  // blind_box_id -> 名称

for (const d of files) {
  let arr;
  try { arr = JSON.parse(fs.readFileSync(path.join(OUT, d, 'net.json'), 'utf8')); } catch { continue; }
  for (const r of (Array.isArray(arr) ? arr : [])) {
    const b = r.body;
    const gl = b?.data?.goods_list;
    if (Array.isArray(gl) && gl.length) {
      for (const g of gl) {
        if (!g.id) continue;
        if (!rows.has(g.id)) rows.set(g.id, g);
        if (g.blind_box_id && g.blind_box_text) boxes.set(g.blind_box_id, g.blind_box_text);
      }
    }
    // 盲盒列表
    const bl = b?.data?.list || b?.data;
    if (Array.isArray(bl)) {
      for (const x of bl) {
        if (x && x.id && (x.title || x.name) && x.type !== undefined) {
          if (!boxes.has(x.id)) boxes.set(x.id, x.title || x.name);
        }
      }
    }
  }
}

const list = [...rows.values()];
console.log(`奖品记录: ${list.length} | 盲盒: ${boxes.size}`);

// 收集所有图片 URL
const imgUrls = new Set();
for (const g of list) {
  for (const k of ['goods_image', 'lottery_bg', 'odds_image_text', 'odds_image_bg_text', 'odds_lottery_bg_text']) {
    const v = g[k];
    if (typeof v === 'string' && /^https?:\/\//.test(v)) imgUrls.add(v);
  }
}
console.log(`涉及图片 URL: ${imgUrls.size}`);

// 按桶统计
const byHost = new Map();
for (const u of imgUrls) {
  const h = new URL(u).host;
  byHost.set(h, (byHost.get(h) || 0) + 1);
}
console.log('按桶分布:');
for (const [h, n] of [...byHost].sort((a, b) => b[1] - a[1])) console.log(`   ${String(n).padStart(4)}  ${h}`);

// odds_id → 等级名 映射
const oddsMap = new Map();
for (const g of list) {
  if (g.odds_id && g.odds_title_text != null) {
    if (!oddsMap.has(g.odds_id)) {
      oddsMap.set(g.odds_id, {
        id: g.odds_id,
        title: g.odds_title_text,
        sort: g.odds_sort_text,
        image: g.odds_image_text || null,
        image_bg: g.odds_image_bg_text || null,
        lottery_bg: g.odds_lottery_bg_text || null,
        box_id: g.blind_box_id,
      });
    }
  }
}
console.log(`\nodds_id 等级条目: ${oddsMap.size}`);

const out = {
  goods: list,
  odds: [...oddsMap.values()],
  boxes: [...boxes].map(([id, name]) => ({ id, name })),
  imageUrls: [...imgUrls],
};
fs.writeFileSync('E:/逆向/1/assets/data/source_goods.json', JSON.stringify(out, null, 1));
console.log('已写出 E:/逆向/1/assets/data/source_goods.json');
