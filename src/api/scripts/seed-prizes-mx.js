// 奖池 500 SKU + 12 主题盒 seed（任务卡 J06 / M5+M13）
// 配比（CONTEXT 五节）：礼品卡/数字品 40% / 现金直出 25% / 大件 20% / 3C 10% / 文化品 5%
// 幂等：先清自建区（goods_category>=101、goods>=10000、blind_box>=8001 及其 blind_box_goods）再灌
// EV 红线 A2：逐盒 validateBoxEV，EV < price×1.02 时幂律指数 k 二分重调 odds 直至达标
// 用法：node scripts/seed-prizes-mx.js （需 MX_DB_PATH，见 init-mx-db.js 口径）
const { getDB, init } = require('../lib/db');
const fair = require('../services/fair');

// N54/v1.10（G-14）：生产环境拒跑单独执行——绕过初始化命令会得到没有估值来源的在售盒子。
// 经 init-mx-db.js 调用时带 MX_SEED_ALLOW_IN_PROD=1（初始化命令自身已在生产口令/流程校验之后）。
if (process.env.NODE_ENV === 'production' && process.env.MX_SEED_ALLOW_IN_PROD !== '1') {
  console.error('[seed-prizes-mx] FATAL: 生产环境禁止单独执行本种子（盒子必须先带来源导入估值再由后台上架）；请走 scripts/init-mx-db.js');
  process.exit(1);
}

let db = null;
function ensureDb() { if (!db) db = init(); return db; }

// ---------- 数据定义 ----------
// 礼品卡品牌 × 面值（分）：20 品牌 × 10 档 = 200
const GIFT_BRANDS = [
  { b: 'Amazon MX', ages: ['18-24', '25-34', '35-44', '45+'] },
  { b: 'Mercado Libre', ages: ['25-34', '35-44'] },
  { b: 'Steam', ages: ['18-24'] },
  { b: 'Google Play', ages: ['18-24'] },
  { b: 'Uber', ages: ['25-34'] },
  { b: 'Netflix', ages: ['18-24', '25-34'] },
  { b: 'Spotify', ages: ['18-24'] },
  { b: 'OXXO', ages: ['35-44', '45+'] },
  { b: 'Walmart', ages: ['35-44', '45+'] },
  { b: 'Bodega Aurrera', ages: ['45+'] },
  { b: 'Soriana', ages: ['35-44', '45+'] },
  { b: 'Chedraui', ages: ['35-44'] },
  { b: 'Cinemex', ages: ['18-24', '25-34'] },
  { b: 'Cinepolis', ages: ['18-24'] },
  { b: 'Liverpool', ages: ['25-34', '35-44'] },
  { b: 'Xbox', ages: ['18-24'] },
  { b: 'PlayStation Store', ages: ['18-24'] },
  { b: 'Nintendo eShop', ages: ['18-24'] },
  { b: 'DiDi', ages: ['25-34'] },
  { b: 'Rappi', ages: ['25-34'] },
];
const GIFT_DENOMS = [50, 100, 150, 200, 300, 500, 800, 1000, 1500, 2000]; // MX$

// 现金直出：125 档面值（分），几何分布 MX$20 → ~MX$5000（低档密、高档稀，贴合真实券面值）
const CASH_VALUES = Array.from({ length: 125 }, (_, k) =>
  Math.max(2000, Math.round((2000 * Math.pow(1.0452, k)) / 1000) * 1000)
); // MX$20..~MX$4800，取整到 10 比索

// 大件（分）：摩托/旅行/家电全套/超市年卡/家居
const BIG_ITEMS = [
  ['Moto Vento R3 150cc', 2200000, ['25-34']],
  ['Moto Itálika DM150', 1900000, ['35-44']],
  ['Moto Italika AT110', 1500000, ['25-34']],
  ['Moto Honda XR150L', 3400000, ['25-34']],
  ['Moto Carabela Vector 190', 2600000, ['18-24', '25-34']],
  ['Viaje a Cancún 4 días (2 pax)', 3200000, ['25-34', '35-44']],
  ['Viaje a Puerto Vallarta', 2600000, ['35-44']],
  ['Viaje a Oaxaca cultural', 1800000, ['25-34']],
  ['Viaje a Guadalajara', 1500000, ['35-44']],
  ['Viaje a Monterrey', 1400000, ['25-34']],
  ['Fin de semana en San Miguel de Allende', 1200000, ['35-44']],
  ['Refrigerador 14 pies', 1400000, ['35-44', '45+']],
  ['Estufa 4 quemadores', 700000, ['35-44', '45+']],
  ['Lavadora 18 kg', 1600000, ['35-44']],
  ['Pantalla 55" 4K', 1100000, ['25-34', '35-44']],
  ['Sala 3 piezas', 1500000, ['35-44']],
  ['Colchón matrimorial ortopédico', 900000, ['35-44', '45+']],
  ['Bicicleta de montaña', 450000, ['18-24', '25-34']],
  ['Tarjeta anual supermercado', 2400000, ['45+']],
  ['Tarjeta anual farmacia', 600000, ['45+']],
  ['Juego de comedor 6 sillas', 1700000, ['35-44', '45+']],
  ['Microondas 1.1 pies', 300000, ['45+']],
  ['Ventilador enfriador de aire', 550000, ['45+']],
  ['Boiler 30 litros', 480000, ['35-44']],
  ['Cocina integral modular', 2100000, ['35-44']],
];
const BIG_SUFFIX = ['', ' Plus', ' Deluxe', ' Premium', ' Ed. Limitada', ' Family', ' Compact', ' XL', ' Pro', ' Especial'];

// 3C（分）：50 个（8 型号 × 变体）
const TECH_ITEMS = [
  ['iPhone 17 Pro 256GB', 2999900],
  ['iPhone 17 Pro Max', 3499900],
  ['iPhone 17 128GB', 1999900],
  ['PS5 Slim Digital', 899900],
  ['PS5 Pro', 1899900],
  ['Xbox Series X', 999900],
  ['Nintendo Switch OLED', 749900],
  ['Apple Watch SE 3', 599900],
  ['AirPods Pro 3', 489900],
  ['MacBook Air M4', 2199900],
  ['iPad 11"', 699900],
  ['Samsung Galaxy S25', 1899900],
];
const TECH_SUFFIX = ['', ' + funda', ' + garantía extendida', ' color midnight', ' color blanco', ' Ed. Especial'];

// 文化品（分）：25 个
const CULTURAL_ITEMS = [
  ['Jersey Selección Mexicana local', 180000], ['Jersey Selección Mexicana visitante', 180000],
  ['Jersey Chivas 2026', 160000], ['Jersey América 2026', 160000], ['Jersey Cruz Azul', 150000],
  ['Jersey Tigres UANL', 150000], ['Jersey Rayados', 150000], ['Jersey Pumas', 140000],
  ['Jersey retro 1986', 280000], ['Chamarra de partido', 320000],
  ['Boletos Lucha Libre (2)', 80000], ['Boletos Chivas vs América (2)', 240000],
  ['Boletos partido Liga MX (2)', 120000], ['Experiencia Lucha Libre VIP', 150000],
  ['Tour Estadio Azteca (2)', 90000], ['Museo Futbol VIP', 70000],
  ['Alebrije artesanal Oaxaca', 130000], ['Talavera Puebla juego vasos', 60000],
  ['Charro hat artesanal', 110000], ['Rebozo artesanal', 90000],
  ['Boxer Selección Mexicana', 50000], ['Gorra oficial Liga MX', 55000],
  ['Bufanda Chivas', 52000], ['Balón firmado Liga MX', 220000], ['Balón adidas Mundial', 130000],
];

// ---------- 生成 500 SKU ----------
function buildSkus() {
  const skus = [];
  let id = 10000;

  // 1) 礼品卡 200（40%）
  for (const { b, ages } of GIFT_BRANDS) {
    for (const d of GIFT_DENOMS) {
      skus.push({
        category: 101, name: `Tarjeta ${b} $${d}`,
        msrp: d * 100, fulfill: 'digital', rate: 9200,
        deliverable: ['*'], stock: -1, age: ages[0] === '18-24' ? '18-24' : ages[Math.floor(d / 350) % ages.length] || 'all',
        special: null,
      });
    }
  }
  // 2) 现金直出 125（25%）
  for (const v of CASH_VALUES) {
    skus.push({
      category: 102, name: `Saldo SPEI MX$${v / 100}`,
      msrp: v, fulfill: 'digital', rate: 9000, deliverable: ['*'], stock: -1,
      age: 'all', special: 'cash_direct', // N06/G-28：现金直出回购率 9000
    });
  }
  // 3) 大件 100（20%）
  BIG_ITEMS.forEach(([name, msrp, ages], i) => {
    for (let k = 0; k < 4; k++) {
      skus.push({
        category: 103, name: name + (BIG_SUFFIX[(i + k) % BIG_SUFFIX.length]),
        msrp: Math.round(msrp * (1 + k * 0.12)), fulfill: 'dropship', rate: 8500,
        deliverable: ['MX'], stock: -1, age: ages[k % ages.length], special: null,
      });
    }
  });
  // 4) 3C 50（10%）
  TECH_ITEMS.forEach(([name, msrp], i) => {
    const cnt = i < 1 ? 6 : 4; // 1×6+11×4=50，总 SKU 恰 500
    for (let k = 0; k < cnt; k++) {
      skus.push({
        category: 104, name: name + (TECH_SUFFIX[k % TECH_SUFFIX.length]),
        msrp: Math.round(msrp * (1 + k * 0.05)), fulfill: 'stock', rate: 8000,
        deliverable: ['MX'], stock: 3 + (k % 3), age: i < 8 ? '18-24' : '25-34', special: null,
      });
    }
  });
  // 5) 文化品 25（5%）
  for (const [name, msrp] of CULTURAL_ITEMS) {
    skus.push({
      category: 105, name, msrp, fulfill: 'dropship', rate: 8500,
      deliverable: ['MX'], stock: -1, age: 'all', special: null,
    });
  }
  return skus.map((s) => ({ ...s, id: id++ }));
}

// ---------- 盒定义（12 盒，五档价格全含）----------
const BOXES = [
  { id: 8001, name: 'Caja Gamer', price: 29900, ages: ['18-24'], cats: [101, 104], cash: 1, n: 10, big: 1 },
  { id: 8002, name: 'Caja Setup Pro', price: 99900, ages: ['18-24'], cats: [101, 104], cash: 1, n: 9, big: 1 },
  { id: 8003, name: 'Caja Viaje', price: 49900, ages: ['25-34'], cats: [101, 103], cash: 2, n: 10, big: 1 },
  { id: 8004, name: 'Caja Urbana', price: 19900, ages: ['25-34'], cats: [101], cash: 2, n: 9, big: 0 },
  { id: 8005, name: 'Caja Familia', price: 49900, ages: ['35-44'], cats: [101, 103], cash: 2, n: 10, big: 1 },
  { id: 8006, name: 'Caja Hogar', price: 99900, ages: ['35-44'], cats: [103], cash: 1, n: 9, big: 1 },
  { id: 8007, name: 'Caja Hogar Plus', price: 299900, ages: ['45+'], cats: [103], cash: 2, n: 12, big: 2 },
  { id: 8008, name: 'Caja Sereno', price: 19900, ages: ['45+'], cats: [101, 105], cash: 2, n: 9, big: 0 },
  { id: 8009, name: 'Caja Cash Directo', price: 9900, ages: ['all'], cats: [102], cash: 12, n: 12, big: 0 },
  { id: 8010, name: 'Caja Cash Premium', price: 299900, ages: ['all'], cats: [102], cash: 11, n: 11, big: 0 },
  { id: 8011, name: 'Caja Sorpresa MX', price: 49900, ages: ['all'], cats: [101, 103, 105], cash: 2, n: 14, big: 1 },
  { id: 8012, name: 'Caja Leyenda', price: 299900, ages: ['all'], cats: [104, 103], cash: 1, n: 10, big: 1 },
];

// 从 SKU 池选盒内物品并解 odds：幂律 odds ∝ 1/value^k，二分 k 使 EV→target
function pickItems(skus, box) {
  const P = box.price;
  const pool = skus.filter((s) => {
    if (s.special === 'cash_direct') return false;
    if (box.ages[0] === 'all') return s.age === 'all' || box.cats.includes(s.category);
    return box.ages.includes(s.age) || s.age === 'all';
  });
  const cashPool = skus.filter((s) => s.special === 'cash_direct' && s.msrp >= P * 0.5 && s.msrp <= P * 6);
  const picked = [];
  const used = new Set();
  const take = (arr) => {
    const cand = arr.filter((s) => !used.has(s.id) && s.msrp >= P * 0.05 && s.msrp <= P * 40); // N06：下限 0.05P——保留便宜锚品使 EV 可压到 1.025P
    if (!cand.length) return null;
    const s = cand[Math.floor(Math.random() * cand.length)];
    used.add(s.id);
    return s;
  };
  for (let i = 0; i < box.cash && cashPool.length; i++) { const s = take(cashPool); if (s) picked.push(s); }
  // 大奖 1-2 个（3C 或大件，价值 ~P×8..30）
  for (let i = 0; i < box.big; i++) {
    const jackpot = pool.filter((s) => s.msrp >= P * 8 && s.msrp <= P * 40);
    const s = take(jackpot.length ? jackpot : pool);
    if (s) picked.push(s);
  }
  // 中低价值填充至 n 个
  while (picked.length < box.n) {
    const s = take(pool);
    if (!s) break;
    picked.push(s);
  }
  if (picked.length < 8) {
    const filler = skus.filter((s) => s.special === 'cash_direct' && !used.has(s.id)).slice(0, 8 - picked.length);
    filler.forEach((s) => { used.add(s.id); picked.push(s); });
  }
  // N06/G-28：可行性锚——必须有一个 msrp ≤ 0.7P 的锚品，否则 EV 压不到 1.025P（回收后期望会破 0.95P 上限）
  if (!picked.some((s) => s.msrp <= P * 0.7)) {
    const anchorCand = skus.filter((s) => !used.has(s.id) && s.msrp <= P * 0.7).sort((a, b) => a.msrp - b.msrp)[0];
    if (anchorCand) { used.add(anchorCand.id); picked.push(anchorCand); }
  }
  return picked;
}

function solveOdds(items, price) {
  // N06/G-28：目标 EV=price×1.025——须同时满足 EV≥1.02P（验收）与 回购后期望 ≤0.95P
  //（回购率上限 9200bps → recEV ≤ EV×0.92 ≤ 0.943P）；原 1.08 目标会突破回购上限
  const target = price * 1.025;
  const evAt = (k) => {
    // Scale by the box price before exponentiation. Using raw cent values
    // underflows for the large k values needed by mixed low/high-value pools,
    // collapsing all odds onto one item and making EV/recEV non-deterministic.
    const w = items.map((it) => Math.exp(-k * Math.log(it.msrp / price)));
    const tot = w.reduce((a, b) => a + b, 0);
    return items.reduce((s, it, i) => s + (w[i] / tot) * it.msrp, 0);
  };
  let lo = 0.3, hi = 40.0; // k 越大越压低 EV（N06：上限 40——同质价格选品需要大 k 才能压到 1.025P）
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (evAt(mid) > target) lo = mid; else hi = mid;
  }
  const k = (lo + hi) / 2;
  const w = items.map((it) => Math.exp(-k * Math.log(it.msrp / price)));
  const tot = w.reduce((a, b) => a + b, 0);
  const bps = items.map((it, i) => Math.max(1, Math.round((w[i] / tot) * 10000)));
  // 闭合 Σ=10000（差额归 bps 最大的物品）
  let diff = 10000 - bps.reduce((a, b) => a + b, 0);
  const maxIdx = bps.indexOf(Math.max(...bps));
  bps[maxIdx] += diff;
  if (bps[maxIdx] < 1) bps[maxIdx] = 1;
  return bps;
}

function tuneBox(items, price) {
  let bps = solveOdds(items, price);
  const evOf = () => Math.floor(items.reduce((s, it, i) => s + bps[i] * it.msrp, 0) / 10000);
  for (let retry = 0; retry < 200 && evOf() < price * 1.02; retry++) {
    // 10bps 从最便宜物品挪给最贵物品
    const cheapIdx = bps.findIndex((b) => Math.max(...bps) >= 0);
    let donor = bps.map((b, i) => [b, i]).sort((a, b) => items[a[1]].msrp - items[b[1]].msrp || bps[b[1]] - bps[a[1]])[0];
    let recv = bps.map((b, i) => [b, i]).sort((a, b) => items[b[1]].msrp - items[a[1]].msrp)[0];
    if (bps[donor[1]] <= 1) {
      const alt = bps.map((b, i) => [b, i]).filter(([b, i]) => b > 1 && items[i].msrp < items[recv[1]].msrp)
        .sort((a, b) => items[a[1]].msrp - items[b[1]].msrp)[0];
      if (!alt) break;
      donor = alt;
    }
    const move = Math.min(50, bps[donor[1]] - 1);
    bps[donor[1]] -= move;
    bps[recv[1]] += move;
  }
  return bps;
}

// ---------- 执行 ----------
function main() {
  const db = ensureDb();
  console.log('[seed-prizes-mx] 清理自建区...');
  db.exec('DELETE FROM blind_box_goods WHERE box_id >= 8001');
  db.exec('DELETE FROM blind_box WHERE id >= 8001');
  db.exec('DELETE FROM goods WHERE id >= 10000');
  db.exec('DELETE FROM goods_category WHERE id >= 101');

  const cats = [
    [101, 'Tarjetas de regalo', 'Tarjetas de regalo y productos digitales'], [102, 'Efectivo directo', 'Efectivo directo'],
    [103, 'Artículos premium', 'Artículos premium'], [104, 'Electrónicos', 'Electrónicos destacados'],
    [105, 'Cultura Mexicana', 'Cultura mexicana'],
  ];
  for (const [id, name, desc] of cats) {
    db.prepare('INSERT INTO goods_category (id,name,remark,sort,status,parent_id) VALUES (?,?,?,?,1,0)').run(id, name, desc, 100);
  }

  const skus = buildSkus();
  console.log('[seed-prizes-mx] SKU 总数:', skus.length, '（要求 500）');
  if (skus.length !== 500) throw new Error('SKU 总数不是 500: ' + skus.length);

  const insCat = db.prepare('INSERT INTO goods (id,category_id,name,price,stock,status,sort,desc_text,deliverable_countries,fulfill_type,cashout_rate,msrp_mx,stock_qty,age_affinity,special) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for (const s of skus) {
    insCat.run(s.id, s.category, s.name, s.msrp / 100, -1, 1, 100, s.name + ' · premio real',
      JSON.stringify(s.deliverable), s.fulfill, s.rate, s.msrp, s.stock, s.age, s.special);
  }

  const mix = {};
  for (const s of skus) mix[s.category] = (mix[s.category] || 0) + 1;
  console.log('[seed-prizes-mx] 配比:', JSON.stringify(mix));

  const insBox = db.prepare("INSERT INTO blind_box (id,name,box_type,price,odds_group_id,stock,status,sort,extra_config,desc_text) VALUES (?,?,?,?,NULL,-1,1,?,?,'Caja misteriosa · premios reales')");
  const insBg = db.prepare("INSERT INTO blind_box_goods (box_id,goods_name,goods_image,goods_level,rate,prize_value,status,mx_meta) VALUES (?,?,?,?,?,?,1,?)");
  let allPass = true;
  for (const box of BOXES) {
    const items = pickItems(skus, box);
    const bps = tuneBox(items, box.price);
    const mxItems = items.map((it, i) => ({
      odds_bps: bps[i], value: it.msrp,
    }));
    const evr = fair.validateBoxEV({ price: box.price, items: mxItems });
    // N06：回购后期望（rate 取 SKU 回购率；recEV ≤ 0.95×price）
    const recEv = Math.floor(items.reduce((s2, it, i2) => s2 + bps[i2] * it.msrp * (it.rate / 10000), 0) / 10000); // rate 为 bps
    const cap = Math.floor(box.price * 0.95);
    const pass = evr.ok && evr.ev >= box.price * 1.02 && recEv <= cap;
    if (!pass) allPass = false;
    console.log(`[盒 ${box.id}] ${box.name} price=${box.price} EV/P=${(evr.ev / box.price).toFixed(3)} recEV/P=${(recEv / box.price).toFixed(3)} Σbps=${bps.reduce((a,b)=>a+b,0)} items=${items.length} ${pass ? 'PASS' : 'FAIL'}`);

    insBox.run(box.id, box.name, 'normal', box.price / 100, box.id,
      JSON.stringify({ mx: { price_cents: box.price, guarantee: { enabled: true, max_draws: 30, top_percent: 20 } } }));
    items.forEach((it, i) => {
      insBg.run(box.id, it.name, '', it.fulfill === 'stock' ? 'SSR' : it.special === 'cash_direct' ? 'CASH' : 'SR',
        bps[i] / 100, it.msrp / 100,
        JSON.stringify({
          goods_id: it.id, value_cents: it.msrp, odds_bps: bps[i],
          fulfill_type: it.fulfill, cashout_rate_bps: it.rate,
          deliverable_countries: it.deliverable, special: it.special, age_affinity: it.age,
        }));
    });
  }

  // 自检断言
  const cnt = db.prepare('SELECT count(*) c FROM goods WHERE id >= 10000').get().c;
  const boxCnt = db.prepare('SELECT count(*) c FROM blind_box WHERE id >= 8001').get().c;
  const bgs = db.prepare('SELECT box_id, mx_meta FROM blind_box_goods WHERE box_id >= 8001').all();
  const sumByBox = {};
  for (const r of bgs) {
    const mx = JSON.parse(r.mx_meta);
    sumByBox[r.box_id] = (sumByBox[r.box_id] || 0) + mx.odds_bps;
  }
  const badSum = Object.entries(sumByBox).filter(([b, s]) => s !== 10000);
  const ageBoxes = db.prepare("SELECT count(DISTINCT id) c FROM blind_box WHERE id >= 8001").get().c;
  console.log('[seed-prizes-mx] 自检: goods=' + cnt, 'boxes=' + boxCnt, 'Σbps异常盒=' + badSum.length, '全盒保底配置=YES');
  console.log('[seed-prizes-mx] 每盒两比值（期望价值÷售价 | 回购后期望÷售价）见上 12 行 [盒 …] 行');
  if (cnt !== 500 || boxCnt !== 12 || badSum.length || !allPass) {
    console.error('[seed-prizes-mx] 自检 FAIL');
    process.exit(1);
  }
  console.log('[seed-prizes-mx] OK（全部盒 EV≥price×1.02 PASS）');
}

if (require.main === module) main();
module.exports = { main };
