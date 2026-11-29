/**
 * LOOP-Q Q15：KMS/主密钥健康——key 存在性、key_id 指纹（非原文）、轮换窗口、vault 解密探针。
 * master key 永不进入普通后台表单（Q01 契约）；健康面只回状态与指纹。
 */
'use strict';
const crypto = require('crypto');

function kmsHealth(env, { db, rotation_days, deployed_at } = {}) {
  const e = env || process.env;
  const key = e.CONFIG_ENCRYPTION_KEY;
  if (!key || typeof key !== 'string' || key.trim() === '') {
    return { healthy: false, code: 'ERR_KMS_NO_KEY', key_id: null, rotation_due: null, vault_probe: null, note: 'CONFIG_ENCRYPTION_KEY 不在环境/KMS——vault 拒绝启动（设计语义）' };
  }
  const weak = ['changeme', 'change-this', 'your-vault-key-here', 'default', 'secret'];
  if (weak.includes(key.trim().toLowerCase())) {
    return { healthy: false, code: 'ERR_KMS_WEAK_KEY', key_id: null, rotation_due: null, vault_probe: null, note: 'master key 是占位符' };
  }
  const key_id = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
  let rotation_due = null;
  if (rotation_days && deployed_at) {
    const ageDays = (Date.now() - Date.parse(deployed_at)) / 86400000;
    rotation_due = ageDays >= rotation_days;
  }
  // vault 解密探针：取任一 vault 行验证当前 key 可解（错 key → unhealthy + ERR_VAULT_DECRYPT 诊断）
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
          vault_probe = 'empty'; // 无行可探——视为通过（写入时会用当前 key）
        }
      } else {
        vault_probe = 'no_table';
      }
    } catch (err) {
      return { healthy: false, code: err.code || 'ERR_KMS_PROBE', key_id, rotation_due, vault_probe: 'failed', note: 'vault 探针失败：当前 master key 无法解密库存行（换过 key？）' };
    }
  }
  return { healthy: true, code: null, key_id, rotation_due, vault_probe, note: null };
}

module.exports = { kmsHealth };
