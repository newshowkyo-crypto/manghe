// LOOP-P P02：配置领域模型与状态机——行为测试。
// 状态机七态：unconfigured / configured / invalid_format / pending_verification / verified / restart_required / revoked
// 五类域复用 P01 盘点（provider/deployment/compliance/operations/inventory）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p02-config-model-secret-16';
// G-90：显式临时库路径（本测试自建 better-sqlite3 连接，lib/db 的路径仅作守卫豁免）
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p02-guard-' + Date.now() + '.sqlite');

const { CONFIG_STATES, stateOf, applyEvent, CONFIG_DOMAINS, computeState } = require('../lib/config-model');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p02-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p02' });
  return { db, dir, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P02 (a) 七态白名单与状态转移表完整（非法转移被拒）', () => {
  assert.deepStrictEqual([...CONFIG_STATES].sort(), ['configured', 'invalid_format', 'pending_verification', 'restart_required', 'revoked', 'unconfigured', 'verified'].sort());
  // 合法转移：unconfigured → configured（写入）
  assert.strictEqual(applyEvent('unconfigured', 'write', { formatOk: true }), 'configured');
  // configured + 格式错 → invalid_format
  assert.strictEqual(applyEvent('configured', 'write', { formatOk: false }), 'invalid_format');
  // configured → pending_verification（发起 dry-run 校验）
  assert.strictEqual(applyEvent('configured', 'request_verification'), 'pending_verification');
  // pending_verification → verified（校验通过）
  assert.strictEqual(applyEvent('pending_verification', 'verification_passed'), 'verified');
  // pending_verification 校验失败 → configured（回到已配置，不炸状态）
  assert.strictEqual(applyEvent('pending_verification', 'verification_failed'), 'configured');
  // verified/configured → revoked（撤销）
  assert.strictEqual(applyEvent('verified', 'revoke'), 'revoked');
  assert.strictEqual(applyEvent('configured', 'revoke'), 'revoked');
  // revoked → configured（重新写入）
  assert.strictEqual(applyEvent('revoked', 'write', { formatOk: true }), 'configured');
  // 需重启：配置项声明 restart_required 且有未应用改动 → restart_required 压倒其它非撤销态
  assert.strictEqual(applyEvent('configured', 'write', { formatOk: true, restartRequired: true }), 'restart_required');
  assert.strictEqual(applyEvent('verified', 'write', { formatOk: true, restartRequired: true }), 'restart_required');
  // 非法转移：unconfigured 直接 verify / revoked 直接 verify
  assert.strictEqual(applyEvent('unconfigured', 'verification_passed'), 'unconfigured');
  assert.strictEqual(applyEvent('revoked', 'verification_passed'), 'revoked');
  // 未知事件 → 状态不变
  assert.strictEqual(applyEvent('configured', 'nonsense_event'), 'configured');
});

test('P02 (b) computeState：机器表驱动——presence/format/validation/revoked/restart 五输入定一态', () => {
  // 未配置
  assert.strictEqual(computeState({ present: false }), 'unconfigured');
  // 配置但格式错
  assert.strictEqual(computeState({ present: true, formatOk: false }), 'invalid_format');
  // 撤销压倒一切（有值但 revoked）
  assert.strictEqual(computeState({ present: true, formatOk: true, revoked: true }), 'revoked');
  // 校验通过过
  assert.strictEqual(computeState({ present: true, formatOk: true, lastVerification: 'passed' }), 'verified');
  // 待验证（有值、无校验结果）
  assert.strictEqual(computeState({ present: true, formatOk: true }), 'pending_verification');
  // 需重启（值新于上次进程启动）
  assert.strictEqual(computeState({ present: true, formatOk: true, restartRequired: true }), 'restart_required');
  // 非法输入拒绝（formatOk 非布尔）
  assert.strictEqual(computeState({ present: 'yes' }), 'unconfigured');
});

test('P02 (c) stateOf：临时库真实读取——普通键写 track_settings 后状态流转、secret 键只看 vault 状态位', () => {
  const { db, cleanup } = makeDb();
  try {
    // 普通键：未写入 → unconfigured
    assert.strictEqual(stateOf(db, { key: 'shipping_mx', store: 'track_settings', sensitivity: 'public' }), 'unconfigured');
    // 写入合法值 → pending_verification
    db.prepare("INSERT INTO track_settings (key, value) VALUES ('shipping_mx', ?)").run(JSON.stringify({ free_threshold_cents: 50000, freight_cents: 12000 }));
    const st = stateOf(db, { key: 'shipping_mx', store: 'track_settings', sensitivity: 'public', validate: () => ({ ok: true }) });
    assert.strictEqual(st, 'pending_verification');
    // 写入坏值 → invalid_format
    db.prepare("UPDATE track_settings SET value = 'not-json' WHERE key = 'shipping_mx'").run();
    assert.strictEqual(stateOf(db, { key: 'shipping_mx', store: 'track_settings', sensitivity: 'public' }), 'invalid_format');
    // secret 键（vault 态，P05 前一律 unconfigured——vault 表还不存在）
    assert.strictEqual(stateOf(db, { key: 'DLOCAL_SECRET', store: 'vault', sensitivity: 'secret' }), 'unconfigured');
  } finally { cleanup(); }
});

test('P02 (d) 领域模型：五类域全量覆盖 P01 盘点条目（无游离条目）', () => {
  const { CONFIG_INVENTORY, DOMAINS } = require('../lib/config-inventory');
  assert.deepStrictEqual([...CONFIG_DOMAINS].sort(), [...DOMAINS].sort());
  for (const item of CONFIG_INVENTORY) {
    const st = computeState({ present: false, domain: item.domain });
    assert.ok(CONFIG_STATES.has(st), item.key + ' 状态在白名单内');
  }
});
