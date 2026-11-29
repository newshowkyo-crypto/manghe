/**
 * LOOP-P P06：运行时 credential resolver——provider/SMS/payout/3PL/CAPI/VAPID/FX 的统一凭证读取口径。
 *
 * 优先级：vault（已配置未撤销）→ env（显式值）→ 缺失 throw ERR_CRED_MISSING（带键名）。
 * 绝不静默回退 mock：生产环境通道模式解析为 mock 走 assertNotMock 显式拒绝（G-93 的运行时兜底之一）。
 *
 * 键组（P01 盘点的 secret/sensitive 面）：resolveGroup 逐键取值，任一缺失即整体失败并列出全部
 * 缺失键——调用方（provider ready()/dry-run）拿到的要么是完整组，要么是可操作的全部缺失清单。
 *
 * describe() 是后台展示口径：只回 configured/masked/source，不含明文（P03 响应形状纪律）。
 */
'use strict';

const vaultMod = require('./config-vault');

/** 单键解析：{ value, source } | throw ERR_CRED_MISSING */
function resolve(env, db, key) {
  const e = env || process.env;
  // 1) vault（需要 db 与可用 master key——key 缺失时 vault 路径按不可用处理，不炸调用方）
  if (db) {
    try {
      const vault = vaultMod.withDb({ getDB: () => db });
      const v = vault.get(key);
      return { value: v, source: 'vault' };
    } catch (err) {
      if (err.code === 'ERR_VAULT_REVOKED' || err.code === 'ERR_VAULT_MISSING') {
        // 撤销/未配置：继续走 env（撤销不是配置态；显式 env 值仍有效）
      } else if (err.code === 'ERR_VAULT_DECRYPT') {
        throw err; // 错 master key 必须显式失败——不能静默落到 env（否则 vault 数据被无视）
      } else if (err.code === 'ERR_VAULT_NO_MASTER_KEY' || err.code === 'ERR_VAULT_WEAK_MASTER_KEY') {
        throw err; // 生产配置错误：vault 存在但 master key 缺失——显式失败优于静默
      } else {
        throw err;
      }
    }
  }
  // 2) env
  const v = e[key];
  if (v !== undefined && String(v).trim() !== '') return { value: v, source: 'env' };
  // 3) 缺失——显式错误，绝不回退 mock
  const err = new Error('ERR_CRED_MISSING: falta la credencial ' + key + ' (vault/env); no se permite fallback a mock');
  err.code = 'ERR_CRED_MISSING';
  err.key = key;
  throw err;
}

/** 键组定义（P01 盘点对齐；reload 缓存问题——键组是静态数据，直接内联） */
const GROUPS = {
  'psp.dlocal': ['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET'],
  'psp.generic': ['GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET'],
  'payout.generic': ['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET'],
  'sms.twilio': ['SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM'],
  'sms.aliyun': ['SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE'],
  '3pl.skydropx.oauth': ['SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET'],
  '3pl.skydropx.apikey': ['SKYDROPX_API_KEY'],
  '3pl.estafeta': ['ESTAFETA_KEY'],
  'push.vapid': ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'],
  'callbacks.shared': ['CALLBACK_SECRET'],
};

/** 键组解析：全部齐 → { values: {K:V}, sources: {K:src}, missing: [] }；缺任一 → throw（details.missing 列全） */
function resolveGroup(env, db, groupName) {
  const keys = GROUPS[groupName];
  if (!keys) {
    const err = new Error('ERR_CRED_GROUP_UNKNOWN: grupo desconocido ' + groupName);
    err.code = 'ERR_CRED_GROUP_UNKNOWN';
    throw err;
  }
  const values = {};
  const sources = {};
  const missing = [];
  for (const k of keys) {
    try {
      const r = resolve(env, db, k);
      values[k] = r.value;
      sources[k] = r.source;
    } catch (err) {
      if (err.code === 'ERR_CRED_MISSING') missing.push(k);
      else throw err;
    }
  }
  if (missing.length) {
    const err = new Error('ERR_CRED_MISSING: faltan credenciales del grupo ' + groupName + ' → ' + missing.join(', '));
    err.code = 'ERR_CRED_MISSING';
    err.details = { group: groupName, missing };
    throw err;
  }
  return { values, sources, missing: [] };
}

/**
 * 生产禁 mock 的显式闸（G-93 运行时兜底的统一口径）：生产环境 + 通道值解析为 mock → throw ERR_MOCK_IN_PROD。
 * 非生产放行（返回 true）。
 */
function assertNotMock(env, key, channel) {
  const e = env || process.env;
  if (String(e.NODE_ENV) !== 'production') return true;
  const v = String(e[key] || '');
  const mockKeys = {
    sms: () => v === 'mock',
    psp: () => v === 'mock' || (key === 'DLOCAL_MOCK' && v !== 'off'),
    payout: () => v === 'mock' || v === '',
    tpl: () => v === 'mock' || v === '',
  };
  const isMock = (mockKeys[channel] || (() => v === 'mock'))();
  if (isMock) {
    const err = new Error('ERR_MOCK_IN_PROD: ' + key + '=' + v + ' no está permitido en producción (canal ' + channel + ')');
    err.code = 'ERR_MOCK_IN_PROD';
    throw err;
  }
  return true;
}

/** 后台展示口径（无明文）：{ configured, masked, source } */
function describe(env, db, key) {
  try {
    const r = resolve(env, db, key);
    const s = String(r.value);
    const vault = require('./config-vault');
    return {
      configured: true,
      masked: s.length >= 8 ? '••••••••' + s.slice(-4) : '••••••••',
      source: r.source,
      // 防御：即便上面拼接出错也绝不能带全文
      _len: s.length,
      _mask_fn: vault.maskOf.name,
    };
  } catch (err) {
    if (err.code === 'ERR_CRED_MISSING' || err.code === 'ERR_VAULT_REVOKED') {
      return { configured: false, masked: null, source: err.code === 'ERR_VAULT_REVOKED' ? 'revoked' : null };
    }
    throw err;
  }
}

module.exports = { resolve, resolveGroup, assertNotMock, describe, GROUPS };
