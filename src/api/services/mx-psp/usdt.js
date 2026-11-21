// USDT TRC20 Provider（模拟）：假地址 + 汇率换算（汇率可配，不硬编码）
const crypto = require('crypto');

const DEFAULT_RATE = 18.5; // MXN per USDT（联调期以 .env / config 覆盖）

function createDeposit(payId, amountFen) {
  const rate = Number(process.env.MX_USDT_RATE) || DEFAULT_RATE;
  const usdtAmount = Math.round((amountFen / 100 / rate) * 100) / 100;
  // T 开头 34 位 TRC20 形态假地址（仅模拟）
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789abcdefghijkmnopqrstuvwxyz';
  const address = 'T' + Array.from({ length: 33 }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join('');
  return {
    channel: 'usdt',
    usdt: {
      address,
      network: 'TRC20',
      amount_usdt: usdtAmount,
      rate_mxn_per_usdt: rate,
      amount_mx: amountFen,
      expires_at: Date.now() + 60 * 60 * 1000,
    },
  };
}

function parseCallback(rawBody) {
  const body = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
  return {
    provider_txn_id: body.provider_txn_id,
    pay_id: body.pay_id,
    status: body.status,
    amount: body.amount,
    simulated: body.simulated === 1,
  };
}

module.exports = { createDeposit, parseCallback };
