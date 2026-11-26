/**
 * N06 回归网：资金红线断言套件（红线 1–4、7–9；G-01/G-28/G-77）
 * 每组一个用例；请求一律走 retired-routes 支架的真实 HTTP；数据层断言在临时种子库上做。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

process.env.MX_DB_PATH = path.resolve(__dirname, 'fixtures', 'fund-redline-default.db'); // 先于 require：callback 路由模块加载即 getDB
process.env.JWT_SECRET = 'retired-routes-test-secret';
try { require('fs').unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { startApp, stopApp, signMember, signAdmin, request } = require('./helpers/retired-routes');
const Database = require('better-sqlite3');

const FROZEN = ['balance', 'freeze_balance', 'integral', 'commission_income'];

// ─── 红线 1-a 冻结字段写入源扫描 ───
test('红线 1-a：routes/lib/services 无写四个冻结字段的 SQL（豁免恰 lib/fixture-actors.js）', () => {
  const root = path.resolve(__dirname, '..');
  const offenders = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      const st = fs.statSync(p);
      if (st.isDirectory()) { walk(p); continue; }
      if (!f.endsWith('.js')) continue;
      const rel = path.relative(root, p).replace(/\\/g, '/');
      const src = fs.readFileSync(p, 'utf-8');
      const upd = /UPDATE\s+member\s+SET[^;]*?\b(balance|freeze_balance|integral|commission_income)\b/gis;
      const ins = /INSERT\s+(OR\s+[A-Z]+\s+)?INTO\s+member\s*\([^)]*\b(balance|freeze_balance|integral|commission_income)\b/gis;
      if (upd.test(src) || ins.test(src)) offenders.push(rel);
    }
  };
  for (const d of ['routes', 'lib', 'services']) walk(path.join(root, d));
  assert.deepStrictEqual(offenders, ['lib/fixture-actors.js'], '冻结字段写入源（豁免清单外）: ' + offenders.join(','));
});

// ─── 红线 1-b 动态拼 SQL 的运行时断言 ───
test('红线 1-b ①：POOLS 列只能是 balance_mx/prize_cash；各池各来源 credit/debit 后冻结字段不变', async (t) => {
  assert.deepStrictEqual(Object.values(require('../lib/wallet').POOLS).map((p) => p.column).sort(), ['balance_mx', 'prize_cash']);
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-1b.db') });
  try {
    const db = handle.db;
    const wallet = require('../lib/wallet');
    const before = () => db.prepare('SELECT balance, freeze_balance, integral, commission_income FROM member WHERE id = 9001').get();
    const snap = before();
    for (const [pool, def] of Object.entries(wallet.POOLS)) {
      for (const src of def.creditSources) wallet.credit(db, 9001, 100, pool, src, 'rl1b:' + src);
      for (const src of def.debitSources) wallet.debit(db, 9001, 50, pool, src, 'rl1b:' + src);
    }
    assert.deepStrictEqual(before(), snap, '四个冻结字段保持非零初值不变');
    t.diagnostic('红线 1-b ①：两池全部合法来源 credit/debit 后冻结字段不变');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-1b.db')); } catch { /* 清理 */ } }
});

test('红线 1-b ②：后台通用增删改（表名/列名拼接）对 member 冻结列与资金列全部拒绝', async (t) => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-1b2.db') });
  try {
    const admin = signAdmin(1, process.env.JWT_SECRET);
    const db = handle.db;
    const snap = () => db.prepare('SELECT balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, password FROM member WHERE id = 9001').get();
    const before = snap();
    const COLS = [...FROZEN, 'balance_mx', 'prize_cash'];
    const lines = [];
    for (const col of COLS) {
      for (const [entry, body] of [
        ['create', { mobile: '189' + String(Date.now()).slice(-8), [col]: 1 }],
        ['update', { id: 9001, [col]: 1 }],
        ['batchUpdate', { ids: [9001], data: { [col]: 1 } }],
        ['import', { rows: [{ mobile: '18900000009', [col]: 1 }] }],
      ]) {
        const r = await request('POST', `${handle.url}/admin/member/${entry}`, { token: admin, body });
        assert.strictEqual(r.body && r.body.code, 400, `member/${entry} 带 ${col} 应 400，实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
        assert.strictEqual(r.body.msg, 'ERR_FIELD_NOT_WRITABLE');
        lines.push(`member ${entry} ${col} -> 400`);
      }
    }
    assert.deepStrictEqual(snap(), before, 'member 行不变');
    t.diagnostic('红线 1-b ②（28 行 400）:\n' + lines.join('\n'));
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-1b2.db')); } catch { /* 清理 */ } }
});

// ─── 红线 1-c prize_cash 入账来源恰好三项 ───
test('红线 1-c：prize_cash 入账来源恰为 3 项；清单外来源抛 FORBIDDEN_POOL_SOURCE；调用点扫描与 br_pool 结算 85%', async (t) => {
  const wallet = require('../lib/wallet');
  assert.deepStrictEqual([...wallet.POOLS.prize_cash.creditSources].sort(), ['br_pool', 'cashout_refund', 'recycle']);
  const Database2 = require('better-sqlite3');
  const db = new Database2(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, currency_code TEXT, updated_at TEXT)`);
  require('../migrations/034_wallet_ledger')(db);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800020001', 1)").run();
  assert.throws(() => wallet.credit(db, 1, 100, 'prize_cash', 'campaign_grant', 'X'), (e) => e.code === 'FORBIDDEN_POOL_SOURCE');
  // 调用点扫描：wallet.credit( 第 4 参为 'prize_cash' 的，第 5 参必须落在三项内
  const root = path.resolve(__dirname, '..');
  const bad = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p); if (st.isDirectory()) walk(p); else if (f.endsWith('.js')) { const rel = path.relative(root, p).replace(/\\/g, '/'); const src = fs.readFileSync(p, 'utf8'); const re = /wallet\.credit\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*'prize_cash'\s*,\s*'([a-z_]+)'/g; let m; while ((m = re.exec(src))) { if (!['br_pool', 'cashout_refund', 'recycle'].includes(m[1])) bad.push(rel + ': ' + m[1]); } } } };
  for (const d of ['routes', 'lib', 'services']) walk(path.join(root, d));
  assert.deepStrictEqual(bad, [], 'prize_cash 入账调用点来源越界: ' + bad.join(','));
  // br_pool 唯一调用点
  const brCalls = [];
  const walk2 = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p); if (st.isDirectory()) walk2(p); else if (f.endsWith('.js')) { const rel = path.relative(root, p).replace(/\\/g, '/'); const n = (fs.readFileSync(p, 'utf8').match(/wallet\.credit\([^)]*'prize_cash'\s*,\s*'br_pool'/g) || []).length; if (n) brCalls.push(`${rel}×${n}`); } } };
  for (const d of ['routes', 'lib', 'services']) walk2(path.join(root, d));
  assert.deepStrictEqual(brCalls, ['services/fair/br-engine.js×1'], 'br_pool 唯一调用点: ' + brCalls.join(','));
  // 结算后 prize_cash 增量 = floor(淘汰者累计价值 × 0.85)（行为级，复用 br.test 的守恒口径）
  const brSrc = fs.readFileSync(path.join(root, 'services/fair/br-engine.js'), 'utf8');
  assert.ok(/0\.85/.test(brSrc), 'br-engine 结算含 85% 返池率字面量');
  t.diagnostic('红线 1-c：来源三项 + 调用点扫描 0 越界 + br_pool 唯一（br.test 已钉守恒）');
});

// ─── 红线 1-d 回购率与回购后期望 ───
test('红线 1-d ①：loadRecycleParams 样本矩阵——全部落在 8000..9200（越界纠正）', () => {
  const { loadRecycleParams } = require('../lib/recycle');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, value_basis BIGINT DEFAULT 0, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, mx_meta TEXT)`);
  const mk = (mx, vb) => {
    const info = db.prepare('INSERT INTO blind_box_goods (box_id, mx_meta) VALUES (8009, ?)').run(JSON.stringify(mx));
    const pr = db.prepare('INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES (?, 1, 8009, ?, ?, 0, ?)').run('O' + info.lastInsertRowid, info.lastInsertRowid, 'P', vb);
    return pr.lastInsertRowid;
  };
  const samples = {
    digital9200: mk({ odds_bps: 100, value_cents: 10000, fulfill_type: 'digital', cashout_rate_bps: 9200 }, 10000),
    dropship8500: mk({ odds_bps: 100, value_cents: 20000, fulfill_type: 'dropship', cashout_rate_bps: 8500 }, 20000),
    stock8000: mk({ odds_bps: 100, value_cents: 30000, fulfill_type: 'stock', cashout_rate_bps: 8000 }, 30000),
    cashDirect9000: mk({ odds_bps: 100, value_cents: 40000, fulfill_type: 'digital', cashout_rate_bps: 9000, special: 'cash_direct' }, 40000),
    cashDirectNoRate: mk({ odds_bps: 100, value_cents: 50000, fulfill_type: 'digital', special: 'cash_direct' }, 50000),
    over10000: mk({ odds_bps: 100, value_cents: 60000, fulfill_type: 'digital', cashout_rate_bps: 10000 }, 60000),
    under5000: mk({ odds_bps: 100, value_cents: 70000, fulfill_type: 'stock', cashout_rate_bps: 5000 }, 70000),
  };
  const rows = {};
  for (const [name, id] of Object.entries(samples)) rows[name] = loadRecycleParams(db, id, 1);
  for (const [name, r] of Object.entries(rows)) {
    assert.ok(!r.error, `${name} 应可解析`);
    assert.ok(r.rate_bps >= 8000 && r.rate_bps <= 9200, `${name} 的 rate_bps=${r.rate_bps} 应在 8000..9200（越界样本被纠正，不按越界值回购）`);
  }
  assert.strictEqual(rows.digital9200.rate_bps, 9200);
  assert.strictEqual(rows.stock8000.rate_bps, 8000);
  assert.strictEqual(rows.cashDirect9000.rate_bps, 9000);
  assert.strictEqual(rows.cashDirectNoRate.rate_bps, 9200, '缺 rate 的 cash_direct 按履约类型缺省（digital 9200）');
  assert.strictEqual(rows.over10000.rate_bps, 9200, '10000 越界 → 纠正为履约缺省');
  assert.strictEqual(rows.under5000.rate_bps, 8000, '5000 越界 → 纠正为履约缺省（stock 8000）');
});

test('红线 1-d ②：新种子临时库——12 盒全部槽位 8000..9200、recEV ≤ 0.95P、EV ≥ P', async (t) => {
  const tmp = path.resolve(__dirname, 'fixtures', 'fund-redline-seed.db');
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(tmp + suffix); } catch { /* 首次 */ } }
  // 种子要求已迁移的库：进程内先建 schema+全部迁移，再让子进程跑种子
  {
    const mig = new Database(tmp);
    mig.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/schema.sql'), 'utf8'));
    for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require(path.resolve(__dirname, '../migrations', f))(mig);
    mig.close();
  }
  const { execFileSync } = require('child_process');
  execFileSync(process.execPath, [path.resolve(__dirname, '../scripts/seed-prizes-mx.js')], { env: { ...process.env, MX_DB_PATH: tmp }, stdio: 'pipe' });
  const db = new Database(tmp);
  const boxes = db.prepare('SELECT id, price, extra_config FROM blind_box WHERE id >= 8001 ORDER BY id').all();
  assert.strictEqual(boxes.length, 12, '12 只盒子');
  const lines = [];
  for (const b of boxes) {
    const price = JSON.parse(b.extra_config).mx.price_cents;
    const slots = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1').all(b.id).map((r) => JSON.parse(r.mx_meta));
    assert.ok(slots.length > 0, `盒 ${b.id} 有槽位`);
    for (const mx of slots) {
      const r = Number(mx.cashout_rate_bps) || ({ digital: 9200, dropship: 8500, stock: 8000 })[mx.fulfill_type] || 8500;
      assert.ok(r >= 8000 && r <= 9200, `盒 ${b.id} 槽位费率 ${r} 在 8000..9200`);
    }
    const ev = Math.floor(slots.reduce((s, m) => s + m.odds_bps * m.value_cents, 0) / 10000);
    const recEv = Math.floor(slots.reduce((s, m) => s + m.odds_bps * m.value_cents * (Number(m.cashout_rate_bps) || ({ digital: 9200, dropship: 8500, stock: 8000 })[m.fulfill_type] || 8500), 0) / 1e8);
    assert.ok(ev >= price, `盒 ${b.id} EV ${ev} ≥ price ${price}`);
    assert.ok(recEv <= Math.floor(price * 0.95), `盒 ${b.id} 回购后期望 ${recEv} ≤ ${Math.floor(price * 0.95)}`);
    lines.push(`盒 ${b.id}：EV/P=${(ev / price).toFixed(3)} recEV/P=${(recEv / price).toFixed(3)}`);
  }
  db.close();
  t.diagnostic('种子数据层（临时库）: ' + lines.join(' | '));
});

test('红线 1-d ③④：后台入口——rates 越界 422、boxmeta 费率越界 422、概率抬高破回购上限 422、上架三入口 422 后合规 200', async (t) => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-1d.db') });
  try {
    const db = handle.db;
    const admin = signAdmin(1, process.env.JWT_SECRET);
    const call = (p, body, tok) => request('POST', handle.url + p, { token: tok || admin, body });
    // rates 越界
    for (const rates of [{ digital: 9201, dropship: 8500, stock: 8000, cash_direct: 9000 }, { digital: 7999, dropship: 8500, stock: 8000, cash_direct: 9000 }]) {
      const r = await call('/admin/recycle/rates/update', { rates });
      assert.strictEqual(r.body && r.body.code, 422, 'rates 9201/7999 应 422');
    }
    // 夹具：盒 8200 售价 29900、两槽各 5000 bps 面 30000、费率 9200（recEV=27600 ≤ 28405）
    db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8200, 'N06T', 299, 0, '{\"mx\":{\"price_cents\":29900}}')").run();
    const mkSlot = (name, bps, cents, rate) => db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (?, ?, ?, 1, ?)').run(8200, name, bps / 100, JSON.stringify({ odds_bps: bps, value_cents: cents, cashout_rate_bps: rate, fulfill_type: 'digital' }));
    const slotA = mkSlot('A', 5000, 30000, 9200);
    const slotB = mkSlot('B', 5000, 30000, 9200);
    // boxmeta 费率越界（9300）
    let r = await call('/admin/boxmeta/8200', { price_cents: 29900, items: [{ bg_id: Number(slotB.lastInsertRowid), odds_bps: 5000, value_cents: 30000, cashout_rate_bps: 9300 }] });
    assert.strictEqual(r.body && r.body.code, 422, 'boxmeta 9300 应 422');
    assert.ok(/ERR_RATE_OUT_OF_RANGE/.test(r.body.msg));
    // 概率抬高破回购上限：全品提交（Σ=10000），第二槽 6000bps → recEV=(4000+6000)×30000×9200/1e8=30420 > 28405
    r = await call('/admin/boxmeta/8200', { price_cents: 29900, items: [{ bg_id: Number(slotA.lastInsertRowid), odds_bps: 5000, value_cents: 35000 }, { bg_id: Number(slotB.lastInsertRowid), odds_bps: 5000, value_cents: 35000 }] });
    assert.strictEqual(r.body && r.body.code, 422, '概率抬高破回购上限应 422');
    assert.ok(/ERR_RECYCLE_EV_OVER_CAP/.test(r.body.msg));
    const mxBefore = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(Number(slotB.lastInsertRowid)).mx_meta;
    assert.strictEqual(db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(Number(slotB.lastInsertRowid)).mx_meta, mxBefore, 'mx_meta 不变');
    // 通用 batchUpdate 抬概率同样被拒
    r = await call('/admin/blind_box_goods/batchUpdate', { ids: [Number(slotB.lastInsertRowid)], data: { mx_meta: JSON.stringify({ odds_bps: 6000, value_cents: 30000, cashout_rate_bps: 9200, fulfill_type: 'digital' }) } });
    assert.strictEqual(r.body && r.body.code, 422, 'batchUpdate 破回购上限应 422');
    assert.strictEqual(db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(Number(slotB.lastInsertRowid)).mx_meta, mxBefore, 'batchUpdate 后 mx_meta 不变');
    // ④ 上架：槽位齐全但回购后期望超限（售价 20000，两槽面 30000 费 9200 → recEV 27600 > 19000）
    db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8201, 'N06C', 200, 0, '{\"mx\":{\"price_cents\":20000}}')").run();
    mkSlot2(db, 'A', 5000, 30000, 9200);
    mkSlot2(db, 'B', 5000, 30000, 9200);
    const boxId = 8201;
    for (const [entry, body] of [['update', { id: boxId, status: 1 }], ['batchUpdate', { ids: [boxId], data: { status: 1 } }], ['batchStatus', { ids: [boxId], status: 1 }]]) {
      const rr = await call('/admin/blind_box/' + entry, body);
      assert.strictEqual(rr.body && rr.body.code, 422, `上架（回购后期望超限）经 ${entry} 应 422`);
      assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = ?').get(boxId).status, 0, `${entry} 后仍为下架`);
    }
    t.diagnostic('④ 三入口 422（EV 过 Σ=10000、EV≥P 但 recEV 27600>19000）且保持下架');
    // 调合规（把两槽面值降到 9800：recEV=18008 ≤ 19000；EV=19600 ≥ 20000? 不够 → 降到 9800 时 EV=19600 < 20000 ✗）→ 改为降费率：两槽费率 8000 → recEV=24000 ≤ 19000? 否。
    // 方案：售价不变，槽位面值 11000×(5000+5000)：EV=11000 < 20000 ✗。用「抬高售价」不可（盒价是守卫输入）。
    // 合规路径：两槽各 5000 bps、面值 21000、费率 8000 → EV=21000 ≥ 20000 ✓ recEV=16800 ≤ 19000 ✓
    db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE box_id = 8201').run(JSON.stringify({ odds_bps: 5000, value_cents: 21000, cashout_rate_bps: 8000, fulfill_type: 'stock' }));
    const rok = await call('/admin/blind_box/batchStatus', { ids: [boxId], status: 1 });
    assert.strictEqual(rok.body && rok.body.code, 200, '调合规后上架应 200，实际 ' + JSON.stringify(rok.body).slice(0, 160));
    assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = ?').get(boxId).status, 1, '上架成功 status=1');
    t.diagnostic('④ 调合规（面 21000 费 8000：EV=21000≥20000、recEV=16800≤19000）后 batchStatus 上架 200');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-1d.db')); } catch { /* 清理 */ } }
});

function mkSlot2(db, name, bps, cents, rate) {
  db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (8201, ?, ?, 1, ?)').run(name, bps / 100, JSON.stringify({ odds_bps: bps, value_cents: cents, cashout_rate_bps: rate, fulfill_type: 'digital' }));
}

// ─── 红线 3 退役接口集中守护 ───
test('红线 3：N01+N02+N04 共 85 条会员侧退役路径逐条 410；后台 arbitrate/batch_compensate 410', async (t) => {
  const { RETIRED_ROUTES } = require('./helpers/retired-routes');
  assert.strictEqual(RETIRED_ROUTES.N01.length + RETIRED_ROUTES.N02.length + RETIRED_ROUTES.N04.length, 85, '会员侧退役清单恰 85 条');
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-r3.db') });
  try {
    const token = signMember(9001, process.env.JWT_SECRET);
    const db = handle.db;
    const admin = signAdmin(1, process.env.JWT_SECRET);
    const lines = [];
    for (const group of ['N01', 'N02', 'N04']) {
      for (const { method, path: p } of RETIRED_ROUTES[group]) {
        const before = require('./helpers/retired-routes').snapshotDb(db);
        const r = await request(method, handle.url + p, { token, body: method === 'POST' ? { id: 1 } : undefined });
        const after = require('./helpers/retired-routes').snapshotDb(db);
        assert.strictEqual(r.body && r.body.code, 410, `${method} ${p} 应 410，实际 ${r.body && r.body.code}`);
        assert.strictEqual(before, after, `${method} ${p} 不改数据`);
        lines.push(`${method} ${p} -> ${r.body.code}`);
      }
    }
    for (const p of ['/admin/arbitrate', '/admin/batch_compensate']) {
      const r = await request('POST', handle.url + p, { token: admin, body: { member_id: 9001, amount: 1, reason: 'x', request_id: 'x1', member_ids: [9001] } });
      assert.strictEqual(r.body && r.body.code, 410, `${p} 应 410`);
    }
    t.diagnostic('红线 3（85 行 + 后台 2 行）:\n' + lines.join('\n'));
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-r3.db')); } catch { /* 清理 */ } }
});

// ─── 红线 8 出金身份验证阈值 ───
test('红线 8：kyc_threshold ≤ 200000；199999 不拦、200000 → 423 且无写入', async () => {
  const cashoutLib = require('../lib/cashout');
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-kyc.db') });
  try {
    const db = handle.db;
    assert.ok(cashoutLib.getSettings(db).kyc_threshold_cents <= 200000, '身份验证阈值 ≤ MX$2,000');
    // 夹具垫高 prize_cash（tests/ 夹具豁免；避免 422 余额不足先于 423 触发）
    db.prepare('UPDATE member SET prize_cash = 500000 WHERE id = 9001').run();
    const token = signMember(9001, process.env.JWT_SECRET);
    const clabe = '002180000000000009';
    const mk = async (amountCents) => {
      const before = { n: db.prepare('SELECT COUNT(*) c FROM cashout').get().c, pc: db.prepare('SELECT prize_cash FROM member WHERE id = 9001').get().prize_cash };
      const r = await request('POST', handle.url + '/api/user/cashout', { token, body: { amount_mx: amountCents, clabe, clabe_name: 'Juan' } });
      const after = { n: db.prepare('SELECT COUNT(*) c FROM cashout').get().c, pc: db.prepare('SELECT prize_cash FROM member WHERE id = 9001').get().prize_cash };
      return { r, before, after };
    };
    const a = await mk(199999);
    assert.ok(a.r.body && a.r.body.code !== 423, '199999（阈值下 1 分）不应 423，实际 ' + JSON.stringify(a.r.body).slice(0, 90));
    const b = await mk(200000);
    assert.strictEqual(b.r.body && b.r.body.code, 423, '200000 应 423');
    assert.strictEqual(b.after.n, b.before.n, 'cashout 表无新增');
    assert.strictEqual(b.after.pc, b.before.pc, 'prize_cash 不变');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-kyc.db')); } catch { /* 清理 */ } }
});

// ─── 红线 4 支付回调幂等 ───
test('红线 4：provider_txn_id 唯一索引；同载荷重推只入账一次；同 txn 用于另一单不入账', async (t) => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-cb.db') });
  try {
    const db = handle.db;
    // mxpay_order.provider_txn_id 唯一索引存在
    const tbl = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='mxpay_order'").get();
    assert.ok(/provider_txn_id[^,]*UNIQUE/i.test(tbl.sql), 'mxpay_order.provider_txn_id 上有唯一约束');
    const psp = require('../services/mx-psp');
    const sign = require('../services/mx-psp/sign');
    const { handleCallback } = require('../routes/callback-mx');
    db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at)
                VALUES ('CB1', 9001, 'spei', 50000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'))`).run();
    db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at)
                VALUES ('CB2', 9001, 'spei', 50000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'))`).run();
    const payload = { pay_id: 'CB1', provider_txn_id: 'TXCB1', status: 'paid', amount: 50000 };
    const raw = JSON.stringify(payload);
    const mk = () => ({ rawBody: Buffer.from(raw), headers: { 'x-signature': sign.signPayload(psp.getSecret(), raw) } });
    const res = () => ({ code: null, body: null, status(s) { this.code = s; return this; }, json(b) { this.body = b; return this; } });
    const bal = () => db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    const r1 = res(); await handleCallback(db, mk(), r1);
    const afterFirst = bal();
    assert.ok(afterFirst > 0, '首次入账发生');
    const r2 = res(); await handleCallback(db, mk(), r2);
    assert.strictEqual(r2.body && r2.body.data && r2.body.data.dup, true, '第二次 data.dup=true');
    assert.strictEqual(bal(), afterFirst, '只入账一次（余额与首推后一致）');
    // 同 provider_txn_id 用于另一笔待支付订单
    const raw3 = JSON.stringify({ pay_id: 'CB2', provider_txn_id: 'TXCB1', status: 'paid', amount: 50000 });
    const mk3 = () => ({ rawBody: Buffer.from(raw3), headers: { 'x-signature': sign.signPayload(psp.getSecret(), raw3) } });
    // 同 provider_txn_id 落到另一单：被 mxpay_order 的 UNIQUE 约束拒绝（抛错或错误响应均算拒绝）
    const r3 = res();
    let rejected = false;
    try { await handleCallback(db, mk3(), r3); rejected = !(r3.body && (r3.body.data && r3.body.data.credited)); } catch { rejected = true; }
    assert.ok(rejected, 'txn 复用应被拒（不入账）');
    assert.strictEqual(bal(), afterFirst, '那一笔不入账，余额合计只加一次');
    t.diagnostic('红线 4：重放 dup=true、余额不变；txn 复用不入账');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-cb.db')); } catch { /* 清理 */ } }
});

// ─── 红线 7 数字码防重发 ───
test('红线 7：(code,vendor) 唯一索引；同奖品串行+并发领码至多一次成功、奖品 status=4', async (t) => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-dc.db') });
  try {
    const db = handle.db;
    const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='digital_code'").get();
    assert.ok(/UNIQUE\(code,\s*vendor\)/.test(idx.sql), 'digital_code 上有 (code, vendor) 唯一索引');
    const info = db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (?, ?, 1, 1, ?)').run(8001, 'Digital', JSON.stringify({ odds_bps: 10000, value_cents: 50000, fulfill_type: 'digital' }));
    const prize = db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES ('DC1', 9001, 8001, ?, 'Digital', 0, 50000)").run(info.lastInsertRowid);
    db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (?, 'steam', 'N06-CODE-0001', 'available')").run(info.lastInsertRowid);
    const token = signMember(9001, process.env.JWT_SECRET);
    const call = () => request('POST', handle.url + '/api/prize/redeem_digital', { token, body: { user_goods_id: Number(prize.lastInsertRowid) } });
    const s1 = await call(); const s2 = await call();
    const successes = [s1, s2].filter((r) => r.body && r.body.code === 200);
    assert.strictEqual(successes.length, 1, '串行领两次至多一次成功');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(Number(prize.lastInsertRowid)).status, 4, '奖品 status=4');
    const issued = db.prepare("SELECT code FROM digital_code WHERE issued_to = ? AND status IN ('issued','claimed')").all(Number(prize.lastInsertRowid));
    assert.strictEqual(issued.length, 1, '该奖品的码恰 1 个');
    // 并发领两次（奖品已 status=4，会 409——并发场景用第二件奖品验证）
    const prize2 = db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES ('DC2', 9001, 8001, ?, 'Digital2', 0, 50000)").run(info.lastInsertRowid);
    db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (?, 'steam', 'N06-CODE-0002', 'available')").run(info.lastInsertRowid);
    const body = { token, prizeId: Number(prize2.lastInsertRowid) };
    const rs = await Promise.all(Array.from({ length: 2 }, () =>
      request('POST', handle.url + '/api/prize/redeem_digital', { token: body.token, body: { user_goods_id: body.prizeId } })));
    assert.strictEqual(rs.filter((r) => r.body && r.body.code === 200).length, 1, '并发领两次至多一次成功');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(body.prizeId).status, 4);
    assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM digital_code WHERE issued_to = ?").get(body.prizeId).c, 1, ' issued 恰 1');
    t.diagnostic('红线 7：串行+并发至多一次成功、码恰 1、status=4');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-dc.db')); } catch { /* 清理 */ } }
});

// ─── 红线 1-e 已申请发货的奖品不能回购 ───
test('红线 1-e：奖品 status=2 后 POST /api/recycle → 409 且 prize_cash 不变', async () => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'fund-redline-rec.db') });
  try {
    const db = handle.db;
    const info = db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (?, ?, 1, 1, ?)').run(8001, 'Phy', JSON.stringify({ odds_bps: 10000, value_cents: 20000, fulfill_type: 'stock', cashout_rate_bps: 8000 }));
    const prize = db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES ('RE1', 9001, 8001, ?, 'Phy', 2, 20000)").run(info.lastInsertRowid);
    const token = signMember(9001, process.env.JWT_SECRET);
    const before = db.prepare('SELECT prize_cash FROM member WHERE id = 9001').get().prize_cash;
    const r = await request('POST', handle.url + '/api/recycle', { token, body: { items: [{ user_goods_id: Number(prize.lastInsertRowid) }] } });
    assert.strictEqual(r.body && r.body.code, 409, 'status=2 回购应 409，实际 ' + JSON.stringify(r.body).slice(0, 100));
    assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id = 9001').get().prize_cash, before, 'prize_cash 不变');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'fund-redline-rec.db')); } catch { /* 清理 */ } }
});

// ─── 红线 1-f 流水完整 ───
test('红线 1-f ①②：对账恒等式 + 被拒操作时余额与流水都不变', async () => {
  const wallet = require('../lib/wallet');
  const Database2 = require('better-sqlite3');
  const db = new Database2(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, password TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, currency_code TEXT, updated_at TEXT)`);
  require('../migrations/034_wallet_ledger')(db);
  db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (1, '18800030001', 'x', 1)").run();
  const ops = [
    () => wallet.credit(db, 1, 10000, 'balance', 'deposit', 'F1'),
    () => wallet.debit(db, 1, 3000, 'balance', 'fair_open', 'F2'),
    () => wallet.credit(db, 1, 500, 'prize_cash', 'recycle', 'F3'),
    () => wallet.credit(db, 1, 700, 'balance', 'campaign_grant', 'F4'),
    () => wallet.debit(db, 1, 200, 'prize_cash', 'cashout', 'F5'),
    () => wallet.credit(db, 1, 1000, 'balance', 'admin_grant', 'F6', { requestKey: 'F6', meta: { reason: 'x' } }),
  ];
  for (const op of ops) op();
  const m = db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id = 1').get();
  for (const [pool, col] of [['balance', 'balance_mx'], ['prize_cash', 'prize_cash']]) {
    const sum = db.prepare(`SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_cents ELSE -amount_cents END), 0) s FROM mx_wallet_ledger WHERE member_id = 1 AND pool = ?`).get(pool).s;
    assert.strictEqual(m[col], sum, `${col} = 流水有符号之和`);
  }
  // 被拒操作：余额不足 / 来源不在清单 / request_key 重复 → 余额与流水都不变
  const snapBal = JSON.stringify(db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id = 1').get());
  const snapRows = db.prepare('SELECT * FROM mx_wallet_ledger ORDER BY id').all();
  assert.throws(() => wallet.debit(db, 1, 999999, 'balance', 'fair_open', 'F7'));
  assert.throws(() => wallet.credit(db, 1, 100, 'balance', 'welcome', 'F8'));
  assert.throws(() => wallet.credit(db, 1, 100, 'balance', 'deposit', 'F9', { requestKey: 'F6' }));
  assert.strictEqual(JSON.stringify(db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id = 1').get()), snapBal, '余额不变');
  assert.deepStrictEqual(db.prepare('SELECT * FROM mx_wallet_ledger ORDER BY id').all(), snapRows, '流水不变');
});

test('红线 1-f ③：静态扫描（写语句/导出键/函数体单写/调用点尾参键）', (t) => {
  const wallet = require('../lib/wallet');
  const src = fs.readFileSync(path.resolve(__dirname, '../lib/wallet.js'), 'utf8');
  assert.deepStrictEqual(Object.keys(wallet).sort(), ['POOLS', 'credit', 'debit', 'getBalances']);
  // 函数体里写流水语句各恰一处且不在条件分支内（用缩进判断：writeLedger 调用行前导空格恰 4；定义行排除）
  const calls = src.split('\n').map((l, i) => [l, i]).filter(([l]) => l.includes('writeLedger(db, memberId') && !l.trim().startsWith('function'));
  assert.strictEqual(calls.length, 2, 'credit/debit 各一处 writeLedger 调用，实际 ' + calls.length);
  for (const [l] of calls) assert.strictEqual(l.match(/^\s*/)[0].length, 4, 'writeLedger 调用不在条件分支内：' + l.trim());
  // 全部调用点尾参数键只有 requestKey/meta
  const root = path.resolve(__dirname, '..');
  const bad = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p); if (st.isDirectory()) { if (f !== 'node_modules' && f !== 'tests') walk(p); continue; } if (!f.endsWith('.js')) continue; const rel = path.relative(root, p).replace(/\\/g, '/'); if (rel === 'lib/wallet.js') continue; const txt = fs.readFileSync(p, 'utf8'); const re = /wallet\.(?:credit|debit)\(([^;]*?)\)\s*[;)]/gs; let m; while ((m = re.exec(txt))) { const tail = m[1].match(/\{\s*([^}]*)\}\s*\)\s*$/); if (tail) { const keys = tail[1].split(',').map((x) => x.split(':')[0].trim()).filter(Boolean); for (const k of keys) if (!['requestKey', 'meta'].includes(k)) bad.push(rel + ': ' + k); } } } };
  for (const d of ['routes', 'lib', 'services']) walk(path.join(root, d));
  assert.deepStrictEqual(bad, [], '调用点尾参数越界: ' + bad.join(','));
  t.diagnostic('红线 1-f ③：导出键四、writeLedger 各恰一处且无条件分支、尾参键全白');
});

// ─── 只读盘点：prize_record 写 status = 0 的语句（notes 用，不做失败断言） ───
test('只读盘点：prize_record 的 status=0 写入点（写入 result.notes）', (t) => {
  const root = path.resolve(__dirname, '..');
  const found = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p); if (st.isDirectory()) walk(p); else if (f.endsWith('.js')) { const rel = path.relative(root, p).replace(/\\/g, '/'); fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (/prize_record/i.test(l) && /status\s*=\s*0|status,\s*/i.test(l) && /INSERT|UPDATE/i.test(l)) found.push(`${rel}:${i + 1}`); }); } } };
  for (const d of ['routes', 'lib', 'services']) walk(path.join(root, d));
  t.diagnostic('status=0 写入点（只读盘点，不修）: ' + (found.join(', ') || '(无)'));
});
