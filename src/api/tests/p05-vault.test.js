// LOOP-P P05：加密 secret vault——行为测试。
// 核心纪律：
//   master key 只来自 CONFIG_ENCRYPTION_KEY（环境/KMS）——缺失/弱 key 拒绝启动 vault（不得有默认值）
//   AES-256-GCM（AEAD）：每条 secret 独立 nonce；密文+tag+hash 落库；库内任何字段不含明文
//   错误 master key 解密失败（GCM tag 校验拒绝）→ 显式错误而非静默错值
//   撤销（revoke）后不可读；轮换产生新版本、旧版本保留可回滚
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p05-vault-test-secret-16+';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p05-guard-' + Date.now() + '.sqlite');

const K = 'c'.repeat(64); // hex 32 字节 master key（测试用，不入任何 fixture 仓库文件）

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p05-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p05' });
  return { db, dir, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P05 (a) 无 master key 拒绝启动（不能有固定默认值）', () => {
  const saved = process.env.CONFIG_ENCRYPTION_KEY;
  delete process.env.CONFIG_ENCRYPTION_KEY;
  try {
    assert.throws(() => require('../lib/config-vault').assertMasterKey(), /CONFIG_ENCRYPTION_KEY/, '缺 key 必须 throw');
  } finally {
    if (saved === undefined) delete process.env.CONFIG_ENCRYPTION_KEY; else process.env.CONFIG_ENCRYPTION_KEY = saved;
  }
  // 弱 key（<32 字节）同样拒绝
  process.env.CONFIG_ENCRYPTION_KEY = 'short-key';
  assert.throws(() => require('../lib/config-vault').assertMasterKey(), /32/, '弱 key 必须 throw');
});

test('P05 (b) 写入→库内无明文（密文+nonce+tag+hash）；读回等值', () => {
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    const vault = require('../lib/config-vault');
    const dbmod = { getDB: () => db }; // 注入库（vault 按需取连接）
    const v = vault.withDb(dbmod);
    v.set('DLOCAL_SECRET', 'real-secret-value-1234567890');
    const row = db.prepare('SELECT * FROM config_vault WHERE key = ?').get('DLOCAL_SECRET');
    assert.ok(row, 'vault 行存在');
    const blob = JSON.stringify(row);
    assert.ok(!blob.includes('real-secret-value'), '库内不含明文');
    assert.ok(row.nonce && row.tag && row.ciphertext && row.sha256, 'nonce/tag/ciphertext/hash 齐备');
    assert.strictEqual(row.version, 1);
    assert.strictEqual(row.revoked, 0);
    // 读回等值
    assert.strictEqual(v.get('DLOCAL_SECRET'), 'real-secret-value-1234567890');
    // 状态（无明文）：configured + 掩码
    const st = v.status(db, 'DLOCAL_SECRET');
    assert.strictEqual(st.configured, true);
    assert.ok(st.masked.endsWith('7890') && !st.masked.includes('real-secret-value'), '掩码只含末 4 位');
    assert.ok(st.updated_at && typeof st.revoked === 'boolean');
  } finally { cleanup(); }
});

test('P05 (c) 错误 master key：解密失败显式报错（GCM tag 校验），不返回错值', () => {
  const { db, cleanup } = makeDb();
  try {
    const vault = require('../lib/config-vault');
    const v = vault.withDb({ getDB: () => db });
    process.env.CONFIG_ENCRYPTION_KEY = K;
    v.set('GENERIC_PSP_SECRET', 'psp-secret-abcdef1234567890');
    process.env.CONFIG_ENCRYPTION_KEY = 'd'.repeat(64); // 换错 key
    assert.throws(() => v.get('GENERIC_PSP_SECRET'), /ERR_VAULT_DECRYPT/, '错 key 解密必须 throw ERR_VAULT_DECRYPT');
    // 库不受影响
    const row = db.prepare('SELECT * FROM config_vault WHERE key = ?').get('GENERIC_PSP_SECRET');
    assert.ok(!JSON.stringify(row).includes('psp-secret-abcdef'));
  } finally { cleanup(); }
});

test('P05 (d) 轮换产生版本 2，旧版本保留；回滚到版本 1 等值', () => {
  const { db, cleanup } = makeDb();
  try {
    const vault = require('../lib/config-vault');
    const v = vault.withDb({ getDB: () => db });
    process.env.CONFIG_ENCRYPTION_KEY = K;
    v.set('SMS_TWILIO_AUTH_TOKEN', 'token-v1-aaaaaaaaaaaaaaaa');
    v.set('SMS_TWILIO_AUTH_TOKEN', 'token-v2-bbbbbbbbbbbbbbbb');
    assert.strictEqual(v.get('SMS_TWILIO_AUTH_TOKEN'), 'token-v2-bbbbbbbbbbbbbbbb');
    const versions = db.prepare('SELECT version FROM config_vault_versions WHERE key = ? ORDER BY version').all('SMS_TWILIO_AUTH_TOKEN').map((r) => r.version);
    assert.deepStrictEqual(versions, [1, 2], '两个版本都在');
    v.rollback('SMS_TWILIO_AUTH_TOKEN', 1);
    assert.strictEqual(v.get('SMS_TWILIO_AUTH_TOKEN'), 'token-v1-aaaaaaaaaaaaaaaa');
    // 回滚本身产生版本 3（内容=v1）——版本链单调
    const cur = db.prepare('SELECT version FROM config_vault WHERE key = ?').get('SMS_TWILIO_AUTH_TOKEN');
    assert.strictEqual(cur.version, 3);
  } finally { cleanup(); }
});

test('P05 (e) 撤销后 get 拒绝、status.revoked=true；重新写入解除撤销', () => {
  const { db, cleanup } = makeDb();
  try {
    const vault = require('../lib/config-vault');
    const v = vault.withDb({ getDB: () => db });
    process.env.CONFIG_ENCRYPTION_KEY = K;
    v.set('ESTAFETA_KEY', 'estafeta-key-0123456789abcdef');
    v.revoke('ESTAFETA_KEY');
    assert.throws(() => v.get('ESTAFETA_KEY'), /ERR_VAULT_REVOKED/, '撤销后读取必须 throw');
    const st = v.status(db, 'ESTAFETA_KEY');
    assert.strictEqual(st.revoked, true);
    assert.strictEqual(st.configured, false, '撤销后 configured=false');
    v.set('ESTAFETA_KEY', 'estafeta-key-ffffffffffffffff');
    assert.strictEqual(v.get('ESTAFETA_KEY'), 'estafeta-key-ffffffffffffffff', '重新写入解除撤销');
  } finally { cleanup(); }
});

test('P05 (f) master key 形状白名单：64 hex 或 ≥32 字节随机串；缺省弱值（changeme 等）拒绝', () => {
  const vault = require('../lib/config-vault');
  const saved = process.env.CONFIG_ENCRYPTION_KEY;
  try {
    for (const bad of ['changeme', 'your-vault-key-here', '1'.repeat(31), '']) {
      process.env.CONFIG_ENCRYPTION_KEY = bad;
      assert.throws(() => vault.assertMasterKey(), /CONFIG_ENCRYPTION_KEY|32/, '弱 key 拒绝: ' + JSON.stringify(bad));
    }
    process.env.CONFIG_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    assert.ok(vault.assertMasterKey(), '32 字节 base64 合法');
    process.env.CONFIG_ENCRYPTION_KEY = K;
    assert.ok(vault.assertMasterKey(), '64 hex 合法');
  } finally {
    if (saved === undefined) delete process.env.CONFIG_ENCRYPTION_KEY; else process.env.CONFIG_ENCRYPTION_KEY = saved;
  }
});
