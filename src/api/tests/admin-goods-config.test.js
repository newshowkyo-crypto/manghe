/**
 * LOOP-K N47 回归网：商品、盒子与配置域（G-80/G-82；红线 2、14）
 * 迁移 038 goods.msrp_source + 来源形式判定 + goods 写入口守卫 + 上架守卫两条（来源/面值一致）
 * + 读取接口对无来源奖品不给估值 + 三个配置页路径/行为 + 运费与出金参数读写 + 国别覆盖只写改过的国家。
 * 按 index.js 顺序挂载真实 admin-mx + admin-crud；请求真实经过 adminAuth/守卫/权限中间件。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const express = require('express');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n47-goods-'));
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.JWT_SECRET = 'n47-goods-secret-16+;';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
db.exec(fs.readFileSync(path.resolve(__dirname, '../migrations/001_funds_idempotency.sql'), 'utf8'));
// 建表链（与 pay-multi 同源）：fair_open_record 等
db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf8'));

db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (2, 'goods', '[\"goods.*\",\"shipping_setting.*\",\"cashout_setting.*\",\"banner_setting.*\",\"region_config.*\",\"mx_wallet_ledger.list\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (3, 'ro', '[\"member.list\"]', 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (1, 'root', 'x', 1, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (2, 'ops', 'x', 2, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (3, 'ro', 'x', 3, 1)").run();
db.prepare(`INSERT INTO member (id, mobile, password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code)
            VALUES (9001, '18800000001', 'x', 0, 0, 0, 0, 0, 0, 1, 'MXN')`).run();

const jwt = require('jsonwebtoken');
const { fingerprint } = require('../lib/session-state');
const signAdmin = (id) => {
  const a = db.prepare('SELECT * FROM admin WHERE id = ?').get(id);
  return jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
};
const SUPER = signAdmin(1);
const OPS = signAdmin(2);
const RO = signAdmin(3);

const msrp = require('../lib/msrp-source');

const app = express();
app.use(express.json());
app.use('/admin', require('../routes/admin-mx')); // 守卫先于 admin-crud（同 index.js 顺序）
app.use('/admin', require('../routes/admin-crud'));

let server = null;
let base = '';
const call = (token, method, p, body) => fetch(base + p, {
  method,
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: body === undefined ? undefined : JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

test('N47 支架', async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  base = 'http://127.0.0.1:' + server.address().port;
});

// (a) 来源形式
test('N47 (a) 来源形式判定：合法与非法样例', () => {
  assert.strictEqual(msrp.isValidMsrpSource('https://www.mercadolibre.com.mx/p/123'), true);
  assert.strictEqual(msrp.isValidMsrpSource('http://example.com/x'), true);
  assert.strictEqual(msrp.isValidMsrpSource('nominal'), true);
  assert.strictEqual(msrp.normalizeMsrpSource(' Nominal '), 'nominal');
  assert.strictEqual(msrp.normalizeMsrpSource('NOMINAL'), 'nominal');
  assert.strictEqual(msrp.isValidMsrpSource('/relative/path'), false);
  assert.strictEqual(msrp.isValidMsrpSource('纯文字 descripcion'), false);
  assert.strictEqual(msrp.isValidMsrpSource('javascript:alert(1)'), false);
  assert.strictEqual(msrp.isValidMsrpSource('https://x.com/' + 'a'.repeat(500)), false); // >500
  assert.strictEqual(msrp.isValidMsrpSource('nominalx'), false);
  assert.strictEqual(msrp.isValidMsrpSource(''), false);
});

// (b) 新建奖品
test('N47 (b) create：带 msrp_mx 无来源 → 422 不落库；非法来源 → 422；合法 → 200 落库且 nominal 小写', async () => {
  const count0 = db.prepare('SELECT COUNT(*) c FROM goods').get().c;
  const r1 = await call(SUPER, 'POST', '/admin/goods/create', { name: 'A', price: 100, msrp_mx: 10000 });
  assert.strictEqual(r1.body.code, 422);
  assert.strictEqual(r1.body.msg.startsWith('ERR_MSRP_SOURCE_REQUIRED'), true);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM goods').get().c, count0, '行数不变');
  const r2 = await call(SUPER, 'POST', '/admin/goods/create', { name: 'B', price: 100, msrp_mx: 10000, msrp_source: 'javascript:alert(1)' });
  assert.strictEqual(r2.body.code, 422);
  assert.strictEqual(r2.body.msg.startsWith('ERR_MSRP_SOURCE_INVALID'), true);
  const r3 = await call(SUPER, 'POST', '/admin/goods/create', { name: 'Link', price: 100, msrp_mx: 10000, msrp_source: 'https://www.mercadolibre.com.mx/x' });
  assert.strictEqual(r3.body.code, 200, JSON.stringify(r3.body).slice(0, 120));
  const g3 = db.prepare("SELECT msrp_mx, msrp_source FROM goods WHERE name = 'Link'").get();
  assert.strictEqual(Number(g3.msrp_mx), 10000);
  const r4 = await call(SUPER, 'POST', '/admin/goods/create', { name: 'Nom', price: 50, msrp_mx: 5000, msrp_source: ' NOMINAL ' });
  assert.strictEqual(r4.body.code, 200);
  const g4 = db.prepare("SELECT msrp_source FROM goods WHERE name = 'Nom'").get();
  assert.strictEqual(g4.msrp_source, 'nominal', '入库小写');
  // 无 msrp_mx 的普通商品不带来源也放行
  const r5 = await call(SUPER, 'POST', '/admin/goods/create', { name: 'Plain', price: 10 });
  assert.strictEqual(r5.body.code, 200);
});

// (c) 更新与批量更新
test('N47 (c) update/batchUpdate：已带 msrp_mx 的行改别的字段缺来源 → 422 整行不变；清成 0 可不带来源', async () => {
  const id = db.prepare("SELECT id FROM goods WHERE name = 'Link'").get().id;
  const before = JSON.stringify(db.prepare('SELECT * FROM goods WHERE id = ?').get(id));
  const r = await call(SUPER, 'POST', '/admin/goods/update', { id, name: 'Link2' });
  assert.strictEqual(r.body.code, 422);
  assert.strictEqual(r.body.msg.startsWith('ERR_MSRP_SOURCE_REQUIRED'), true);
  assert.strictEqual(JSON.stringify(db.prepare('SELECT * FROM goods WHERE id = ?').get(id)), before, '整行不变');
  const rOk = await call(SUPER, 'POST', '/admin/goods/update', { id, name: 'Link2', msrp_source: 'https://www.mercadolibre.com.mx/y' });
  assert.strictEqual(rOk.body.code, 200);
  // 清成 0 后可不带来源
  const r0 = await call(SUPER, 'POST', '/admin/goods/update', { id, msrp_mx: 0, msrp_source: null });
  assert.strictEqual(r0.body.code, 200, JSON.stringify(r0.body).slice(0, 120));
  const rb = await call(SUPER, 'POST', '/admin/goods/batchUpdate', { ids: [id], data: { stock: 5 } });
  assert.strictEqual(rb.body.code, 200, 'msrp=0 的行批量更新无需来源');
});

// (d) 导入
test('N47 (d) import：任一行带 msrp_mx 而来源缺失/不合法 → 422 一行不写', async () => {
  const count0 = db.prepare('SELECT COUNT(*) c FROM goods').get().c;
  const r = await call(SUPER, 'POST', '/admin/goods/import', { rows: [{ name: 'I1', price: 10 }, { name: 'I2', price: 90, msrp_mx: 9000 }] });
  assert.strictEqual(r.body.code, 422);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM goods').get().c, count0, '一行都不写入');
  const rBad = await call(SUPER, 'POST', '/admin/goods/import', { rows: [{ name: 'I3', price: 90, msrp_mx: 9000, msrp_source: 'no-link' }] });
  assert.strictEqual(rBad.body.code, 422);
  assert.strictEqual(rBad.body.msg.startsWith('ERR_MSRP_SOURCE_INVALID'), true);
  const rOk = await call(SUPER, 'POST', '/admin/goods/import', { rows: [{ name: 'I4', price: 90, msrp_mx: 9000, msrp_source: 'nominal' }] });
  assert.strictEqual(rOk.body.code, 200);
});

// (e) 重量尺寸 + 读回
test('N47 (e) 重量/尺寸 0·负·非数字 → 422；合法值经 update 保存后读回一致', async () => {
  const id = db.prepare("SELECT id FROM goods WHERE name = 'I4'").get().id;
  for (const bad of [0, -1, 'abc']) {
    const r = await call(SUPER, 'POST', '/admin/goods/update', { id, weight_kg: bad });
    assert.strictEqual(r.body.code, 422, `weight_kg=${bad} 应 422`);
    assert.strictEqual(r.body.msg.startsWith('ERR_BAD_PARCEL'), true);
  }
  const rH = await call(SUPER, 'POST', '/admin/goods/update', { id, height_cm: -3 });
  assert.strictEqual(rH.body.code, 422);
  const rOk = await call(SUPER, 'POST', '/admin/goods/update', { id, weight_kg: 1.2, length_cm: 12, width_cm: 8, height_cm: 5, msrp_source: 'nominal' });
  assert.strictEqual(rOk.body.code, 200);
  const det = await call(SUPER, 'GET', `/admin/goods/detail?id=${id}`);
  assert.strictEqual(Number(det.body.data.weight_kg), 1.2);
  assert.strictEqual(Number(det.body.data.length_cm), 12);
  assert.strictEqual(Number(det.body.data.msrp_mx), 9000);
});

// (f) 上架守卫两条
test('N47 (f) 上架守卫：无来源 → 422 ERR_MSRP_SOURCE_REQUIRED(含奖品 id)；面值不等 → 422 ERR_MSRP_MISMATCH(含槽位 id)；对齐后 200；既有判据照旧', async () => {
  // 一只合规的下架盒子：Σ=10000、EV≥price、回购后期望合规（复用 N03 夹具的数值关系：面 30000×odds、价 29900、rate 9200）
  db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8301, 'Caja N47', 299, 0, '{\"mx\":{\"price_cents\":29900}}')").run();
  db.prepare("INSERT INTO goods (id, name, price, msrp_mx) VALUES (60001, 'Premio N47', 300, 30000)").run(); // 无来源
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (900, 8301, 'P47', 10000, 1, '{"odds_bps":10000,"value_cents":30000,"goods_id":60001,"cashout_rate_bps":9200}')`).run();
  for (const entry of ['update', 'batchUpdate', 'batchStatus']) {
    const body = entry === 'update' ? { id: 8301, status: 1 } : entry === 'batchUpdate' ? { ids: [8301], data: { status: 1 } } : { ids: [8301], status: 1 };
    const r = await call(SUPER, 'POST', '/admin/blind_box/' + entry, body);
    assert.strictEqual(r.body.code, 422, `${entry} 应 422`);
    assert.strictEqual(r.body.msg.startsWith('ERR_MSRP_SOURCE_REQUIRED'), true);
    assert.ok(r.body.msg.includes('60001'), 'msg 含奖品 id');
    assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = 8301').get().status, 0, `${entry} 后状态不变`);
  }
  // 补来源但面值不等（goods.msrp_mx=30000 vs 槽位 31000）
  db.prepare("UPDATE goods SET msrp_source = 'https://www.mercadolibre.com.mx/p47' WHERE id = 60001").run();
  db.prepare(`UPDATE blind_box_goods SET mx_meta = '{"odds_bps":10000,"value_cents":31000,"goods_id":60001,"cashout_rate_bps":9200}' WHERE id = 900`).run();
  for (const entry of ['update', 'batchUpdate', 'batchStatus']) {
    const body = entry === 'update' ? { id: 8301, status: 1 } : entry === 'batchUpdate' ? { ids: [8301], data: { status: 1 } } : { ids: [8301], status: 1 };
    const r = await call(SUPER, 'POST', '/admin/blind_box/' + entry, body);
    assert.strictEqual(r.body.code, 422, `${entry} mismatch 应 422`);
    assert.strictEqual(r.body.msg.startsWith('ERR_MSRP_MISMATCH'), true);
    assert.ok(r.body.msg.includes('900'), 'msg 含槽位 id');
    assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = 8301').get().status, 0);
  }
  // 对齐（链接来源一次、nominal 一次）→ 200
  db.prepare(`UPDATE blind_box_goods SET mx_meta = '{"odds_bps":10000,"value_cents":30000,"goods_id":60001,"cashout_rate_bps":9200}' WHERE id = 900`).run();
  const rOk = await call(SUPER, 'POST', '/admin/blind_box/update', { id: 8301, status: 1 });
  assert.strictEqual(rOk.body.code, 200, '对齐后上架 200，实际 ' + JSON.stringify(rOk.body).slice(0, 160));
  db.prepare('UPDATE blind_box SET status = 0 WHERE id = 8301').run();
  db.prepare("UPDATE goods SET msrp_source = 'nominal' WHERE id = 60001").run();
  const rOk2 = await call(SUPER, 'POST', '/admin/blind_box/batchStatus', { ids: [8301], status: 1 });
  assert.strictEqual(rOk2.body.code, 200, 'nominal 来源同样放行');
  db.prepare('UPDATE blind_box SET status = 0 WHERE id = 8301').run();
  // 既有判据照旧：期望价值不足的上架仍 422
  db.prepare("UPDATE blind_box SET extra_config = '{\"mx\":{\"price_cents\":40000}}' WHERE id = 8301").run();
  const rEv = await call(SUPER, 'POST', '/admin/blind_box/update', { id: 8301, status: 1 });
  assert.strictEqual(rEv.body.code, 422, 'EV<price 仍 422');
  assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = 8301').get().status, 0);
});

// (g) 读取接口：无来源不给估值
test('N47 (g) fair/box/:id 与橱窗：无来源 msrp_mx=null、有来源为数值；列缺失/行缺失不抛错', async () => {
  // 盒 8301（在售）槽位 → 奖品 60001 有来源 → 数值
  db.prepare('UPDATE blind_box SET status = 1 WHERE id = 8301').run();
  const pub = await call(SUPER, 'GET', '/api/fair/box/8301');
  void pub; // fair.js 不挂本 app；用直接函数级断言替代（与实现同函数）
  // 函数级：publicMsrp
  assert.strictEqual(msrp.publicMsrp(db, 60001), 30000, '有来源返回数值');
  db.prepare("UPDATE goods SET msrp_source = NULL WHERE id = 60001").run();
  assert.strictEqual(msrp.publicMsrp(db, 60001), null, '无来源返回 null');
  assert.strictEqual(msrp.publicMsrp(db, 999999), null, '行不存在返回 null 不抛错');
  // 列缺失：临时改名模拟（SQLite 无法 drop column，用独立内存库模拟）
  const Database = require('better-sqlite3');
  const mem = new Database(':memory:');
  mem.exec('CREATE TABLE goods (id INTEGER PRIMARY KEY, msrp_mx INTEGER)');
  mem.prepare('INSERT INTO goods (id, msrp_mx) VALUES (1, 5000)').run();
  assert.strictEqual(msrp.publicMsrp(mem, 1), null, '列缺失按无来源');
  // sourcesForGoods 批量
  db.prepare("UPDATE goods SET msrp_source = 'nominal' WHERE id = 60001").run();
  const m = msrp.sourcesForGoods(db, [60001, 999999]);
  assert.strictEqual(m.get(60001).source, 'nominal');
  assert.strictEqual(m.has(999999), false);
});

// (h) BoxOdds 条件渲染（静态：模板含 v-if）
test('N47 (h) BoxOdds.vue 与 Shop.vue 的估值条件渲染', () => {
  const odds = fs.readFileSync(path.resolve(__dirname, '../../h5/src/views/fair/BoxOdds.vue'), 'utf8');
  assert.ok(/v-if="it\.msrp_mx != null"/.test(odds), 'BoxOdds 估值为 null 不渲染金额');
  const shop = fs.readFileSync(path.resolve(__dirname, '../../h5/src/views/Shop.vue'), 'utf8');
  assert.ok(/v-if="g\.msrp_mx != null"/.test(shop), '橱窗卡片估值为 null 不渲染金额（N04 留好，核对仍在）');
});

// (i) 页面路径
test('N47 (i) MxBoxMeta/MxDigitalCodes/RegionOverview 请求路径不带 /admin 双前缀；下拉路径正确', () => {
  const box = fs.readFileSync(path.resolve(__dirname, '../../admin/src/views/mx/MxBoxMeta.vue'), 'utf8');
  assert.ok(box.includes("api.get('/boxes_lite')"), '盒子下拉请求 /boxes_lite');
  assert.ok(!box.includes("'/mx/boxes_lite'"), '旧路径已移除');
  const dc = fs.readFileSync(path.resolve(__dirname, '../../admin/src/views/mx/MxDigitalCodes.vue'), 'utf8');
  assert.ok(dc.includes("api.get('/digital_codes/stock')") && dc.includes("api.post('/digital_codes/import'"), '数字码路径');
  assert.ok(!dc.includes("'/admin/digital_codes"), '无双前缀');
  const ro = fs.readFileSync(path.resolve(__dirname, '../../admin/src/views/mx/RegionOverview.vue'), 'utf8');
  assert.ok(ro.includes("api.get('/region/config')") && ro.includes("api.get('/track/reports')") && ro.includes("api.post('/region/config'"), 'RegionOverview 三处路径');
  assert.ok(!ro.includes("'/admin/"), '无双前缀');
});

// boxmeta 守卫（既有）仍然生效
test('N47 boxmeta：售价高于期望价值 → 422 且 extra_config 与 mx_meta 不变', async () => {
  const cfgBefore = db.prepare('SELECT extra_config FROM blind_box WHERE id = 8301').get().extra_config;
  const slotBefore = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = 900').get().mx_meta;
  const r = await call(SUPER, 'POST', '/admin/boxmeta/8301', { price_cents: 99999999, items: [{ bg_id: 900, odds_bps: 10000, value_cents: 30000 }] });
  assert.strictEqual(r.body.code, 422, '售价改高 → 422');
  assert.strictEqual(db.prepare('SELECT extra_config FROM blind_box WHERE id = 8301').get().extra_config, cfgBefore, 'extra_config 不变');
  assert.strictEqual(db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = 900').get().mx_meta, slotBefore, 'mx_meta 不变');
});

// (j) 数字码后台入口（守卫逻辑与审计）
test('N47 (j) digital_codes：dry-run 不落库；重复导入幂等；seed_pool 拒；审计各一行', async () => {
  const goodsId = db.prepare('SELECT id FROM blind_box_goods WHERE box_id = 8301').get().id;
  const csv = `goods_id,vendor,code\n${goodsId},vendorN47,N47-CODE-1\n${goodsId},vendorN47,N47-CODE-2`;
  const a0 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  const d0 = db.prepare('SELECT COUNT(*) c FROM digital_code').get().c;
  const dry = await call(SUPER, 'POST', '/admin/digital_codes/import', { csv, dry_run: true });
  assert.strictEqual(dry.body.code, 200);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM digital_code').get().c, d0, '试运行不落库');
  const imp = await call(SUPER, 'POST', '/admin/digital_codes/import', { csv });
  assert.strictEqual(imp.body.code, 200);
  assert.strictEqual(imp.body.data.inserted, 2, '插入 2');
  const imp2 = await call(SUPER, 'POST', '/admin/digital_codes/import', { csv });
  assert.strictEqual(imp2.body.code, 200);
  assert.strictEqual(imp2.body.data.inserted, 0, '重复导入 inserted=0');
  const seed = await call(SUPER, 'POST', '/admin/digital_codes/import', { csv: `${goodsId},seed_pool,FAKE-N47` });
  assert.strictEqual(seed.body.code, 422, 'seed_pool 被拒');
  const a1 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  assert.ok(a1 - a0 >= 4, '每次导入写审计（dry+imp+imp2+seed）');
});

// (k) 运费与出金参数
test('N47 (k) shipping/cashout 设置：保存读回一致；非法值 422；kyc 200001 拒、200000 过；cashoutLib 跟随；横幅比例校验', async () => {
  const r = await call(SUPER, 'POST', '/admin/settings/shipping', { free_threshold_cents: 60000, freight_cents: 9000 });
  assert.strictEqual(r.body.code, 200);
  const back = await call(SUPER, 'GET', '/admin/settings/shipping');
  assert.strictEqual(back.body.data.free_threshold_cents, 60000);
  assert.strictEqual(back.body.data.freight_cents, 9000);
  const bad1 = await call(SUPER, 'POST', '/admin/settings/shipping', { free_threshold_cents: -1 });
  assert.strictEqual(bad1.body.code, 422);
  const bad2 = await call(SUPER, 'POST', '/admin/settings/shipping', { freight_cents: 1.5 });
  assert.strictEqual(bad2.body.code, 422);
  const rc = await call(SUPER, 'POST', '/admin/settings/cashout', { fee_cents: 2000, min_cents: 25000 });
  assert.strictEqual(rc.body.code, 200);
  const rcBad = await call(SUPER, 'POST', '/admin/settings/cashout', { fee_cents: -5 });
  assert.strictEqual(rcBad.body.code, 422);
  const rcBad2 = await call(SUPER, 'POST', '/admin/settings/cashout', { min_cents: 1.5 });
  assert.strictEqual(rcBad2.body.code, 422);
  const kycBad = await call(SUPER, 'POST', '/admin/settings/cashout', { kyc_threshold_cents: 200001 });
  assert.strictEqual(kycBad.body.code, 422, '200001 拒');
  const cur = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout'").get();
  const beforeKyc = JSON.parse(cur.value).kyc_threshold_cents;
  assert.notStrictEqual(beforeKyc, 200001);
  const kycOk = await call(SUPER, 'POST', '/admin/settings/cashout', { kyc_threshold_cents: 200000 });
  assert.strictEqual(kycOk.body.code, 200, '200000 过');
  const cashoutLib = require('../lib/cashout');
  assert.strictEqual(cashoutLib.getSettings(db).fee_cents, 2000, 'cashoutLib.getSettings 跟随');
  assert.strictEqual(cashoutLib.getSettings(db).kyc_threshold_cents, 200000);
  // 横幅比例
  const rb = await call(SUPER, 'POST', '/admin/settings/banner_ratio', { ratio: '4 / 3' });
  assert.strictEqual(rb.body.code, 200);
  const rbBack = await call(SUPER, 'GET', '/admin/settings/banner_ratio');
  assert.strictEqual(rbBack.body.data.ratio, '4 / 3');
  const rbBad = await call(SUPER, 'POST', '/admin/settings/banner_ratio', { ratio: 'abc' });
  assert.strictEqual(rbBad.body.code, 422);
  assert.strictEqual((await call(SUPER, 'GET', '/admin/settings/banner_ratio')).body.data.ratio, '4 / 3', '非法不变');
});

// (l) 国别覆盖
test('N47 (l) region/config：读取含 effectivePolicy 有效值；只改一国保存其它国家不被写', async () => {
  const ccLib = require('../lib/cashout-country');
  const rd = await call(SUPER, 'GET', '/admin/region/config');
  assert.strictEqual(rd.body.code, 200);
  for (const [code, base] of Object.entries(ccLib.POLICIES)) {
    const eff = ccLib.effectivePolicy(db, code);
    assert.strictEqual(rd.body.data.effective[code].fee, eff.fee, `${code} 有效 fee=effectivePolicy`);
    assert.strictEqual(rd.body.data.effective[code].min, eff.min, `${code} 有效 min=effectivePolicy`);
  }
  const before = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout_country'").get();
  const beforeVal = before ? before.value : null;
  const r = await call(SUPER, 'POST', '/admin/region/config', { region_policy: { maintenance: [], open: ['MX'] }, cashout_country: { CO: { fee: 111, min: 222 } } });
  assert.strictEqual(r.body.code, 200);
  const after = JSON.parse(db.prepare("SELECT value FROM track_settings WHERE key = 'cashout_country'").get().value);
  assert.strictEqual(after.CO.fee, 111, '改过的国家写入');
  const mxBase = ccLib.POLICIES.MX;
  if (!beforeVal || !JSON.parse(beforeVal).MX) {
    assert.strictEqual(after.MX, undefined, '未编辑的 MX 不被整表写回');
  } else {
    assert.deepStrictEqual(after.MX, JSON.parse(beforeVal).MX, '未编辑的 MX 保持原覆盖');
  }
  const rdBad = await call(SUPER, 'POST', '/admin/region/config', { cashout_country: { CL: { fee: -1, min: 0 } } });
  assert.strictEqual(rdBad.body.code, 422, '负 fee 被拒');
});

// (m) 每个写接口：未登录 401、无权限 403、审计
test('N47 (m) 新写接口权限与审计', async () => {
  const endpoints = [
    ['POST', '/admin/settings/shipping', { freight_cents: 12000 }],
    ['POST', '/admin/settings/cashout', { fee_cents: 1500 }],
    ['POST', '/admin/settings/banner_ratio', { ratio: '16 / 9' }],
    ['POST', '/admin/region/config', { region_policy: { maintenance: [], open: ['MX'] } }],
  ];
  const anon = await fetch(base + endpoints[0][1], { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.strictEqual(anon.status, 401, '未登录 401');
  const a0 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  for (const [method, p, body] of endpoints) {
    const rRo = await call(RO, method, p, body);
    assert.strictEqual(rRo.status, 403, `${p} 无权限 403`);
    const rOk = await call(SUPER, method, p, body);
    assert.strictEqual(rOk.body.code, 200, `${p} 超管放行`);
  }
  const a1 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  assert.ok(a1 - a0 >= endpoints.length, '每次成功写入一行审计');
});

// 静态：迁移 038 无默认库路径
test('N47 静态：迁移 038 直接运行块要求显式 MX_DB_PATH', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../migrations/038_goods_msrp_source.js'), 'utf8');
  assert.ok(!/blindbox-mx\.db/.test(src), '不含受保护库文件名');
  assert.ok(!/MX_DB_PATH \|\|/.test(src), '不含缺省回退');
  assert.ok(/require\.main === module/.test(src) && /未指定 MX_DB_PATH/.test(src), '有显式检查');
});

test('N47 收尾', () => { server.close(); });
