// 卡支付 Provider（模拟）：mock charge → 待回调态（风控延迟由模拟器控制）
function createDeposit(payId, amountFen) {
  return {
    channel: 'card',
    card: {
      auth_url: `/static/card-3ds-mock.html?pay_id=${encodeURIComponent(payId)}`,
      amount_mx: amountFen,
      state: 'awaiting_3ds', // 模拟 3DS 验证中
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
