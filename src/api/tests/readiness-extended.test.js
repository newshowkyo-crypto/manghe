// L09：commercial-readiness 扩项测试（7→12 + 逃生门附加 ✘）
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { buildItems } = require('../scripts/commercial-readiness');

const ENV_KEYS = ['NODE_ENV', 'MX_PROVIDER', 'DLOGIN', 'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'DLOCAL_MOCK',
  'MX_PSP_SECRET', 'PAYOUT_MODE', 'TPL_MODE', 'ESTAFETA_KEY', 'ALLOW_MOCK_IN_PROD'];
let saved = {};
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; });
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, name TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  require('../migrations/003_mx_funds_prizes')(db);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.prepare("INSERT INTO blind_box_goods (id, name, status, mx_meta) VALUES (601, 'G50', 1, '{\"fulfill_type\":\"digital\"}')").run();
  return db;
}

const nameOf = (items, kw) => items.find((i) => i[0].includes(kw));

test('默认 MOCK 态：12 项，L09 新增 5 项全 ✘，无逃生门项', () => {
  const db = memDb();
  const items = buildItems(db);
  assert.strictEqual(items.length, 12, '项数 12');
  for (const kw of ['MX 真实收款', '回调验签密钥', '出金真实通道', '3PL 真实通道', '数字码真库存']) {
    const it = nameOf(items, kw);
    assert.ok(it, '缺少项: ' + kw);
    assert.strictEqual(it[1], false, kw + ' 在 MOCK 态应如实 ✘');
  }
  assert.ok(!items.some((i) => i[0].includes('逃生门')), '未设逃生门时不应出现该项');
});

test('逐项配 env：MX 收款/密钥/3PL 点亮 ✔；出金因 real.ready()=false 如实仍 ✘', () => {
  const db = memDb();
  process.env.MX_PROVIDER = 'dlocal';
  process.env.DLOCAL_LOGIN = 'lg'; process.env.DLOCAL_TRANS_KEY = 'tk'; process.env.DLOCAL_SECRET = 'd'.repeat(32);
  process.env.DLOCAL_MOCK = 'off';
  process.env.MX_PSP_SECRET = 'p'.repeat(40);
  process.env.TPL_MODE = 'estafeta';
  process.env.ESTAFETA_KEY = 'ek';
  const items = buildItems(db);
  assert.strictEqual(nameOf(items, 'MX 真实收款')[1], true);
  assert.strictEqual(nameOf(items, '回调验签密钥')[1], true);
  assert.strictEqual(nameOf(items, '3PL 真实通道')[1], true);
  assert.strictEqual(nameOf(items, '出金真实通道')[1], false, '骨架未实现，配 env 也不得虚报 ✔');
});

test('数字码真库存：真实码覆盖 ✔ / 仅 seed_pool ✘', () => {
  const db = memDb();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (601, 'acme', 'AC-1', 'available')").run();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (601, 'seed_pool', 'MX-S-1', 'available')").run();
  assert.strictEqual(nameOf(buildItems(db), '数字码真库存')[1], true); // 真实码在即可
  const db2 = memDb();
  db2.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (601, 'seed_pool', 'MX-S-2', 'available')").run();
  assert.strictEqual(nameOf(buildItems(db2), '数字码真库存')[1], false); // 只有假码
});

test('逃生门开启：附加第 13 项 ✘', () => {
  const db = memDb();
  const items = buildItems(db, { escapeHatch: true });
  assert.strictEqual(items.length, 13);
  const last = items[items.length - 1];
  assert.ok(last[0].includes('逃生门'));
  assert.strictEqual(last[1], false);
});
