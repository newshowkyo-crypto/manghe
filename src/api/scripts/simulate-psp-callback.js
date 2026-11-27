// PSP 回调模拟器（任务卡 J12）：所有联调/E2E 的入账工具
// 用法：node scripts/simulate-psp-callback.js <pay_id> [paid|failed]
// 行为：读 mxpay_order 取应收金额 → 构造签名回调（X-Simulated:1）→ POST /api/callback/mxpsp
// 注意：带 simulated:1 头 + HMAC 验签；J14 端点验签失败 401，仅测试环境使用
require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { signPayload } = require('../services/mx-psp/sign');
const { getSecret } = require('../services/mx-psp');

async function main() {
  const [payId, result = 'paid'] = process.argv.slice(2);
  if (!payId) {
    console.error('用法: node scripts/simulate-psp-callback.js <pay_id> [paid|failed]（前导 MX_DB_PATH）');
    process.exit(1);
  }
  const db = getDB();
  const order = db.prepare('SELECT * FROM mxpay_order WHERE pay_id = ?').get(payId);
  if (!order) {
    console.error(`mxpay_order 不存在: ${payId}`);
    process.exit(1);
  }
  const payload = JSON.stringify({
    pay_id: payId,
    provider_txn_id: `SIM-${payId}-${crypto.randomBytes(4).toString('hex')}`,
    status: result === 'failed' ? 'failed' : 'paid',
    amount: order.amount,
    simulated: 1,
  });
  const sig = signPayload(getSecret(), payload);
  const resp = await fetch('http://localhost:3000/api/callback/mxpsp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Signature': sig, 'X-Simulated': '1' },
    body: payload,
  });
  console.log(`[simulate] pay_id=${payId} status=${result} → HTTP ${resp.status}`);
  console.log(await resp.text());
}

main().catch((e) => { console.error(e.message); process.exit(1); });
