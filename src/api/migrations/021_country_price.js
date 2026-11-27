/**
 * MX 二开迁移 021：country_price / goods_price 国别定价表（LOOP-E09 / D-E2 冻结决策）
 * 每国独立定价（MX 不落表=走现行 mx 配置零漂移；CO/CL/PE seed 由 MXN 现值按静态参考汇率换算取整）
 * 玩法房间表加 country 列（房间币种锁 = 创建者国别，跨币参战按房间金额扣款）
 * 运行：node migrations/021_country_price.js
 */
const MOCK_RATES = { MXN: 18.5, COP: 3950, CLP: 950, PEN: 3.75 }; // 1 USD = X 本币（与 fx-sync 同源）

function friendlyRound(code, minor) {
  // 整数友好值：COP 取整千、CLP 取整百、PEN(2位) 取整 0.5（minor 50）
  if (code === 'COP') return Math.round(minor / 1000) * 1000;
  if (code === 'CLP') return Math.round(minor / 100) * 100;
  if (code === 'PEN') return Math.round(minor / 50) * 50;
  return Math.round(minor);
}

function convertFromMx(code, mxMinor) {
  // code=国别（CO/CL/PE）→ 先映射币种再查汇率（MOCK_RATES 键=币种）
  const cc = require('../lib/currency').COUNTRY_CURRENCY[code] || code;
  const major = mxMinor / 100; // MXN minor → 元
  const targetMajor = (major / MOCK_RATES.MXN) * MOCK_RATES[cc]; // → 本币元
  const targetMinor = cc === 'COP' || cc === 'CLP' ? targetMajor : targetMajor * 100;
  return friendlyRound(cc, targetMinor);
}

function mxBoxPrice(db, box) {
  try { const mx = JSON.parse(box.extra_config || '{}').mx; if (mx && mx.price_cents) return mx.price_cents; } catch { /* fall */ }
  return Math.round((box.price || 0) * 100);
}

function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS country_price (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    box_id INTEGER NOT NULL,
    country TEXT NOT NULL,
    price_minor BIGINT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(box_id, country)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods_price (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bg_id INTEGER NOT NULL,
    country TEXT NOT NULL,
    value_minor BIGINT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(bg_id, country)
  )`);
  // 房间币种锁列（D-E9 决策：房间金额币种=创建者国别；存量回填 MX）
  for (const t of ['mx_br_room', 'mx_battle_room']) {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    if (!cols.length) continue; // 表未建（测试夹具按需）
    if (!cols.includes('country')) db.exec(`ALTER TABLE ${t} ADD COLUMN country TEXT DEFAULT 'MX'`);
    db.prepare(`UPDATE ${t} SET country = 'MX' WHERE country IS NULL`).run();
  }
  // seed：CO/CL/PE 由 MXN 现值换算（重跑幂等：INSERT OR IGNORE——运营改价后重跑不覆盖）
  const boxes = db.prepare('SELECT id, price, extra_config FROM blind_box WHERE id >= 8001 AND status = 1').all().filter((b) => {
    try { const mx = JSON.parse(b.extra_config || '{}').mx; return !!(mx && mx.price_cents); } catch { return false; }
  });
  let seeded = 0;
  const insP = db.prepare("INSERT OR IGNORE INTO country_price (box_id, country, price_minor) VALUES (?, ?, ?)");
  const insG = db.prepare("INSERT OR IGNORE INTO goods_price (bg_id, country, value_minor) VALUES (?, ?, ?)");
  const bgs = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL').all();
  for (const b of boxes) {
    const mxPrice = mxBoxPrice(db, b);
    for (const cc of ['CO', 'CL', 'PE']) { insP.run(b.id, cc, convertFromMx(cc, mxPrice)); seeded++; }
  }
  for (const g of bgs) {
    let v = 0;
    try { v = Number(JSON.parse(g.mx_meta).value_cents) || 0; } catch { continue; }
    if (v <= 0) continue;
    for (const cc of ['CO', 'CL', 'PE']) { insG.run(g.id, cc, convertFromMx(cc, v)); seeded++; }
  }
  return { ok: true, tables: ['country_price', 'goods_price'], seeded };
}

module.exports = runMigration;

if (require.main === module) {
  const path = require('path');
  const Database = require('better-sqlite3');
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(1);
  }
  const dbPath = process.env.MX_DB_PATH;
  const db = new Database(dbPath);
  db.pragma('legacy_alter_table = ON');
  const r = runMigration(db);
  console.log('[init-mx-db] 021 迁移:', JSON.stringify(r));
}
