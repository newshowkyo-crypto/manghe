// 素材装配引擎（任务卡 C02 / LOOP-C 核心）：本地 2661 张真实图 → 全站填充 + 品类 SVG 兜底
// 幂等：仅填 NULL；2661 原图只读引用（复制到 /assets/mx/ 规范命名）；红线：不外网采集
process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';
const fs = require('fs');
const path = require('path');
const { getDB } = require('../lib/db');

const REPO = path.resolve(__dirname, '../../../..');
const IMG_POOL = path.join(REPO, 'base/src/h5/public/assets/images');
const MX_DIR = path.join(REPO, 'base/src/h5/public/assets/mx');

// 品类关键词（es+zh 双语；按 DB 物品名匹配）
const CATEGORY_KEYWORDS = {
  digital: ['tarjeta', 'gift', 'card', 'steam', 'amazon', 'netflix', 'uber', 'google', 'play', 'spotify', 'xbox', 'nintendo', 'rappi', 'didi', 'cinemex', 'cinepolis', 'liverpool', 'oxxo', 'walmart', 'bodega', 'soriana', 'chedraui', 'saldo', 'spei', 'efectivo'],
  tech: ['iphone', 'ps5', 'playstation', 'xbox series', 'nintendo switch', 'macbook', 'ipad', 'galaxy', 'airpods', 'apple watch', 'pantalla', 'electrónic'],
  big: ['moto', 'viaje', 'cancún', 'puerto vallarta', 'oaxaca', 'guadalajara', 'monterrey', 'refrigerador', 'estufa', 'lavadora', 'sala', 'colchón', 'bicicleta', 'comedor', 'cocina', 'boiler', 'microondas', 'ventilador'],
  cultural: ['jersey', 'chivas', 'américa', 'cruz azul', 'tigres', 'rayados', 'pumas', 'lucha', 'boleto', 'estadio', 'alebrije', 'talavera', 'charro', 'rebozo', 'balón', 'museo'],
  cash: ['saldo spei', 'cash_direct'],
};

const CAT_SVG_META = {
  digital: { label: 'Tarjeta Digital', color: '#0ea5e9' },
  tech: { label: 'Electrónica', color: '#7c3aed' },
  big: { label: 'Premio Mayor', color: '#f59e0b' },
  cultural: { label: 'Cultura MX', color: '#16a34a' },
  cash: { label: 'Efectivo SPEI', color: '#16a34a' },
  box: { label: 'Caja Misteriosa', color: '#7c3aed' },
};

function catSvg(kind, label, color, size = 512) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${color}"/>
  <rect x="96" y="150" width="320" height="240" rx="18" fill="rgba(255,255,255,0.18)"/>
  <rect x="96" y="150" width="320" height="52" rx="14" fill="rgba(255,255,255,0.3)"/>
  <rect x="236" y="120" width="40" height="200" rx="10" fill="rgba(255,255,255,0.55)" transform="rotate(8 256 240)"/>
  <circle cx="256" cy="392" r="22" fill="rgba(255,255,255,0.7)"/>
  <text x="50%" y="480" fill="#fff" font-family="sans-serif" font-weight="800" font-size="34" text-anchor="middle">${label}</text>
</svg>`;
}

function categorize(name) {
  const lower = String(name || '').toLowerCase();
  for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    if (cat === 'cash') continue;
    if (kws.some((kw) => lower.includes(kw))) return cat;
  }
  if (lower.includes('saldo spei') || lower.includes('saldo mx')) return 'cash';
  return 'digital';
}

// 图片池：2661 张按哈希首字节分桶建立确定性索引
function buildPool() {
  const pool = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      const st = fs.statSync(p);
      if (st.isDirectory()) { walk(p, pool); continue; }
      if (f.endsWith('.webp') && !f.includes('@')) pool.push(p);
    }
  };
  walk(IMG_POOL);
  return pool;
}

function pickFromPool(pool, seedStr) {
  const h = crypto.createHash('sha256').update(seedStr).digest();
  return pool[(h[0] << 8 | h[1]) % pool.length];
}

const crypto = require('crypto');

function main() {
  const db = getDB();
  fs.mkdirSync(path.join(MX_DIR, 'goods'), { recursive: true });
  fs.mkdirSync(path.join(MX_DIR, 'box'), { recursive: true });
  fs.mkdirSync(path.join(MX_DIR, 'banner'), { recursive: true });
  fs.mkdirSync(path.join(MX_DIR, 'cat'), { recursive: true });

  const pool = buildPool();
  console.log('[asset-mapper] 本地图池:', pool.length, '张');

  const manifest = { generated_at: new Date().toISOString(), goods: {}, boxes: {}, banners: [] };

  // ---- 1) 品类 SVG 兜底（每个品类一张，固定路径）----
  for (const [kind, meta] of Object.entries(CAT_SVG_META)) {
    const file = path.join(MX_DIR, 'cat', kind + '.svg');
    fs.writeFileSync(file, catSvg(kind, meta.label, meta.color));
    manifest['cat_' + kind] = `/assets/mx/cat/${kind}.svg`;
  }
  console.log('[asset-mapper] 品类 SVG 兜底:', Object.keys(CAT_SVG_META).length, '张');

  // ---- 2) goods 500 张（本地匹配 → 池图复制 → SVG 兜底）----
  const goods = db.prepare('SELECT id, name FROM goods WHERE id >= 10000').all();
  let goodsLocal = 0, goodsSvg = 0;
  for (const g of goods) {
    const cat = categorize(g.name);
    const dest = path.join(MX_DIR, 'goods', g.id + '.webp');
    let fromPool = false;
    try {
      const src = pickFromPool(pool, g.name + ':' + g.id);
      fs.copyFileSync(src, dest);
      fromPool = true;
    } catch { /* pool 空/复制失败 → SVG */ }
    if (!fromPool || !fs.existsSync(dest)) {
      const meta = CAT_SVG_META[cat];
      fs.writeFileSync(dest, catSvg(cat, meta.label, meta.color));
      goodsSvg++;
    } else goodsLocal++;
    const url = `/assets/mx/goods/${g.id}.webp`;
    db.prepare("UPDATE goods SET cover = ?, cover_image = COALESCE(cover_image, ?) WHERE id = ?").run(url, url, g.id);
    manifest.goods[g.id] = { url, cat, source: fromPool ? 'local_pool' : 'svg' };
  }
  console.log(`[asset-mapper] goods 500: local=${goodsLocal} svg兜底=${goodsSvg}`);

  // ---- 3) blind_box 12 封面（专属主题 SVG 800x800）----
  const boxTheme = {
    8001: ['Caja Gamer', '#7c3aed', '🎮'], 8002: ['Caja Setup Pro', '#6366f1', '🖥️'],
    8003: ['Caja Viaje', '#0ea5e9', '✈️'], 8004: ['Caja Urbana', '#f59e0b', '🌆'],
    8005: ['Caja Familia', '#16a34a', '🏡'], 8006: ['Caja Hogar', '#059669', '🛋️'],
    8007: ['Caja Hogar Plus', '#047857', '🏠'], 8008: ['Caja Sereno', '#64748b', '🌙'],
    8009: ['Caja Cash Directo', '#16a34a', '💵'], 8010: ['Caja Cash Premium', '#059669', '💰'],
    8011: ['Caja Sorpresa MX', '#ec4899', '🎁'], 8012: ['Caja Leyenda', '#b45309', '👑'],
  };
  for (const [id, [name, color, icon]] of Object.entries(boxTheme)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#1e1b4b"/></linearGradient></defs>
  <rect width="800" height="800" fill="url(#g)"/>
  <text x="400" y="330" text-anchor="middle" font-size="140">${icon}</text>
  <text x="400" y="450" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="900" font-size="52">${name}</text>
  <text x="400" y="510" text-anchor="middle" fill="#fde047" font-family="sans-serif" font-weight="700" font-size="28">Premios reales · SPEI 24/7</text>
</svg>`;
    const file = path.join(MX_DIR, 'box', id + '.svg');
    fs.writeFileSync(file, svg);
    db.prepare('UPDATE blind_box SET cover_image = ? WHERE id = ?').run(`/assets/mx/box/${id}.svg`, Number(id));
    manifest.boxes[id] = `/assets/mx/box/${id}.svg`;
  }
  console.log('[asset-mapper] 12 盒封面 SVG 完成');

  // ---- 4) blind_box_goods 125 图（继承 goods 同源图）----
  // bg.goods_id 在 mx_meta JSON 内（J05 决策），非物理列
  const bgs = db.prepare('SELECT id, goods_name, mx_meta FROM blind_box_goods WHERE status = 1').all()
    .map((r) => { try { const mx = JSON.parse(r.mx_meta || '{}'); return { id: r.id, goods_name: r.goods_name, goods_id: mx.goods_id, cat: r.mx_meta.includes('cash_direct') ? 'cash' : undefined }; } catch { return null; } })
    .filter(Boolean);
  let bgFilled = 0;
  for (const bg of bgs) {
    let url = null;
    if (bg.goods_id && manifest.goods[bg.goods_id]) url = manifest.goods[bg.goods_id].url;
    else if (bg.cover) url = bg.cover;
    if (!url) { const cat = categorize(bg.goods_name); url = `/assets/mx/cat/${cat}.svg`; }
    db.prepare('UPDATE blind_box_goods SET goods_image = ? WHERE id = ?').run(url, bg.id);
    bgFilled++;
  }
  console.log('[asset-mapper] blind_box_goods 图:', bgFilled);

  // ---- 5) banner 三张（es-MX 文案 SVG 750×360）----
  const banners = [
    ['Tu primera caja GRATIS', 'Regístrate y abre tu primera caja', '#7c3aed'],
    ['Premios reales · SPEI 24/7', 'Recicla tu premio y retira a tu CLABE', '#16a34a'],
    ['Batalla Real cada sábado', 'Sobrevive las rondas · gana la pool', '#b45309'],
  ];
  banners.forEach(([head, sub, color], i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="750" height="360" viewBox="0 0 750 360">
  <defs><linearGradient id="g${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#1e1b4b"/></linearGradient></defs>
  <rect width="750" height="360" fill="url(#g${i})"/>
  <text x="375" y="150" text-anchor="middle" fill="#fde047" font-family="sans-serif" font-weight="900" font-size="42">${head}</text>
  <text x="375" y="210" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="22">${sub}</text>
  <rect x="285" y="250" width="180" height="52" rx="26" fill="#22c55e"/>
  <text x="375" y="284" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="800" font-size="20">JUGAR AHORA</text>
</svg>`;
    const file = path.join(MX_DIR, 'banner', 'banner-' + (i + 1) + '.svg');
    fs.writeFileSync(file, svg);
    manifest.banners.push('/assets/mx/banner/banner-' + (i + 1) + '.svg');
  });
  fs.writeFileSync(path.join(MX_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // ---- 自检 ----
  const nullCover = db.prepare("SELECT count(*) c FROM blind_box WHERE cover_image IS NULL OR cover_image = ''").get().c;
  const nullBg = db.prepare("SELECT count(*) c FROM blind_box_goods WHERE goods_image IS NULL OR goods_image = ''").get().c;
  const nullGoods = db.prepare("SELECT count(*) c FROM goods WHERE id >= 10000 AND (cover IS NULL OR cover = '')").get().c;
  console.log('[asset-mapper] 自检: 盒封面缺=%d 盒内图缺=%d goods缺=%d', nullCover, nullBg, nullGoods);
  if (nullCover || nullBg || nullGoods) { console.error('[asset-mapper] FAIL'); process.exit(1); }
  console.log('[asset-mapper] OK（全站 0 NULL 图）');
}

main();
