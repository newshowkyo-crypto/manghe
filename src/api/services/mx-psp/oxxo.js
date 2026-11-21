// OXXO Pay Provider（模拟）：凭证页 + 条码 + 30 分钟过期（仅充值，单笔上限 MX$10,000）
const crypto = require('crypto');

function createDeposit(payId, amountFen) {
  return {
    channel: 'oxxo',
    oxxo: {
      voucher_url: `/static/oxxo-voucher.html?pay_id=${encodeURIComponent(payId)}`,
      barcode: Array.from({ length: 4 }, () => String(crypto.randomInt(0, 1e6)).padStart(6, '0')).join(' '),
      amount_mx: amountFen,
      expires_at: Date.now() + 30 * 60 * 1000,
      note: 'Paga en cualquier OXXO. Vence en 30 minutos.',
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
