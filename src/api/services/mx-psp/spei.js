// SPEI Provider（模拟）：虚拟 CLABE（002 STP 段）+ 7 位参考号 + 30 分钟有效期
const crypto = require('crypto');

function createDeposit(payId, amountFen) {
  // 002 = STP 行号段；18 位 CLABE（模拟，非真实账户）
  const clabe = '002' + String(crypto.randomInt(100, 999)) + String(crypto.randomInt(0, 1e12)).padStart(12, '0');
  return {
    channel: 'spei',
    spei: {
      clabe,
      bank_label: 'STP MEX',
      reference: String(crypto.randomInt(1000000, 9999999)),
      amount_mx: amountFen,
      expires_at: Date.now() + 30 * 60 * 1000,
      holder: 'CAJA MISTERIOSA MX SA DE CV',
    },
  };
}

function parseCallback(rawBody) {
  const body = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
  return {
    provider_txn_id: body.provider_txn_id,
    pay_id: body.pay_id,
    status: body.status,           // paid|failed
    amount: body.amount,           // MXN 分
    simulated: body.simulated === 1,
  };
}

module.exports = { createDeposit, parseCallback };
