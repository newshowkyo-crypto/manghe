// LOOP-Q Q05：运行时接线基线——扫描全部真实消费者的 env 读取形态，登记 resolver 接入点；
// 行为测试先红：残留的「secret 级直接 env 读取」（绕过 resolver）必须被发现（Q06–Q11 逐个接线后转绿）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const { auditRuntimeWiring, SECRET_ENV_KEYS } = require('../lib/q-wiring-registry');

test('Q05 (a) 接线登记表：每个 secret 级消费者键有 consumer 文件与 resolver 入口声明', () => {
  const reg = auditRuntimeWiring();
  assert.ok(reg.entries.length >= 28, '登记条目 ≥ secret/env 契约键面: ' + reg.entries.length);
  for (const e of reg.entries) {
    if (e.storage !== 'vault') continue;
    assert.ok(e.file && e.line >= 1, e.key + ' 有消费文件与行号');
    assert.ok(['resolver', 'direct-env', 'server-only-lazy'].includes(e.mode), e.key + ' 模式合法');
  }
});

test('Q05 (b) 行为基线（先红→Q06-Q11 后绿）：vault 键不得残留 direct-env 读取', () => {
  const reg = auditRuntimeWiring();
  // 卫生守卫豁免：mock-guard 检查 env 值是否不安全（防御性检查，非密钥消费者）
  const direct = reg.entries.filter((e) => e.storage === 'vault' && e.mode === 'direct-env' && !(e.file === 'lib/mock-guard.js' && e.key === 'MX_PSP_SECRET'));
  assert.deepStrictEqual(direct.map((d) => d.key + '@' + d.file), [], 'vault 键残留 direct-env 读取（须走 resolver）');
});

test('Q05 (c) routing/URL/flag 键（部署控制面）允许直接 env——白名单豁免如实登记', () => {
  const reg = auditRuntimeWiring();
  const exempt = reg.entries.filter((e) => e.mode === 'direct-env' && e.storage === 'env');
  assert.ok(exempt.length >= 1, '部署控制键直接读取如实登记（DLOCAL_MOCK/TPL_MODE 等 routing 面）');
  // 白名单外的 direct-env 一律不允许
  const ALLOWED_DIRECT = new Set(['DLOCAL_MOCK', 'DLOCAL_SANDBOX', 'SMS_PROVIDER', 'PAYOUT_MODE', 'PAYOUT_PROVIDER', 'TPL_MODE', 'TPL_CARRIER',
    'SKYDROPX_URL', 'ESTAFETA_URL', 'GENERIC_PSP_LABEL', 'VAPID_SUBJECT', 'TRACK_MOCK', 'PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE',
    'PUBLIC_BASE_URL', 'CORS_ORIGIN', 'CALLBACK_ALLOWED_IPS', 'BACKUP_PATH', 'BACKUP_INTERVAL', 'BACKUP_RETENTION', 'BACKUP_ENABLED', 'GEOIP_CIDR_FILE',
    'SHIP_FROM_NAME', 'SHIP_FROM_PHONE', 'SHIP_FROM_STREET', 'SHIP_FROM_CITY', 'SHIP_FROM_STATE', 'SHIP_FROM_ZIP',
    'JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH', 'DB_PATH', 'NODE_ENV', 'PORT', 'HOST', 'UPLOAD_DIR', 'KYC_PRIVATE_DIR', 'DEPLOY_PRIVATE_DIR', 'MATERIAL_PRIVATE_DIR',
    // 测试/运维钩子与守卫豁免（非业务消费者；Q38 独立审查复核）
    'N49_ADMIN_LOCK_NOW', 'MX_KYC_THRESHOLD_MX', 'WELFARE_SETTLEMENT_POLICY', 'V6_DB_PATH_SOFT_FAIL', 'V6_LEGACY_GAMEPLAY',
    'ALLOW_MOCK_IN_PROD', 'I_KNOW_THIS_IS_DEV_DB', 'R15_RUN_ID', 'R15_DB_PATH', 'SELF_EXCLUSION_NOW',
    'TEST_API_URL', 'RUN_ID', 'V6_PROFILE', 'FIXTURE_PROBE_SECRET', 'TEST_API_PID',
    'FIXTURE_PORT', 'FIXTURE_TIMEOUT_MS', 'TEST_API_PID', 'V6_ISOLATED_TEST', 'SHUTDOWN_TIMEOUT_MS',
    'MX_ROAS_HEARTBEAT', 'MX_FLASH_NOTIFY', 'MX_COMMISSION_UNLOCK', 'MX_RECALL', 'MX_CHANNEL_GUARD',
    'MX_FX_SYNC', 'MX_USDT_RATE', 'MX_PROVIDER']);
  for (const e of reg.entries) {
    if (e.mode === 'direct-env') {
      if (e.file === 'lib/mock-guard.js' && e.key === 'MX_PSP_SECRET') continue; // 卫生守卫（非消费者）
      assert.ok(ALLOWED_DIRECT.has(e.key) || e.storage === 'server-only', 'direct-env 白名单外: ' + e.key + '@' + e.file);
    }
  }
});

test('Q05 (d) SECRET_ENV_KEYS 与契约 vault 面一致', () => {
  const contract = require('../lib/q-contract').Q_CONFIG_CONTRACT;
  const contractVault = new Set(contract.filter((c) => c.storage === 'vault').map((c) => c.key));
  assert.deepStrictEqual(new Set([...SECRET_ENV_KEYS].sort()), new Set([...contractVault].sort()), 'secret 键面与契约一致');
});
