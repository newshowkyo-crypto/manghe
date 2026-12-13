// LOOP-P P10：SMS/VAPID/FX 配置中心——条件表单组（按 provider 展示所需字段）、dry-run、mock/real 状态。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p10-sms-vapid-fx-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p10-guard-' + Date.now() + '.sqlite');
const K = 'd'.repeat(64);

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p10-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p10' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P10 (a) 通道分组 schema：sms.twilio / sms.aliyun / push.vapid / fx.rate 四组注册且条件路由正确', () => {
  const { CHANNEL_GROUPS } = require('../lib/channel-groups');
  for (const g of ['sms.twilio', 'sms.aliyun', 'push.vapid', 'fx.rate']) {
    assert.ok(CHANNEL_GROUPS[g], '组存在: ' + g);
    assert.ok(CHANNEL_GROUPS[g].keys.length, g + ' 有字段');
  }
  // 条件：sms.twilio 只在 SMS_PROVIDER=twilio 时 active
  const cg = require('../lib/channel-groups');
  const s1 = cg.groupState({ SMS_PROVIDER: 'twilio' }, null, 'sms.twilio');
  assert.strictEqual(s1.active, true);
  const s2 = cg.groupState({ SMS_PROVIDER: 'aliyun' }, null, 'sms.twilio');
  assert.strictEqual(s2.active, false, 'aliyun 模式下 twilio 组 inactive');
  // SMS_PROVIDER=mock → sms 组 inactive（mock 态单独标注）
  const s3 = cg.groupState({ SMS_PROVIDER: 'mock' }, null, 'sms.twilio');
  assert.strictEqual(s3.active, false);
});

test('P10 (b) twilio/aliyun 条件字段：国际短信各三件、缺列全、vault 供凭证后 ready', () => {
  const cg = require('../lib/channel-groups');
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    const s1 = cg.groupState({ SMS_PROVIDER: 'twilio' }, db, 'sms.twilio');
    assert.ok(s1.missing.includes('SMS_TWILIO_AUTH_TOKEN') && s1.missing.includes('SMS_TWILIO_ACCOUNT_SID'));
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('SMS_TWILIO_ACCOUNT_SID', 'AC' + 'a'.repeat(32));
    vault.set('SMS_TWILIO_AUTH_TOKEN', 't'.repeat(32));
    vault.set('SMS_TWILIO_FROM', '+52 55 1234 5678');
    const s2 = cg.groupState({ SMS_PROVIDER: 'twilio' }, db, 'sms.twilio');
    assert.strictEqual(s2.missing.length, 0);
    // SendMessageToGlobe 使用发送方和访问密钥，不使用中国内地模板。
    const s3 = cg.groupState({ SMS_PROVIDER: 'aliyun' }, db, 'sms.aliyun');
    assert.deepStrictEqual(s3.missing, ['SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME']);
  } finally { cleanup(); }
});

test('P10 (c) VAPID：公私钥两件；FX：URL 单键 url 格式', () => {
  const cg = require('../lib/channel-groups');
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    const s1 = cg.groupState({}, db, 'push.vapid');
    assert.strictEqual(s1.active, true, 'VAPID 组恒 active（推送能力独立于路由开关）');
    assert.strictEqual(s1.missing.length, 2);
    vault.set('VAPID_PUBLIC_KEY', 'B'.repeat(88));
    vault.set('VAPID_PRIVATE_KEY', 'v'.repeat(43));
    const s2 = cg.groupState({}, db, 'push.vapid');
    assert.strictEqual(s2.missing.length, 0);
    // FX_URL 坏格式 → bad_format
    const out = cg.dryRunChannel({ FX_URL: 'notaurl' }, db, 'fx.rate');
    assert.strictEqual(out.ok, false);
    assert.ok(out.groups['fx.rate'].bad_format.includes('FX_URL'), '坏 URL 进 bad_format');
    const out2 = cg.dryRunChannel({ FX_URL: 'https://open.er-api.com/v6/latest/USD' }, db, 'fx.rate');
    assert.strictEqual(out2.ok, true);
  } finally { cleanup(); }
});

test('P10 (d) mock/real 状态：SMS_PROVIDER=mock 时 sms 组 mode=mock；真实凭证齐 + provider 真名 → mode=real', () => {
  const cg = require('../lib/channel-groups');
  const { db, cleanup } = makeDb();
  try {
    process.env.CONFIG_ENCRYPTION_KEY = K;
    const s1 = cg.channelStatus({ SMS_PROVIDER: 'mock', NODE_ENV: 'development' }, db, 'sms');
    assert.strictEqual(s1.mode, 'mock');
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('SMS_TWILIO_ACCOUNT_SID', 'AC' + 'a'.repeat(32));
    vault.set('SMS_TWILIO_AUTH_TOKEN', 't'.repeat(32));
    vault.set('SMS_TWILIO_FROM', '+52 55 1234 5678');
    const s2 = cg.channelStatus({ SMS_PROVIDER: 'twilio' }, db, 'sms');
    assert.strictEqual(s2.mode, 'real', '凭证齐 + twilio → real');
    const s3 = cg.channelStatus({ SMS_PROVIDER: 'twilio' }, db, 'sms');
    assert.strictEqual(s3.missing.length, 0);
  } finally { cleanup(); }
});

test('P10 (e) 生产禁 mock 闸：production + SMS_PROVIDER=mock → dryRun 报 ERR_MOCK_IN_PROD', () => {
  const cg = require('../lib/channel-groups');
  const out = cg.dryRunChannel({ SMS_PROVIDER: 'mock', NODE_ENV: 'production' }, null, 'sms');
  assert.strictEqual(out.ok, false);
  assert.ok(out.errors.some((e) => e.code === 'ERR_MOCK_IN_PROD'), '生产 mock 显式报错');
});
