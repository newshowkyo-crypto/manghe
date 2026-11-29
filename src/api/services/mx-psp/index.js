// MX-PSP 聚合模拟服务（任务卡 J12 / M1）
// 四通道 Provider 统一接口：createDeposit({payId, amountFen, channel}) → voucher
// 红线：无真实供应商确认绝不伪造 paid（pay.js R22 教训）——回调必须走验签（J14 入账）
const crypto = require('crypto');
const spei = require('./spei');
const oxxo = require('./oxxo');
const card = require('./card');
const usdt = require('./usdt');

const CHANNELS = {
  spei: { max: 800000, min: 1000 },     // MXN 分：单笔上限 MX$8,000
  oxxo: { max: 1000000, min: 1000 },    // 单笔上限 MX$10,000，仅充值
  card: { max: null, min: 1000 },
  usdt: { max: null, min: 1000 },
};

const PROVIDERS = { spei, oxxo, card, usdt };

function checkLimit(channel, amountFen) {
  const def = CHANNELS[channel];
  if (!def) {
    const e = new Error(`ERR_BAD_CHANNEL: canal desconocido ${channel}`);
    e.code = 'ERR_BAD_CHANNEL';
    e.businessCode = 422;
    throw e;
  }
  if (amountFen < def.min) {
    const e = new Error(`ERR_AMOUNT_MIN: mínimo MX$${def.min / 100}`);
    e.code = 'ERR_AMOUNT_MIN';
    e.businessCode = 422;
    throw e;
  }
  if (def.max && amountFen > def.max) {
    const e = new Error(`ERR_AMOUNT_MAX: ${channel} límite por operación MX$${def.max / 100}`);
    e.code = 'ERR_AMOUNT_MAX';
    e.businessCode = 422;
    throw e;
  }
}

function createDeposit(payId, channel, amountFen) {
  checkLimit(channel, amountFen);
  const provider = PROVIDERS[channel];
  return provider.createDeposit(payId, amountFen);
}

function getSecret() {
  const guard = require('../../lib/mock-guard'); // L03：生产密钥强制（延迟 require 避免循环依赖；注意本文件在 services/mx-psp/ 下，须 ../../）
  // 逃生门语义与 assertRealOrNonProd 一致：ALLOW_MOCK_IN_PROD=1（预发）放行，readiness 单独亮 ✘
  if (guard.isProd() && !guard.mockAllowedInProd() && guard.pspSecretUnsafe()) {
    const e = new Error('ERR_PSP_SECRET_UNSAFE: en producción MX_PSP_SECRET no está configurada/es el valor por defecto de dev/tiene menos de 32 caracteres; la verificación de callbacks rechaza operar');
    e.code = 'ERR_PSP_SECRET_UNSAFE';
    e.businessCode = 500;
    throw e;
  }
  // Q05/Q11：vault-aware——vault 存在且已配置则优先（轮换即时生效）；否则 env；非生产兜底 dev 值（G-93 生产守卫在上）
  try {
    const resolver = require('../../lib/credential-resolver');
    const { getDB } = require('../../lib/db');
    const db = (process.env.MX_DB_PATH || process.env.DB_PATH) ? getDB() : null;
    if (db) {
      const hasVault = db.prepare("SELECT 1 AS p FROM sqlite_master WHERE type='table' AND name='config_vault'").get();
      if (hasVault) {
        const row = db.prepare('SELECT revoked FROM config_vault WHERE key = ?').get('MX_PSP_SECRET');
        if (row) {
          const v = resolver.resolveRuntime('MX_PSP_SECRET');
          if (v && v.value) return v.value;
        }
      }
    }
  } catch (err) {
    if (err.code === 'ERR_VAULT_DECRYPT' || err.code === 'ERR_VAULT_NO_MASTER_KEY' || err.code === 'ERR_VAULT_WEAK_MASTER_KEY') throw err;
    // 表/行缺失等继续走 env
  }
  return process.env.MX_PSP_SECRET || 'dev-mx-psp-secret'; // env fallback（vault 未配置时）
}

module.exports = { createDeposit, checkLimit, CHANNELS, PROVIDERS, getSecret, crypto };
