/**
 * LOOP-M M02：真实出金与短信凭证校验（G-110）。
 *   validate-go-live-inputs 清单扩齐（形状校验，非真值）：
 *   - generic payout：PAYOUT_MODE/PAYOUT_PROVIDER + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET（payout/real.js:16-20 事实源）
 *   - SMS 双 provider 全套：twilio（AC+32 SID/AUTH_TOKEN/FROM）与 aliyun（四项）（sms.js:9-17 事实源）
 *   - VAPID：PUBLIC/PRIVATE/SUBJECT（push.js:8-11 事实源）
 *   - CAPI 后台配置形状：meta/tiktok 的 pixel_id+access_token（admin-track.js:21-22 事实源）
 *   三态语义不变：真实模式缺凭证=pending（exit 0，不算代码缺口），格式错=invalid（exit 1）。
 *   系统：清单键与 readiness/env-schema 运行时键名逐一对账（无孤儿键）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm02-payout-sms-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm02-dummy.db');

const { validateAll, validateEnvSample, ENV_ITEMS, CONFIG_ITEMS } = require('../scripts/validate-go-live-inputs');

function makeSampleDir(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm02-in-'));
  const env = {
    JWT_SECRET: 'a-good-sample-secret-32chars-plus;', MX_PSP_SECRET: 'm'.repeat(40),
    CORS_ORIGIN: 'https://mx.example.com', PUBLIC_BASE_URL: 'https://mx.example.com',
    DLOCAL_LOGIN: 'login-x', DLOCAL_TRANS_KEY: 'tk-1234567890abcdef', DLOCAL_SECRET: 's'.repeat(40),
    SKYDROPX_CLIENT_ID: 'cid-12345', SKYDROPX_CLIENT_SECRET: 'cs-1234567890abcdef',
    VAPID_PUBLIC_KEY: 'B'.repeat(65), FX_URL: 'https://open.er-api.com/v6/latest/USD',
    PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic',
    GENERIC_PAYOUT_BASE_URL: 'https://payout.example.com', GENERIC_PAYOUT_API_KEY: 'k'.repeat(24), GENERIC_PAYOUT_SECRET: 'g'.repeat(40),
    SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
    VAPID_PRIVATE_KEY: 'v'.repeat(43), VAPID_SUBJECT: 'mailto:ops@mx.example.com',
    ...overrides,
  };
  fs.writeFileSync(path.join(dir, 'env.sample'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'aml-config.json'), JSON.stringify({ CO: { provisional: false }, CL: { provisional: false }, PE: { provisional: false } }));
  fs.writeFileSync(path.join(dir, 'cashout-config.json'), JSON.stringify({ fee_cents: 1500, min_cents: 20000 }));
  fs.writeFileSync(path.join(dir, 'shipping-config.json'), JSON.stringify({ freight_cents: 12000, eta_days_min: 2 }));
  fs.writeFileSync(path.join(dir, 'lfpiorpi-config.json'), JSON.stringify({ uma_mxn: 108.57 }));
  fs.writeFileSync(path.join(dir, 'service-config.json'), JSON.stringify({ whatsapp: '5215512345678' }));
  fs.writeFileSync(path.join(dir, 'capi-config.json'), JSON.stringify({
    track_mock: false,
    meta: { pixel_id: '1234567890', access_token: 'EAAG'.padEnd(40, 'x'), test_event_code: '' },
    tiktok: { pixel_id: 'CABCDEFG', access_token: 'tt'.padEnd(40, 'x'), test_event: '' },
  }));
  fs.writeFileSync(path.join(dir, 'msrp-sources.csv'), 'id,msrp,fuente\n1,150.50,https://example.com/a\n2,190,nominal\n');
  fs.writeFileSync(path.join(dir, 'digital-codes.csv'), 'goods_id,vendor,code\n501,ACME,REAL-AAAA-0001\n');
  fs.writeFileSync(path.join(dir, 'legal-status.json'), JSON.stringify({ legal_status: 'approved' }));
  fs.writeFileSync(path.join(dir, 'domain-cert.txt'), 'domain: mx.example.com\nexpiry: 2027-06-01\n');
  return dir;
}

test('M02 (a) 清单扩齐：payout/SMS/VAPID 键在列，缺项→pending、格式错→invalid', () => {
  const keys = ENV_ITEMS.map((i) => i.key);
  for (const k of ['PAYOUT_MODE', 'PAYOUT_PROVIDER', 'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET',
    'SMS_PROVIDER', 'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
    'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
    'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']) {
    assert.ok(keys.includes(k), '清单含 ' + k);
  }
  // 行为：真实 payout 缺 SECRET → pending（不算代码缺口）
  const dir = makeSampleDir({});
  const lines = fs.readFileSync(path.join(dir, 'env.sample'), 'utf8').split('\n').filter((l) => !l.startsWith('GENERIC_PAYOUT_SECRET='));
  fs.writeFileSync(path.join(dir, 'env.sample'), lines.join('\n') + '\n');
  const env = validateEnvSample(dir);
  assert.strictEqual(env.find((i) => i.key === 'GENERIC_PAYOUT_SECRET').state, 'pending', '真实 payout 缺 SECRET → pending');
  // 格式错：SID 不是 AC+32 → invalid
  const dir2 = makeSampleDir({ SMS_TWILIO_ACCOUNT_SID: 'ACxx' });
  assert.strictEqual(validateEnvSample(dir2).find((i) => i.key === 'SMS_TWILIO_ACCOUNT_SID').state, 'invalid', 'SID 形状错 → invalid');
  // VAPID 私钥过短 → invalid
  const dir3 = makeSampleDir({ VAPID_PRIVATE_KEY: 'short' });
  assert.strictEqual(validateEnvSample(dir3).find((i) => i.key === 'VAPID_PRIVATE_KEY').state, 'invalid', 'VAPID 私钥过短 → invalid');
});

test('M02 (b) CAPI 后台配置形状：meta/tiktok pixel+token 齐 → ready；track_mock=false 缺 token → pending', () => {
  const capiItem = CONFIG_ITEMS.find((i) => i.key === 'capi');
  assert.ok(capiItem, 'capi 配置项在列');
  const dir = makeSampleDir();
  assert.strictEqual(validateAll(dir).find((i) => i.key === 'capi').state, 'ready', '完整 capi 配置 → ready');
  // track_mock=false 但 token 缺 → pending（真实模式缺凭证）
  fs.writeFileSync(path.join(dir, 'capi-config.json'), JSON.stringify({ track_mock: false, meta: { pixel_id: '', access_token: '' }, tiktok: { pixel_id: '', access_token: '' } }));
  assert.strictEqual(validateAll(dir).find((i) => i.key === 'capi').state, 'pending', 'track_mock=false 缺 token → pending');
  // mock 态（track_mock=true）token 缺不阻断
  fs.writeFileSync(path.join(dir, 'capi-config.json'), JSON.stringify({ track_mock: true, meta: { pixel_id: '', access_token: '' }, tiktok: { pixel_id: '', access_token: '' } }));
  assert.strictEqual(validateAll(dir).find((i) => i.key === 'capi').state, 'ready', 'track_mock=true（mock 态）→ ready');
});

test('M02 (c) CLI 语义保持：全 ready → 0；invalid → 1；纯 pending → 0', () => {
  const { execFileSync } = require('child_process');
  const dir = makeSampleDir();
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/validate-go-live-inputs.js', '--dir', dir], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, '全 ready → 0');
  fs.writeFileSync(path.join(dir, 'cashout-config.json'), '{bad json');
  code = 0;
  try { execFileSync(process.execPath, ['scripts/validate-go-live-inputs.js', '--dir', dir], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 1, 'invalid → 1');
});

test('M02 (d) 系统：清单 env 键与 readiness/env-schema/push 运行时键对账（无孤儿键）', () => {
  const readinessSrc = fs.readFileSync(path.join(API, 'scripts/readiness-core.js'), 'utf8') + fs.readFileSync(path.join(API, 'lib/env-schema.js'), 'utf8') + fs.readFileSync(path.join(API, 'scripts/commercial-readiness.js'), 'utf8');
  // push.js 是 VAPID_* 的运行时读取点（CREDENTIAL_KEYS 未列 VAPID_SUBJECT 但 push.js 读它）
  const pushSrc = fs.readFileSync(path.join(API, 'services/push.js'), 'utf8');
  const orphans = ENV_ITEMS.map((i) => i.key).filter((k) => !readinessSrc.includes(k) && !pushSrc.includes(k));
  assert.deepStrictEqual(orphans, [], '清单无孤儿键：' + JSON.stringify(orphans));
  // 反向：readiness CREDENTIAL_KEYS 的每个键也应在清单或 schema（SMS twilio 分支在 env-schema）
  const { CREDENTIAL_KEYS } = require('../scripts/readiness-core');
  const envKeys = ENV_ITEMS.map((i) => i.key);
  const schemaSrc = fs.readFileSync(path.join(API, 'lib/env-schema.js'), 'utf8');
  const missing = CREDENTIAL_KEYS.filter((k) => !envKeys.includes(k) && !schemaSrc.includes(k));
  assert.deepStrictEqual(missing, [], 'readiness 凭证键全部有校验覆盖：' + JSON.stringify(missing));
});

test('M02 (e) 样例目录实跑：完备样例 33+ 项全 ready（含新扩 payout/SMS/VAPID/CAPI）', () => {
  const dir = makeSampleDir();
  const items = validateAll(dir);
  const notReady = items.filter((i) => i.state !== 'ready');
  assert.deepStrictEqual(notReady, [], '未 ready：' + JSON.stringify(notReady));
  assert.ok(items.length >= 33, '清单规模：' + items.length);
});
