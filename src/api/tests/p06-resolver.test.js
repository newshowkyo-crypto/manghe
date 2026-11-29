// LOOP-P P06：运行时 credential resolver——行为测试。
// 统一读取口径：vault（撤销/缺失拒绝）→ env（显式值）；明确优先级、来源与缺失错误；
// 生产环境 provider 凭证未配置时不得静默回退 mock（resolve 缺失 → ERR_CRED_MISSING）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p06-resolver-test-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p06-guard-' + Date.now() + '.sqlite');

const K = 'a'.repeat(64);
const { CONFIG_ENCRYPTION_KEY, SMS_TWILIO_AUTH_TOKEN, DLOCAL_SECRET, SMS_PROVIDER, GENERIC_PAYOUT_SECRET } = {
  CONFIG_ENCRYPTION_KEY: 'c'.repeat(64),
  SMS_TWILIO_AUTH_TOKEN: 'twilio-token-1234567890abcdef',
  DLOCAL_SECRET: 'dlocal-secret-1234567890abcdef',
  SMS_PROVIDER: 'twilio',
  GENERIC_PAYOUT_SECRET: 'payout-secret-1234567890abcdef',
};

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p06-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p06' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P06 (a) env 来源解析：值与 source=env；缺失抛 ERR_CRED_MISSING（含键名）', () => {
  process.env.CONFIG_ENCRYPTION_KEY = CONFIG_ENCRYPTION_KEY;
  process.env.SMS_TWILIO_AUTH_TOKEN = SMS_TWILIO_AUTH_TOKEN;
  const r = require('../lib/credential-resolver');
  const out = r.resolve(process.env, null, 'SMS_TWILIO_AUTH_TOKEN');
  assert.strictEqual(out.value, SMS_TWILIO_AUTH_TOKEN);
  assert.strictEqual(out.source, 'env');
  assert.throws(() => r.resolve(process.env, null, 'SMS_ALIYUN_ACCESS_KEY_SECRET'), (e) => {
    assert.strictEqual(e.code, 'ERR_CRED_MISSING');
    assert.ok(e.message.includes('SMS_ALIYUN_ACCESS_KEY_SECRET'));
    return true;
  }, '缺失必须带键名的 ERR_CRED_MISSING');
});

test('P06 (b) vault 优先于 env：vault 有值用 vault（source=vault）；vault 撤销 → env 兜底或显式缺失（绝不静默 mock）', () => {
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = CONFIG_ENCRYPTION_KEY;
    process.env.DLOCAL_SECRET = 'env-fallback-value';
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    const r = require('../lib/credential-resolver');
    // 无 vault → env
    let out = r.resolve(process.env, db, 'DLOCAL_SECRET');
    assert.strictEqual(out.source, 'env');
    // vault 有值 → vault 优先
    vault.set('DLOCAL_SECRET', DLOCAL_SECRET);
    out = r.resolve(process.env, db, 'DLOCAL_SECRET');
    assert.strictEqual(out.value, DLOCAL_SECRET);
    assert.strictEqual(out.source, 'vault');
    // vault 撤销 → 回落 env（撤销不是配置；显式 env 仍有效）
    vault.revoke('DLOCAL_SECRET');
    out = r.resolve(process.env, db, 'DLOCAL_SECRET');
    assert.strictEqual(out.source, 'env', '撤销后回落 env');
    assert.strictEqual(out.value, 'env-fallback-value');
    // 撤销且无 env → ERR_CRED_MISSING（不静默）
    delete process.env.DLOCAL_SECRET;
    assert.throws(() => r.resolve(process.env, db, 'DLOCAL_SECRET'), (e) => e.code === 'ERR_CRED_MISSING');
  } finally { cleanup(); }
});

test('P06 (c) provider 组解析：resolveGroup 按盘点键组取齐——缺一键即 ERR_CRED_MISSING 列出全部缺失键', () => {
  const r = require('../lib/credential-resolver');
  const env = { SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32) };
  assert.throws(() => r.resolveGroup(env, null, 'sms.twilio'), (e) => {
    assert.strictEqual(e.code, 'ERR_CRED_MISSING');
    const missing = JSON.stringify(e.details || e.message);
    assert.ok(missing.includes('SMS_TWILIO_AUTH_TOKEN'), '列出缺的 token');
    assert.ok(missing.includes('SMS_TWILIO_FROM'), '列出缺的 from');
    return true;
  });
  env.SMS_TWILIO_AUTH_TOKEN = SMS_TWILIO_AUTH_TOKEN;
  env.SMS_TWILIO_FROM = '+52 55 1234 5678';
  const grp = r.resolveGroup(env, null, 'sms.twilio');
  assert.strictEqual(grp.values.SMS_TWILIO_AUTH_TOKEN, SMS_TWILIO_AUTH_TOKEN);
  assert.ok(grp.missing.length === 0);
});

test('P06 (d) 生产禁 mock：生产 + provider 模式解析为 mock 通道 → resolveChannelGuard 显式拒绝（不静默回退）', () => {
  const r = require('../lib/credential-resolver');
  // 生产 + SMS_PROVIDER=mock
  const prod = { NODE_ENV: 'production', SMS_PROVIDER: 'mock' };
  assert.throws(() => r.assertNotMock(prod, 'SMS_PROVIDER', 'sms'), /ERR_MOCK_IN_PROD/, '生产 mock 显式拒绝');
  // 非生产允许 mock（开发态）
  const dev = { NODE_ENV: 'development', SMS_PROVIDER: 'mock' };
  assert.ok(r.assertNotMock(dev, 'SMS_PROVIDER', 'sms') === true, '非生产 mock 放行');
});

test('P06 (e) masked 视图：describe() 只回 configured/masked/source——不含明文', () => {
  process.env.CONFIG_ENCRYPTION_KEY = CONFIG_ENCRYPTION_KEY;
  process.env.SMS_TWILIO_AUTH_TOKEN = SMS_TWILIO_AUTH_TOKEN;
  const r = require('../lib/credential-resolver');
  const d = r.describe(process.env, null, 'SMS_TWILIO_AUTH_TOKEN');
  assert.strictEqual(d.configured, true);
  assert.ok(d.masked && !d.masked.includes('twilio-token'), '掩码不含明文片段');
  assert.strictEqual(d.source, 'env');
  assert.ok(!JSON.stringify(d).includes(SMS_TWILIO_AUTH_TOKEN), 'describe 全 JSON 无明文');
  const d2 = r.describe({}, null, 'SMS_TWILIO_AUTH_TOKEN');
  assert.strictEqual(d2.configured, false);
  assert.strictEqual(d2.source, null);
});
