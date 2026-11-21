/**
 * 从探查产物 net.json 中提取真实 API 响应，解析入库存表。
 *
 * 覆盖的端点（来自 67 个 H5 页面的实际网络请求）：
 *   /api/common/get_goods_list       → goods / goods_category
 *   /api/common/get_goods_menu       → goods_category
 *   /api/common/get_goods_info       → goods 详情
 *   /api/integral_points_goods/goods_list → integral_goods
 *   /api/integral_points_goods/get_categories → integral_goods_category
 *   /api/box/...                      → blind_box / blind_box_goods
 *
 * 用法：node import-api-data.js
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const ROOT = 'E:/逆向/1';
const PROBE = path.join(ROOT, 'src/probe/out/h5');
const db = new Database(path.join(ROOT, 'database/v6max.db'));
db.pragma('journal_mode = WAL');

const imageMap = fs.existsSync(path.join(ROOT, 'assets/data/image_map.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/image_map.json'), 'utf8'))
  : {};

function localUrl(u) {
  if (!u) return '';
  if (u.startsWith('/')) return u;
  const hit = imageMap[u];
  if (!hit) return u;
  const rel = typeof hit === 'string' ? hit : hit.webp;
  return rel ? '/assets/' + String(rel).replace(/\\/g, '/') : u;
}

/* ---------- 收集所有响应体 ---------- */
const responses = [];
for (const slug of fs.readdirSync(PROBE)) {
  const nf = path.join(PROBE, slug, 'net.json');
  if (!fs.existsSync(nf)) continue;
  let items;
  try { items = JSON.parse(fs.readFileSync(nf, 'utf8')); } catch { continue; }
  if (!Array.isArray(items)) continue;
  for (const it of items) {
    if (!it.url || it.status !== 200) continue;
    let body = it.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { continue; } }
    if (!body || typeof body !== 'object') continue;
    responses.push({ slug, url: it.url, method: it.method, body });
  }
}
console.log(`探查响应总数: ${responses.length}`);

/* ---------- 通用 upsert ---------- */
function upsert(table, rows, mapFn, pk = 'id') {
  if (!rows.length) return 0;
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const shared = [...new Set(rows.flatMap(r => Object.keys(mapFn(r))))].filter(c => cols.includes(c));
  if (!shared.length) return 0;
  const ph = shared.map(() => '?').join(',');
  const stmt = db.prepare(
    `INSERT INTO ${table} (${shared.map(c => `"${c}"`).join(',')}) VALUES (${ph})` +
    ` ON CONFLICT("${pk}") DO UPDATE SET ` +
    shared.filter(c => c !== pk).map(c => `"${c}"=excluded."${c}"`).join(',')
  );
  let n = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const o = mapFn(r);
      if (!o) continue;
      try { stmt.run(...shared.map(c => (o[c] === undefined ? null : o[c]))); n++; } catch { /* skip */ }
    }
  });
  tx();
  return n;
}

const R = { goods: 0, cat: 0, integral: 0, integralCat: 0, box: 0, boxGoods: 0, missImg: 0 };
const missImgs = new Set();

/* ---------- 1. 商城商品 ---------- */
const goodsRows = [];
for (const r of responses) {
  if (!/get_goods_list/.test(r.url)) continue;
  const d = r.body?.data;
  if (!Array.isArray(d)) continue;
  for (const g of d) {
    if (!g?.id) continue;
    goodsRows.push(g);
  }
}
console.log(`商城商品原始: ${goodsRows.length}`);
R.goods = upsert('goods', goodsRows, g => {
  const img = localUrl(g.image);
  if (g.image && img.startsWith('/assets/')) { } else if (g.image) { R.missImg++; missImgs.add(g.image); }
  return {
    id: g.id, category_id: g.pid, name: g.title, name_en: g.title_en, name_es: g.title_es,
    cover: img, cover_image: img, images: img,
    desc_text: g.content || '', desc_en: g.content_en || '', desc_es: g.content_es || '',
    price: Number(g.price || 0), integral_price: Number(g.integral_price ?? g.integral ?? 0),
    original_price: Number(g.original_price || 0), stock: g.stock,
    sales: Number(g.sales || 0), sales_count: Number(g.sales_count || 0),
    status: g.status ?? 1, sort: g.sort ?? 0,
    remark: [g.goods_type_text, g.goods_level_text, g.menu_text].filter(Boolean).join(' / '),
    created_at: g.create_time,
  };
});

/* ---------- 2. 商品分类 ---------- */
const catRows = [];
for (const r of responses) {
  if (!/get_goods_menu|get_goods_category/.test(r.url)) continue;
  const d = r.body?.data;
  if (!Array.isArray(d)) continue;
  for (const c of d) if (c?.id) catRows.push(c);
}
R.cat = upsert('goods_category', catRows, c => ({
  id: c.id, name: c.title || c.name, cover: localUrl(c.image),
  sort: c.sort, status: c.status ?? 1,
}));

/* ---------- 3. 积分商品 ---------- */
const intRows = [], intCatRows = [];
for (const r of responses) {
  if (/integral_points_goods\/goods_list/.test(r.url)) {
    const d = r.body?.data;
    if (Array.isArray(d)) for (const g of d) if (g?.id) intRows.push(g);
  }
  if (/integral_points_goods\/get_categories/.test(r.url)) {
    const d = r.body?.data;
    if (Array.isArray(d)) for (const c of d) if (c?.id) intCatRows.push(c);
  }
}
console.log(`积分商品: ${intRows.length}, 积分分类: ${intCatRows.length}`);
R.integral = upsert('integral_goods', intRows, g => ({
  id: g.id, pid: g.pid, name: g.title, title: g.title, name_en: g.title_en, title_es: g.title_es,
  image: localUrl(g.image), cover_image: localUrl(g.image),
  integral: Number(g.integral || g.price || 0), price: Number(g.price || 0),
  stock: g.stock, sort: g.sort, status: g.status, create_time: g.create_time, update_time: g.update_time,
}));
R.integralCat = upsert('integral_goods_category', intCatRows, c => ({
  id: c.id, pid: c.pid, name: c.title || c.name, title: c.title || c.name,
  image: localUrl(c.image), sort: c.sort, status: c.status,
}));

/* ---------- 4. 盲盒 + 奖品（若 API 直接给） ---------- */
for (const r of responses) {
  if (!/box|blind/.test(r.url)) continue;
  const d = r.body?.data;
  if (!d) continue;
  const list = Array.isArray(d) ? d : (d.list || d.rows || (d.id ? [d] : []));
  for (const b of list) {
    if (!b?.id) continue;
    const img = localUrl(b.image || b.cover_image || b.cover || '');
    R.box += upsert('blind_box', [b], x => ({
      id: x.id, name: x.title || x.name, title: x.title || x.name,
      name_en: x.title_en, name_es: x.title_es,
      cover_image: img, image: img, price: Number(x.price || 0),
      original_price: Number(x.original_price || 0), odds_group_id: x.odds_group_id,
      status: x.status ?? 1, sort: x.sort ?? 0, box_type: x.type ?? 'normal',
    }));
    const goods = b.goods || b.goods_list || b.prizes || [];
    if (Array.isArray(goods)) {
      R.boxGoods += upsert('blind_box_goods', goods, g => ({
        id: g.id, box_id: b.id, goods_name: g.title || g.name, name_en: g.title_en, name_es: g.title_es,
        goods_image: localUrl(g.image), image: localUrl(g.image),
        rate: Number(g.rate || 0), demo_rate: Number(g.demo_rate || 0), star_rate: Number(g.star_rate || 0),
        goods_level: g.goods_level || g.level, sort: g.sort ?? 0, status: g.status ?? 1,
      }), 'id');
    }
  }
}

/* ---------- 汇总 ---------- */
console.log('\n=== 导入结果 ===');
console.log('goods                :', R.goods);
console.log('goods_category       :', R.cat);
console.log('integral_goods       :', R.integral);
console.log('integral_goods_cat   :', R.integralCat);
console.log('blind_box(API)       :', R.box);
console.log('blind_box_goods(API) :', R.boxGoods);
console.log('缺图                 :', R.missImg);
if (missImgs.size) {
  console.log('\n缺图 URL（需追加采集）:');
  [...missImgs].slice(0, 10).forEach(u => console.log('  ', u.slice(0, 110)));
}

const stats = {};
for (const t of ['goods', 'goods_category', 'integral_goods', 'integral_goods_category',
  'blind_box', 'blind_box_goods', 'probability_version', 'member', 'sys_config']) {
  try { stats[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c; } catch { stats[t] = '-'; }
}
console.log('\n库内统计:', JSON.stringify(stats));
db.close();
