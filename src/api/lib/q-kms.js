/**
 * LOOP-Q Q15：KMS/mensaje——key mensaje、key_id mensaje（mensaje）、mensaje、vault mensaje。
 * master key mensaje（Q01 mensaje）；mensaje。
 */
'use strict';
const crypto = require('crypto');

function kmsHealth(env, { db, rotation_days, deployed_at } = {}) {
  const e = env || process.env;
  const key = e.CONFIG_ENCRYPTION_KEY;
  if (!key || typeof key !== 'string' || key.trim() === '') {
    return { healthy: false, code: 'ERR_KMS_NO_KEY', key_id: null, rotation_due: null, vault_probe: null, note: 'CONFIG_ENCRYPTION_KEY no está en entorno/KMS — el vault no arranca' };
  }
  const weak = ['changeme', 'change-this', 'your-vault-key-here', 'default', 'secret'];
  if (weak.includes(key.trim().toLowerCase())) {
    return { healthy: false, code: 'ERR_KMS_WEAK_KEY', key_id: null, rotation_due: null, vault_probe: null, note: 'master key mensaje' };
  }
  const key_id = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
  let rotation_due = null;
  if (rotation_days && deployed_at) {
    const ageDays = (Date.now() - Date.parse(deployed_at)) / 86400000;
    rotation_due = ageDays >= rotation_days;
  }
  // vault mensaje：mensaje vault mensaje key mensaje（mensaje key → unhealthy + ERR_VAULT_DECRYPT mensaje）
  let vault_probe = null;
  if (db) {
    try {
      const hasTable = db.prepare("SELECT 1 AS p FROM sqlite_master WHERE type='table' AND name='config_vault'").get();
      if (hasTable) {
        const row = db.prepare('SELECT * FROM config_vault WHERE revoked = 0 LIMIT 1').get();
        if (row) {
          const vault = require('./config-vault');
          const masterKey = vault.assertMasterKey(e);
          vault.decrypt(masterKey, row.ciphertext, row.nonce, row.tag);
          vault_probe = 'ok';
        } else {
          vault_probe = 'empty'; // mensaje——mensaje（mensaje key）
        }
      } else {
        vault_probe = 'no_table';
      }
    } catch (err) {
      return { healthy: false, code: err.code || 'ERR_KMS_PROBE', key_id, rotation_due, vault_probe: 'failed', note: 'vault probe failed: current master key cannot decrypt inventory row' };
    }
  }
  return { healthy: true, code: null, key_id, rotation_due, vault_probe, note: null };
}

module.exports = { kmsHealth };
