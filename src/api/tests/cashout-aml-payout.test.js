// E13/E14：AML 国别阈值 + payout Provider 国别化
const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const cashoutLib = require('../lib/cashout');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  return db;
}

test('E13：MX 沿用 UMA 语义（回归）', () => {
  const db = memDb();
  const aml = cashoutLib.getAml(db, 'MX');
  assert.strictEqual(aml.mode, 'uma');
  assert.strictEqual(aml.provisional, false, 'MX 已定稿非 provisional');
  const uma = cashoutLib.getUma(db);
  assert.strictEqual(uma.uma_mxn, 108.57);
  assert.strictEqual(uma.id_image_threshold_uma, 325);
});

test('E13：CO/CL/PE minor 阈值 + provisional 标注 + 配置覆盖', () => {
  const db = memDb();
  const co = cashoutLib.getAml(db, 'CO');
  assert.strictEqual(co.mode, 'minor');
  assert.strictEqual(co.kyc_threshold_minor, 4000000);
  assert.strictEqual(co.provisional, true, '初值待合规复核');
  const cl = cashoutLib.getAml(db, 'CL');
  assert.strictEqual(cl.kyc_threshold_minor, 1000000);
  const pe = cashoutLib.getAml(db, 'PE');
  assert.strictEqual(pe.uif_threshold_minor, 800000);
  // 覆盖层
  db.prepare("INSERT INTO track_settings (key, value, updated_at) VALUES ('aml_co', '{\"kyc_threshold_minor\":1}', datetime('now'))").run();
  assert.strictEqual(cashoutLib.getAml(db, 'CO').kyc_threshold_minor, 1, 'aml_<cc> 覆盖');
});

test('E14：payout 四国 Provider 前缀 + MX 回归 CX', () => {
  const db = memDb();
  for (const [country, prefix, provider] of [['MX', 'CX', 'MOCK_STP'], ['CO', 'NEQ', 'MOCK_NEQUI'], ['CL', 'TRF', 'MOCK_TRANSFERENCIA'], ['PE', 'YAP', 'MOCK_YAPE']]) {
    const r = cashoutLib.payout(db, { id: 1, country });
    assert.ok(r.spei_ref.startsWith(prefix), country + ' 前缀 ' + prefix);
    assert.strictEqual(r.provider, provider);
  }
  const noCountry = cashoutLib.payout(db, { id: 1 });
  assert.ok(noCountry.spei_ref.startsWith('CX'), '缺省 MX 回归');
});
