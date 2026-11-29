/**
 * LOOP-P P05：secret vault——AES-256-GCM（AEAD）加密保险库。
 *
 * 安全纪律（README / EXECUTION-LOOP-P 安全边界）：
 *   - master key 只来自 CONFIG_ENCRYPTION_KEY（服务器环境或 KMS）。没有 master key 时
 *     assertMasterKey() 抛错——vault 不能启动，绝不使用固定默认值。
 *   - 每条 secret：独立随机 12 字节 nonce + GCM auth tag；库内保存密文、nonce、tag、
 *     SHA-256（完整性核对用，非可逆）——任何字段不含明文。
 *   - 错误 master key：GCM tag 校验失败 → ERR_VAULT_DECRYPT（显式错误，绝不返回错值）。
 *   - 轮换（set 已存在键）产生新版本，旧版本完整保留在 config_vault_versions；rollback 到
 *     指定版本产生新版本（版本链单调，历史不可覆盖）。
 *   - revoke 后读取拒绝（ERR_VAULT_REVOKED）；重新写入解除撤销。
 *   - 明文只在内存出现（get 的返回值），接口层永不回显（P03/P09 的响应形状纪律）。
 */
'use strict';
const crypto = require('crypto');

const WEAK_KEYS = ['changeme', 'change-this', 'your-vault-key-here', 'default', 'secret'];

/** master key 校验与解析：64 hex 或 32 字节（base64 / utf8 随机串）。失败一律 throw。 */
function assertMasterKey(env) {
  const e = env || process.env;
  const raw = e.CONFIG_ENCRYPTION_KEY;
  if (!raw || typeof raw !== 'string' || raw.trim() === '') {
    throw new Error('ERR_VAULT_NO_MASTER_KEY: CONFIG_ENCRYPTION_KEY no está definida (entorno/KMS); el vault no arranca sin master key');
  }
  const v = raw.trim();
  if (WEAK_KEYS.includes(v.toLowerCase())) {
    throw new Error('ERR_VAULT_WEAK_MASTER_KEY: CONFIG_ENCRYPTION_KEY sigue siendo un marcador de plantilla');
  }
  if (/^[0-9a-f]{64}$/i.test(v)) return Buffer.from(v, 'hex');
  const b64 = Buffer.from(v, 'base64');
  if (b64.length === 32 && b64.toString('base64').replace(/=+$/, '') === v.replace(/=+$/, '')) return b64;
  if (Buffer.byteLength(v, 'utf8') >= 32) return Buffer.from(v, 'utf8');
  throw new Error('ERR_VAULT_WEAK_MASTER_KEY: CONFIG_ENCRYPTION_KEY debe ser 64 hex o 32 bytes (recibidos ' + Buffer.byteLength(v, 'utf8') + ')');
}

/** AES-256-GCM 加密：{ ciphertext, nonce, tag } */
function encrypt(masterKey, plaintext) {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, nonce);
  const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return { ciphertext: ct, nonce, tag: cipher.getAuthTag() };
}

/** AES-256-GCM 解密：tag 校验失败 throw ERR_VAULT_DECRYPT */
function decrypt(masterKey, ciphertext, nonce, tag) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, nonce);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    const e = new Error('ERR_VAULT_DECRYPT: la clave maestra no corresponde o los datos están corruptos');
    e.code = 'ERR_VAULT_DECRYPT';
    throw e;
  }
}

function sha256Hex(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

/** 掩码：固定前缀 + 末 4 位（值不足 8 位时全掩码）——写入时算好存 hint_last4 */
function maskOf(plaintext) {
  const s = String(plaintext);
  return s.length >= 8 ? '••••••••' + s.slice(-4) : '••••••••';
}

/**
 * 创建绑定到指定 db 连接源的 vault 句柄（withDb({ getDB })）。
 * 明文只在内存；所有 SQL 只见密文/nonce/tag/hash。
 */
function withDb(dbSource) {
  const get = (key) => {
    const masterKey = assertMasterKey();
    const db = dbSource.getDB();
    const row = db.prepare('SELECT * FROM config_vault WHERE key = ?').get(key);
    if (!row || row.revoked) {
      const e = new Error(row ? 'ERR_VAULT_REVOKED: el secreto fue revocado' : 'ERR_VAULT_MISSING: secreto no configurado');
      e.code = row ? 'ERR_VAULT_REVOKED' : 'ERR_VAULT_MISSING';
      throw e;
    }
    return decrypt(masterKey, row.ciphertext, row.nonce, row.tag);
  };

  const set = (key, plaintext, { updatedBy = null } = {}) => {
    const masterKey = assertMasterKey();
    const db = dbSource.getDB();
    const cur = db.prepare('SELECT version FROM config_vault WHERE key = ?').get(key);
    const nextVersion = (cur ? cur.version : 0) + 1;
    const { ciphertext, nonce, tag } = encrypt(masterKey, plaintext);
    const hash = sha256Hex(ciphertext);
    const hint = maskOf(plaintext); // 掩码展示位（固定前缀 + 末 4 位；不还原明文）
    const tx = db.transaction(() => {
      db.prepare(`INSERT INTO config_vault_versions (key, version, ciphertext, nonce, tag, sha256) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(key, nextVersion, ciphertext, nonce, tag, hash);
      db.prepare(`INSERT INTO config_vault (key, ciphertext, nonce, tag, sha256, hint_last4, version, revoked, updated_by, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))
                  ON CONFLICT(key) DO UPDATE SET ciphertext = excluded.ciphertext, nonce = excluded.nonce,
                    tag = excluded.tag, sha256 = excluded.sha256, hint_last4 = excluded.hint_last4,
                    version = excluded.version, revoked = 0,
                    updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(key, ciphertext, nonce, tag, hash, hint, nextVersion, updatedBy);
    });
    tx();
    return { version: nextVersion };
  };

  const revoke = (key, { updatedBy = null } = {}) => {
    const db = dbSource.getDB();
    const r = db.prepare('UPDATE config_vault SET revoked = 1, updated_by = ?, updated_at = datetime(\'now\') WHERE key = ?').run(updatedBy, key);
    if (r.changes === 0) {
      const e = new Error('ERR_VAULT_MISSING: secreto no configurado');
      e.code = 'ERR_VAULT_MISSING';
      throw e;
    }
    return true;
  };

  const rollback = (key, version, { updatedBy = null } = {}) => {
    const masterKey = assertMasterKey();
    const db = dbSource.getDB();
    const row = db.prepare('SELECT * FROM config_vault_versions WHERE key = ? AND version = ?').get(key, version);
    if (!row) {
      const e = new Error('ERR_VAULT_VERSION_MISSING: la versión no existe');
      e.code = 'ERR_VAULT_VERSION_MISSING';
      throw e;
    }
    // 验证历史版本可解（tag 校验）后再落新版本
    decrypt(masterKey, row.ciphertext, row.nonce, row.tag);
    return set(key, decrypt(masterKey, row.ciphertext, row.nonce, row.tag), { updatedBy });
  };

  return {
    get,
    set,
    revoke,
    rollback,
    /** 状态（无明文）：configured/masked/version/revoked/updated_at——masked 读 hint_last4，不触发解密 */
    status(db, key) {
      const row = db.prepare('SELECT version, revoked, hint_last4, updated_at FROM config_vault WHERE key = ?').get(key);
      if (!row) return { configured: false, masked: null, version: 0, revoked: false, updated_at: null };
      return {
        configured: !row.revoked,
        masked: row.revoked ? null : row.hint_last4,
        version: row.version,
        revoked: !!row.revoked,
        updated_at: row.updated_at,
      };
    },
  };
}

module.exports = { assertMasterKey, encrypt, decrypt, maskOf, withDb };
