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
    const e = new Error(`ERR_BAD_CHANNEL: 未知通道 ${channel}`);
    e.code = 'ERR_BAD_CHANNEL';
    e.businessCode = 422;
    throw e;
  }
  if (amountFen < def.min) {
    const e = new Error(`ERR_AMOUNT_MIN: 最低 MX$${def.min / 100}`);
    e.code = 'ERR_AMOUNT_MIN';
    e.businessCode = 422;
    throw e;
  }
  if (def.max && amountFen > def.max) {
    const e = new Error(`ERR_AMOUNT_MAX: ${channel} 单笔上限 MX$${def.max / 100}`);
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
    const e = new Error('ERR_PSP_SECRET_UNSAFE: 生产环境 MX_PSP_SECRET 未配置/为 dev 默认值/不足 32 位，回调验签拒绝工作');
    e.code = 'ERR_PSP_SECRET_UNSAFE';
    e.businessCode = 500;
    throw e;
  }
  return process.env.MX_PSP_SECRET || 'dev-mx-psp-secret'; // 联调期换真实密钥（.env 配置）
}

module.exports = { createDeposit, checkLimit, CHANNELS, PROVIDERS, getSecret, crypto };
