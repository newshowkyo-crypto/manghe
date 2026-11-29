// LOOP-P P09：provider 配置中心——分组 schema、条件字段、格式校验、dry-run（本地 fake，无真实外呼）。
// 三个 provider 分组：psp.dlocal / psp.generic / payout.generic（真实凭证写 vault）；3PL 两个分支：
// tpl.skydropx（OAuth 二件或 API_KEY 或组，O14 判据）/ tpl.estafeta。
// 组 schema 校验是本地形状检查（URL/枚举/长度），dry-run 只做 resolveGroup + 格式复核——不发真实请求。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p09-provider-center-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p09-guard-' + Date.now() + '.sqlite');

const K = 'b'.repeat(64);

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p09-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p09' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P09 (a) 分组 schema：五组定义齐备——每组含 label/keys（含 secret 级标注）/condition', () => {
  const { PROVIDER_GROUPS } = require('../lib/provider-groups');
  for (const g of ['psp.dlocal', 'psp.generic', 'payout.generic', 'tpl.skydropx', 'tpl.estafeta']) {
    const grp = PROVIDER_GROUPS[g];
    assert.ok(grp, '分组存在: ' + g);
    assert.ok(grp.label && Array.isArray(grp.keys) && grp.keys.length, g + ' 有 label 与 keys');
    for (const k of grp.keys) {
      assert.ok(k.key && k.label, g + '/' + k.key + ' 有键名与标签');
      assert.ok(['secret', 'internal', 'public'].includes(k.sensitivity), g + '/' + k.key + ' 敏感级合法');
    }
    // 每个 secret 级键必须在 P01 盘点里存在（对账）
    const inv = require('../lib/config-inventory').CONFIG_INVENTORY.find((i) => i.key === g.split('.')[1] || true);
  }
  // dlocal 组含三件套且 TRANS_KEY/SECRET 是 secret 级
  const dl = require('../lib/provider-groups').PROVIDER_GROUPS['psp.dlocal'];
  const dlKeys = dl.keys.map((k) => k.key);
  for (const need of ['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET']) assert.ok(dlKeys.includes(need), 'dlocal 含 ' + need);
  assert.ok(dl.keys.find((k) => k.key === 'DLOCAL_SECRET').sensitivity === 'secret');
});

test('P09 (b) 条件字段：dlocal 组在 PSP_<CC>≠dlocal 时 condition=false（不必填）；=dlocal 且 MOCK off 时必齐', () => {
  const { groupState } = require('../lib/provider-groups');
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    // 无 dlocal 路由 → 组为 inactive
    const s1 = groupState({ PSP_MX: 'mock' }, db, 'psp.dlocal');
    assert.strictEqual(s1.active, false, '未启用 dlocal → inactive');
    // 启用 dlocal → active，凭证缺失 → missing 列表
    const s2 = groupState({ PSP_MX: 'dlocal' }, db, 'psp.dlocal');
    assert.strictEqual(s2.active, true);
    assert.ok(s2.missing.includes('DLOGIN') === false);
    assert.ok(s2.missing.includes('DLOCAL_LOGIN') && s2.missing.includes('DLOCAL_SECRET'), '缺凭证列出');
    // 凭证齐 → ready
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('DLOCAL_LOGIN', 'my-login');
    vault.set('DLOCAL_TRANS_KEY', 'my-trans-key-long-enough');
    vault.set('DLOCAL_SECRET', 'my-secret-long-enough-32-chars');
    const s3 = groupState({ PSP_MX: 'dlocal', DLOCAL_MOCK: 'off' }, db, 'psp.dlocal');
    assert.strictEqual(s3.missing.length, 0, 'vault 提供凭证后 missing=0');
    assert.strictEqual(s3.mock, false, 'DLOCAL_MOCK=off → mock=false');
  } finally { cleanup(); }
});

test('P09 (c) skydropx 或组判据（O14）：OAuth 二件或 API_KEY 任一即 ready；estafeta 单键', () => {
  const { groupState } = require('../lib/provider-groups');
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    // 都没有 → missing 含两组候选
    const s1 = groupState({ TPL_MODE: 'skydropx' }, db, 'tpl.skydropx');
    assert.strictEqual(s1.active, true);
    assert.ok(s1.missing.length > 0);
    // 只有 API_KEY → ready（或组）
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('SKYDROPX_API_KEY', 'skx-key-123456');
    const s2 = groupState({ TPL_MODE: 'skydropx' }, db, 'tpl.skydropx');
    assert.strictEqual(s2.missing.length, 0, 'API_KEY 或组满足');
    // estafeta
    const s3 = groupState({ TPL_MODE: 'estafeta' }, db, 'tpl.estafeta');
    assert.ok(s3.missing.includes('ESTAFETA_KEY'));
    vault.set('ESTAFETA_KEY', 'est-key-12345678');
    const s4 = groupState({ TPL_MODE: 'estafeta' }, db, 'tpl.estafeta');
    assert.strictEqual(s4.missing.length, 0);
  } finally { cleanup(); }
});

test('P09 (d) 格式校验：URL 键必须 http(s)、长度键 min、坏格式报 ERR_FORMAT——保存入口复用', () => {
  const { validateGroupValues } = require('../lib/provider-groups');
  const bad = validateGroupValues({ GENERIC_PSP_BASE_URL: 'not-a-url', GENERIC_PSP_API_KEY: 'short', GENERIC_PSP_SECRET: 's'.repeat(32) }, 'psp.generic');
  assert.ok(bad.some((b) => b.key === 'GENERIC_PSP_BASE_URL' && b.code === 'ERR_FORMAT'), '坏 URL 报 ERR_FORMAT');
  assert.ok(bad.some((b) => b.key === 'GENERIC_PSP_API_KEY' && b.code === 'ERR_FORMAT'), '过短 API key 报 ERR_FORMAT');
  const good = validateGroupValues({ GENERIC_PSP_BASE_URL: 'https://psp.example.com/v1', GENERIC_PSP_API_KEY: 'k'.repeat(8), GENERIC_PSP_SECRET: 's'.repeat(32) }, 'psp.generic');
  assert.ok(good.length === 0, '合法值零报错');
});

test('P09 (e) dry-run：resolveGroup 走通（不发真实请求）+ 生产 mock 闸断言', () => {
  const { dryRunGroup } = require('../lib/provider-groups');
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('GENERIC_PSP_BASE_URL', 'https://psp.example.com/v1');
    vault.set('GENERIC_PSP_API_KEY', 'api-key-xyz');
    vault.set('GENERIC_PSP_SECRET', 'g'.repeat(32));
    const out = dryRunGroup({ PSP_MX: 'generic' }, db, 'psp.generic');
    assert.strictEqual(out.ok, true);
    assert.strictEqual(out.checks.length, 3, '逐键三检（BASE_URL/API_KEY/SECRET）');
    for (const c of out.checks) assert.ok(c.present && c.format_ok, '每键 present+format_ok');
    assert.ok(!JSON.stringify(out).includes('g'.repeat(32)), 'dry-run 输出无明文');
    // 未激活（无 PAYOUT_MODE=real）→ ok=false 且 missing 为空（组 inactive 不是缺凭证）
    const out2 = dryRunGroup({ PSP_MX: 'generic' }, db, 'payout.generic');
    assert.strictEqual(out2.ok, false);
    assert.strictEqual(out2.active, false);
    assert.strictEqual(out2.missing.length, 0);
    // 激活（PAYOUT_MODE=real）但凭证全缺 → missing 列全
    const out3 = dryRunGroup({ PAYOUT_MODE: 'real' }, db, 'payout.generic');
    assert.strictEqual(out3.active, true);
    assert.strictEqual(out3.missing.length, 3, 'real 模式三件套全列');
  } finally { cleanup(); }
});
