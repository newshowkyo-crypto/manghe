// LOOP-K N31：占位符渲染、两个家族、formatMinor 镜像。临时库 + run(db) 灌种子 + 子进程灌活动种子。
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n31-ph-'));
process.env.MX_DB_PATH = path.join(TMP, 'ph.db');
process.env.JWT_SECRET = 'n31-ph-test-secret-16+;';

const { getDB } = require('../lib/db');
const { renderText, listFaq, listCampaignRules, cfgValues, pctFromBps } = require('../lib/legal-docs');
const seed = require('../scripts/seed-legal-docs');

function ensureTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS agreement (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT UNIQUE NOT NULL, title TEXT, content TEXT,
    updated_at TEXT DEFAULT (datetime('now')), keyword TEXT, sort INTEGER DEFAULT 0, status INTEGER DEFAULT 1, name TEXT,
    version INTEGER NOT NULL DEFAULT 1, effective_at TEXT, legal_status TEXT NOT NULL DEFAULT 'approved', language TEXT NOT NULL DEFAULT 'es-MX'
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS track_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, name TEXT, category TEXT,
    enabled INTEGER DEFAULT 0, config TEXT, budget_total BIGINT DEFAULT 0, budget_used BIGINT DEFAULT 0,
    start_at TEXT, end_at TEXT, updated_at TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS blind_box_goods (
    id INTEGER PRIMARY KEY AUTOINCREMENT, box_id INTEGER NOT NULL, goods_name TEXT, goods_image TEXT,
    goods_level TEXT, rate REAL NOT NULL, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 1, mx_meta TEXT
  )`);
}

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

// 全局准备：建表 + 种子 + 活动种子（子进程显式带库路径 + 防误开预加载随测试进程已存在）
const db = getDB();
ensureTables(db);
seed.run(db);

test('N31 ① 五篇文档、全部问答、全部规则渲染后不含 {{', () => {
  for (const d of seed.DOCS) {
    const doc = require('../lib/legal-docs').getDoc(db, d.type);
    assert.ok(!/\{\{/.test(renderText(db, doc.title)) && !/\{\{/.test(renderText(db, doc.content)), d.type + ' 残留占位符');
  }
  const faq = listFaq(db);
  assert.ok(faq.length >= 15, 'FAQ ≥15：' + faq.length);
  for (const f of faq) assert.ok(!/\{\{/.test(f.question + f.answer), f.type + ' 残留');
});

test('N31 ② 缺省配置下的渲染值（fee 1500 / kyc 200000 / ship 12000·50000 / eta 2-5）', () => {
  const v = cfgValues(db);
  assert.strictEqual(v.cashout_fee(), 'MX$15.00');
  assert.strictEqual(v.cashout_min(), 'MX$200.00');
  assert.strictEqual(v.kyc_threshold(), 'MX$2,000.00');
  assert.strictEqual(v.shipping_fee(), 'MX$120.00');
  assert.strictEqual(v.shipping_free_threshold(), 'MX$500.00');
  assert.strictEqual(v.shipping_eta_days(), '2 a 5 días');
  const doc = require('../lib/legal-docs').getDoc(db, 'purchase_shipping');
  const html = renderText(db, doc.content);
  for (const s of ['MX$15.00', 'MX$200.00', 'MX$2,000.00', 'MX$120.00', 'MX$500.00', '2 a 5 días']) {
    assert.ok(html.includes(s), 'purchase_shipping 渲染含 ' + s);
  }
});

test('N31 ③ 改配置后渲染跟着变（cashout.fee 2500 → MX$25.00；shipping_mx 9900/3/7）', () => {
  const set = db.prepare("INSERT INTO track_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  set.run('cashout', JSON.stringify({ fee_cents: 2500 }));
  set.run('shipping_mx', JSON.stringify({ freight_cents: 9900, eta_days_min: 3, eta_days_max: 7 }));
  const v = cfgValues(db);
  assert.strictEqual(v.cashout_fee(), 'MX$25.00');
  assert.strictEqual(v.shipping_fee(), 'MX$99.00');
  assert.strictEqual(v.shipping_eta_days(), '3 a 7 días');
  // 恢复缺省
  db.prepare("DELETE FROM track_settings WHERE key IN ('cashout','shipping_mx')").run();
});

test('N31 ④ 槽位回购率区间：8000/9000/9200 → 80%–92%；改 8500 → 最小 85%', () => {
  const ins = db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (1, ?, 1000, 1, ?)');
  const mk = (bps) => ins.run('Premio ' + bps, JSON.stringify({ value_cents: 10000, cashout_rate_bps: bps, fulfill_type: 'stock' }));
  const ids = [];
  for (const bps of [8000, 9000, 9200]) { const info = mk(bps); ids.push({ id: Number(info.lastInsertRowid), bps }); }
  let v = cfgValues(db);
  assert.strictEqual(v.recycle_rate_min(), '80%');
  assert.strictEqual(v.recycle_rate_max(), '92%');
  // 把 8000 那条改成 8500 → 最小值变 85%（9000 保留；卡文：改一个槽位后最小值变 85%）
  const target = ids.find((x) => x.bps === 8000);
  db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE id = ?').run(JSON.stringify({ value_cents: 10000, cashout_rate_bps: 8500, fulfill_type: 'stock' }), target.id);
  v = cfgValues(db);
  assert.strictEqual(v.recycle_rate_min(), '85%');
  assert.strictEqual(pctFromBps(9250), '92.5%', '去尾零');
});

test('N31 ⑤ campaign 占位符：first_cashout_boost 的 bonus_cents → MX$20.00；改配置跟着变', () => {
  db.prepare(`INSERT INTO campaign_config (key, name, category, enabled, config) VALUES ('first_cashout_boost', 'Primer retiro sin comisión', 'extension', 1, ?)`).run(JSON.stringify({ bonus_cents: 2000 }));
  const html = renderText(db, 'Bono de {{campaign.bonus_cents}} al aprobarse.', { campaignKey: 'first_cashout_boost' });
  assert.strictEqual(html, 'Bono de MX$20.00 al aprobarse.');
  db.prepare("UPDATE campaign_config SET config = ? WHERE key = 'first_cashout_boost'").run(JSON.stringify({ bonus_cents: 3500 }));
  const html2 = renderText(db, 'Bono de {{campaign.bonus_cents}}.', { campaignKey: 'first_cashout_boost' });
  assert.strictEqual(html2, 'Bono de MX$35.00.');
});

test('N31 ⑥ 未知键替换为空串且 console.error 恰一次', () => {
  const calls = [];
  const orig = console.error;
  console.error = (...a) => calls.push(a.join(' '));
  try {
    const out = renderText(db, 'X {{cfg.nope}} Y {{campaign.nada}} Z', { campaignKey: 'first_cashout_boost' });
    assert.strictEqual(out, 'X  Y  Z');
    assert.strictEqual(calls.length, 2, '恰两次 error（cfg.nope + campaign.nada）：' + JSON.stringify(calls));
  } finally { console.error = orig; }
});

test('N31 ⑦ group=faq ≥15 项；七类别十主题各至少一项', () => {
  const faq = listFaq(db);
  assert.ok(faq.length >= 15, '数量：' + faq.length);
  const cats = new Set(faq.map((f) => f.category));
  const topics = new Set(faq.map((f) => f.type.match(/^faq\.([a-z_]+)\.\d+$/)[1]));
  for (const c of ['recharge', 'open', 'recycle', 'cashout', 'shipping', 'account', 'support']) assert.ok(cats.has(c), '缺类别 ' + c);
  for (const t of ['recharge', 'open', 'fairness_verify', 'recycle', 'cashout_eta', 'kyc', 'shipping', 'digital_code', 'account_exclusion', 'support']) assert.ok(topics.has(t), '缺主题 ' + t);
});

test('N31 ⑧ group=campaign_rules：对每个非 popup 活动各一项且 missing 空（子进程灌种子）；停用消失、缺规则进 missing', () => {
  // 子进程执行 seed-campaign-defaults.js（显式带 MX_DB_PATH）
  execFileSync(process.execPath, ['scripts/seed-campaign-defaults.js'], { env: { ...process.env, MX_DB_PATH: process.env.MX_DB_PATH }, cwd: path.join(__dirname, '..') });
  const { items, missing } = listCampaignRules(db);
  assert.deepStrictEqual(missing, [], 'missing 空：' + JSON.stringify(missing));
  assert.ok(items.length >= 16, '每个非 popup 活动一项：' + items.length);
  // 停用一个活动 → 消失
  db.prepare("UPDATE campaign_config SET enabled = 0 WHERE key = 'rolling_gold'").run();
  const { items: items2, missing: m2 } = listCampaignRules(db);
  assert.ok(!items2.some((i) => i.key === 'rolling_gold'), '停用活动消失');
  // 新活动无规则 → missing
  db.prepare(`INSERT INTO campaign_config (key, name, category, enabled, config) VALUES ('n31_test_camp', 'Prueba', 'evergreen', 1, '{}')`).run();
  const { missing: m3 } = listCampaignRules(db);
  assert.ok(m3.includes('n31_test_camp'), '缺规则的活动进 missing');
  db.prepare("DELETE FROM campaign_config WHERE key = 'n31_test_camp'").run();
  db.prepare("UPDATE campaign_config SET enabled = 1 WHERE key = 'rolling_gold'").run();
});

test('N31 ⑨ formatMinor 镜像：后端与前端逐字节一致（MXN/PEN/USD/COP/CLP 各一例）', () => {
  const cur = require('../lib/currency');
  // 前端 money.js 当模块求值（无外部依赖）
  const moneySrc = fs.readFileSync(path.join(__dirname, '../../h5/src/utils/money.js'), 'utf8');
  const body = moneySrc.replace(/export const /g, 'const ').replace(/export function /g, 'function ');
  const money = new Function(body + '\nreturn { formatMinor };')();
  const cases = [ ['MXN', 12345678], ['PEN', 12345678], ['USD', 123456], ['COP', 15000], ['CLP', 1234567] ];
  for (const [code, minor] of cases) {
    assert.strictEqual(cur.formatMinor(code, minor), money.formatMinor(code, minor), code + ' 两端逐字节一致');
  }
});
