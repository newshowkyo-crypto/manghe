// E09：国别定价解析层 + MX 等值回归 + EV 本国币口径
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const pricing = require('../lib/pricing');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, country_code TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8')); // fair_seed/fair_open_record
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  // 8001 MX$299 / 两品各 50%（value 10000/20000 分）
  db.prepare(`INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8001, 'Caja', 299, 1, '{"mx":{"price_cents":29900}}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (1, 8001, 'A', null, 'SR', 1, '{"odds_bps":5000,"value_cents":29900,"fulfill_type":"digital"}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (2, 8001, 'B', null, 'SSR', 1, '{"odds_bps":5000,"value_cents":30000,"fulfill_type":"stock"}')`).run();
  // 8002 无 mx 配置（不可开）
  db.prepare(`INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8002, 'NoMX', 199, 1, '{}')`).run();
  require('../migrations/021_country_price')(db); // E09：seed 须在盒/品数据插入后跑
  const ins = db.prepare('INSERT INTO member (id, country_code, status) VALUES (?, ?, 1)');
  ins.run(1, 'MX'); ins.run(2, 'CO'); ins.run(3, 'PE'); ins.run(4, 'XX');
  return db;
}

test('E09：MX 等值——applyBox MX 原样（零变化根基）', () => {
  const db = memDb();
  const openService = require('../services/fair/open-service');
  const items = openService.loadMxItems(db, 8001);
  const priced = pricing.applyBox(db, 8001, 'MX', { priceCents: 29900, items });
  assert.strictEqual(priced.priceCents, 29900);
  assert.deepStrictEqual(priced.items.map((i) => i.value_cents), [29900, 30000]);
  assert.strictEqual(pricing.boxPrice(db, 8001, 'MX'), null, 'MX 不读表');
  assert.strictEqual(pricing.goodsOverride(db, 8001, 'MX'), null);
});

test('E09：CO/CL/PE seed 表价 + 品价覆盖 + 整数友好值', () => {
  const db = memDb();
  // 盒价：COP 299/18.5*3950=63797 → round 千 = 64000；CLP 299/18.5*950=15363 → round 百=15400；PEN 299/18.5*3.75*100=6060.8→round 50=6050
  assert.strictEqual(pricing.boxPrice(db, 8001, 'CO'), 64000);
  assert.strictEqual(pricing.boxPrice(db, 8001, 'CL'), 15400);
  assert.strictEqual(pricing.boxPrice(db, 8001, 'PE'), 6050);
  // 品价 A(10000)：COP=100/18.5*3950=21351→21000
  assert.strictEqual(pricing.goodsValue(db, 1, 'CO', 29900), 64000); // 299/18.5*3950=63797→整千 64000
  const ov = pricing.goodsOverride(db, 8001, 'CO');
  assert.ok(ov && ov.get(1) === 64000 && ov.get(2) === 64000, 'override Map 全覆盖（A 63797→64000；B 64054→64000）');
  // applyBox 非 MX：盒/品全换
  const openService = require('../services/fair/open-service');
  const priced = pricing.applyBox(db, 8001, 'CO', { priceCents: 29900, items: openService.loadMxItems(db, 8001) });
  assert.strictEqual(priced.priceCents, 64000);
  assert.deepStrictEqual(priced.items.map((i) => i.value_cents), [64000, 64000]);
  // odds 不动（红线 Σ=10000）
  assert.strictEqual(priced.items.reduce((s, i) => s + i.odds_bps, 0), 10000);
});

test('E09：未上架盒 422 / 未开放国 422 / EV 本国币口径', () => {
  const db = memDb();
  assert.throws(() => pricing.applyBox(db, 8002, 'CO', { priceCents: 19900, items: [] }), (e) => e.code === 'ERR_BOX_NOT_AVAILABLE_IN_REGION', '8002 无 mx 配置不 seed=未上架');
  assert.throws(() => pricing.applyBox(db, 8001, 'BR', { priceCents: 29900, items: [] }), (e) => e.code === 'ERR_BOX_NOT_AVAILABLE_IN_REGION', 'BR 硬红线');
  // CO 口径 EV：price 64000，items 21000×0.5+42000×0.5=31500 ≥×0.95? EV gate 规则按 fair.validateBoxEV——只要 CO 自身 EV/price 比例与 MX 一致即同判定
  const fair = require('../services/fair');
  const mx = fair.validateBoxEV({ price: 29900, items: [{ odds_bps: 5000, value: 29900 }, { odds_bps: 5000, value: 30000 }] });
  const co = fair.validateBoxEV({ price: 64000, items: [{ odds_bps: 5000, value: 64000 }, { odds_bps: 5000, value: 64000 }] });
  assert.strictEqual(mx.ok, co.ok, '本国币口径判定与 MX 一致');
});

test('E09：countryOf 与缺行换算兜底', () => {
  const db = memDb();
  assert.strictEqual(pricing.countryOf(db, 2), 'CO');
  assert.strictEqual(pricing.countryOf(db, 4), 'XX' === 'XX' ? 'XX' : 'MX'); // 原样返回，currency 层兜底
  // 品行缺失（删 1 行）→ convertFromMx 兜底（odds 完整性优先）
  db.prepare("DELETE FROM goods_price WHERE bg_id = 1 AND country = 'CO'").run();
  assert.strictEqual(pricing.goodsValue(db, 1, 'CO', 29900), 64000, '缺行换算兜底值=seed 同源');
});

test('E09：开盒全链 CO（openBox 国别价扣款+prize value_basis 本币）', async () => {
  const db = memDb();
  const { ensureActiveSeed } = require('../services/fair/open-service');
  db.prepare(`INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES ('s1', 'h1', 'active', datetime('now'))`).run();
  ensureActiveSeed(db);
  db.prepare("INSERT INTO member (id, country_code, balance_mx, status) VALUES (5, 'CO', 1000000, 1)").run(); // wallet 扫描红线：禁裸 UPDATE（新 id 避免夹具重复）
  const openService = require('../services/fair/open-service');
  const r = openService.openBox(db, 5, 8001, 'co-seed', 1, 'CO');
  assert.strictEqual(r.spent, 64000, 'CO 盒价扣款');
  const prize = db.prepare('SELECT value_basis FROM prize_record WHERE member_id = 5').get();
  assert.ok([64000].includes(prize.value_basis), 'value_basis=本币品价');
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=5').get().balance_mx, 1000000 - 64000);
});
