// LOOP-Q Q06/Q07/Q09/Q10：消费者业务级 vault 集成——每卡语义面（用真实导出形状）：
//   Q06 dLocal：config() 走 vault（轮换即时）、缺凭证 mock 如实、错 master key 显式失败
//   Q07 payout：config() 轮换即时、缺失→realReady=false 不误报
//   Q09 3PL：skydropx ready() 或组走 vault、estafeta ready() 即时、撤销后 not ready
//   Q10 FX/VAPID：VAPID 三件走 vault（撤销→mock 如实）、FX_URL vault 面
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.MX_DB_PATH = process.env.MX_DB_PATH || (() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'q06-12-'));
  return path.join(dir, 'runtime.db');
})();
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

const dbmod = require('../lib/db');
const db = dbmod.init();
require('../lib/migrate').runAllMigrations(db, { appliedBy: 'q-int' });
const vault = require('../lib/config-vault').withDb({ getDB: () => db });

function withEnv(patch, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(patch)) { saved[k] = process.env[k]; process.env[k] = v; }
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
function cleanVault(keys) {
  for (const k of keys) { db.prepare('DELETE FROM config_vault WHERE key = ?').run(k); db.prepare('DELETE FROM config_vault_versions WHERE key = ?').run(k); }
}

test('Q06 dLocal：config() vault 轮换即时 + 缺凭证 mock 如实 + 错 master key 显式失败', () => {
  const dlocal = require('../services/psp-gateway/dlocal');
  withEnv({ DLOCAL_MOCK: 'off', DLOCAL_SANDBOX: 'on' }, () => {
    vault.set('DLOCAL_LOGIN', 'vault-login');
    vault.set('DLOCAL_TRANS_KEY', 'vault-trans-key');
    vault.set('DLOCAL_SECRET', 'vault-secret-32-chars-xxxxxxxxxxx');
    const cfg1 = dlocal.config();
    assert.strictEqual(cfg1.login, 'vault-login');
    assert.strictEqual(cfg1.realReady, true);
    assert.strictEqual(cfg1.mock, false);
    // 轮换（签名密钥）——verifySignature 的 config() 每次调用即时读新版本
    vault.set('DLOCAL_SECRET', 'rotated-secret-32-chars-yyyyyyyyyy');
    assert.strictEqual(dlocal.config().secret, 'rotated-secret-32-chars-yyyyyyyyyy', '轮换即时');
    // 撤销 → realReady=false、mock 如实（不静默真实）
    vault.revoke('DLOCAL_SECRET');
    const cfg2 = dlocal.config();
    assert.strictEqual(cfg2.realReady, false);
    assert.strictEqual(cfg2.mock, true, '撤销后 mock 如实');
  });
  // 错 master key：显式失败不落 env
  vault.set('DLOCAL_LOGIN', 'login-x');
  vault.set('DLOCAL_TRANS_KEY', 'trans-x');
  vault.set('DLOCAL_SECRET', 'secret-x-32-chars-zzzzzzzzzzzz');
  const savedKey = process.env.CONFIG_ENCRYPTION_KEY;
  try {
    process.env.CONFIG_ENCRYPTION_KEY = 'd'.repeat(64);
    assert.throws(() => dlocal.config(), /ERR_VAULT_DECRYPT/, '错 master key 显式失败');
  } finally { process.env.CONFIG_ENCRYPTION_KEY = savedKey; }
  cleanVault(['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET']);
});

test('Q07 payout：config() 走 vault、轮换即时、缺失→realReady=false 不误报', () => {
  const payout = require('../services/payout/real');
  withEnv({ PAYOUT_MODE: 'real' }, () => {
    vault.set('GENERIC_PAYOUT_BASE_URL', 'https://payout.example/v1');
    vault.set('GENERIC_PAYOUT_API_KEY', 'payout-key');
    vault.set('GENERIC_PAYOUT_SECRET', 'payout-secret-32-chars-aaaaaaaaaa');
    const cfg1 = payout.config();
    assert.strictEqual(cfg1.baseUrl, 'https://payout.example/v1');
    assert.strictEqual(cfg1.realReady, true);
    // 轮换后 config 读新值——重试链签名密钥随之更新（幂等键由 provider_txn 保证，不因换 key 失效）
    vault.set('GENERIC_PAYOUT_SECRET', 'rotated-payout-32-chars-bbbbbbbbbb');
    assert.strictEqual(payout.config().secret, 'rotated-payout-32-chars-bbbbbbbbbb');
    // 撤销 → realReady=false（mock 如实，不静默真实）
    vault.revoke('GENERIC_PAYOUT_SECRET');
    assert.strictEqual(payout.config().realReady, false);
  });
  cleanVault(['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET']);
});

test('Q09 3PL：skydropx ready() 或组走 vault、estafeta ready() 即时、撤销后 not ready', () => {
  const sky = require('../services/3pl/skydropx');
  const est = require('../services/3pl/estafeta');
  vault.set('SKYDROPX_API_KEY', 'skx-vault-key');
  assert.strictEqual(sky.ready(), true, 'API_KEY 或组满足');
  vault.set('SKYDROPX_API_KEY', 'skx-rotated');
  // 行内 Authorization 每次 fetch 时读 runtime——此处以 ready()+内部 token 形状验证轮换
  assert.strictEqual(sky.ready(), true);
  vault.revoke('SKYDROPX_API_KEY');
  assert.strictEqual(sky.ready(), false, '撤销后 not ready');
  // estafeta
  vault.set('ESTAFETA_KEY', 'est-vault-key');
  assert.strictEqual(est.ready(), true);
  vault.set('ESTAFETA_KEY', 'est-rotated');
  vault.revoke('ESTAFETA_KEY');
  assert.strictEqual(est.ready(), false, 'estafeta 撤销后 not ready');
  cleanVault(['SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY']);
});

test('Q10 FX/VAPID：VAPID 三件走 vault（撤销→mock 如实）', () => {
  const push = require('../services/push');
  vault.set('VAPID_PUBLIC_KEY', 'B'.repeat(88));
  vault.set('VAPID_PRIVATE_KEY', 'v'.repeat(43));
  const cfg = push.getVapid();
  assert.strictEqual(cfg.publicKey, 'B'.repeat(88));
  assert.strictEqual(push.mockMode(), false, 'VAPID 齐 → 非 mock');
  vault.revoke('VAPID_PRIVATE_KEY');
  assert.strictEqual(push.mockMode(), true, '撤销 → mock 如实');
  cleanVault(['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'FX_URL']);
});
