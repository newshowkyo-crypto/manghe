// LOOP-Q Q12: business consumers must observe vault values immediately.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (!process.env.MX_DB_PATH) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'q-runtime-vault-'));
  process.env.MX_DB_PATH = path.join(dir, 'runtime.db');
}
process.env.CONFIG_ENCRYPTION_KEY = 'e'.repeat(64);

const dbmod = require('../lib/db');
const db = dbmod.init();
require('../lib/migrate').runAllMigrations(db, { appliedBy: 'q-runtime-vault' });
const vault = require('../lib/config-vault').withDb({ getDB: () => db });
const sms = require('../services/sms');
const genericPsp = require('../services/psp-gateway/generic');

test('Q12 business consumers read the current vault version after rotation', () => {
  const old = {
    SMS_PROVIDER: process.env.SMS_PROVIDER,
    SMS_TWILIO_ACCOUNT_SID: process.env.SMS_TWILIO_ACCOUNT_SID,
    SMS_TWILIO_AUTH_TOKEN: process.env.SMS_TWILIO_AUTH_TOKEN,
    SMS_TWILIO_FROM: process.env.SMS_TWILIO_FROM,
    GENERIC_PSP_BASE_URL: process.env.GENERIC_PSP_BASE_URL,
    GENERIC_PSP_API_KEY: process.env.GENERIC_PSP_API_KEY,
    GENERIC_PSP_SECRET: process.env.GENERIC_PSP_SECRET,
  };
  try {
    process.env.SMS_PROVIDER = 'twilio';
    process.env.SMS_TWILIO_ACCOUNT_SID = 'env-account';
    process.env.SMS_TWILIO_AUTH_TOKEN = 'env-token';
    process.env.SMS_TWILIO_FROM = 'env-from';
    process.env.GENERIC_PSP_BASE_URL = 'https://env.example';
    process.env.GENERIC_PSP_API_KEY = 'env-api';
    process.env.GENERIC_PSP_SECRET = 'env-secret';

    vault.set('SMS_TWILIO_ACCOUNT_SID', 'vault-account');
    vault.set('SMS_TWILIO_AUTH_TOKEN', 'vault-token-v1');
    vault.set('SMS_TWILIO_FROM', 'vault-from');
    vault.set('GENERIC_PSP_BASE_URL', 'https://vault.example');
    vault.set('GENERIC_PSP_API_KEY', 'vault-api');
    vault.set('GENERIC_PSP_SECRET', 'vault-secret-v1');
    assert.strictEqual(sms.config().twilio.authToken, 'vault-token-v1');
    assert.strictEqual(genericPsp.config().secret, 'vault-secret-v1');

    vault.set('SMS_TWILIO_AUTH_TOKEN', 'vault-token-v2');
    vault.set('GENERIC_PSP_SECRET', 'vault-secret-v2');
    assert.strictEqual(sms.config().twilio.authToken, 'vault-token-v2');
    assert.strictEqual(genericPsp.config().secret, 'vault-secret-v2');

    vault.revoke('SMS_TWILIO_AUTH_TOKEN');
    assert.strictEqual(sms.config().twilio.authToken, '');
    assert.strictEqual(sms.config().realReady, false);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    for (const key of ['SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM', 'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET']) {
      db.prepare('DELETE FROM config_vault WHERE key=?').run(key);
      db.prepare('DELETE FROM config_vault_versions WHERE key=?').run(key);
    }
  }
});
