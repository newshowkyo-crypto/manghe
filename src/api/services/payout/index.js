// 出金 Provider 抽象（L05；D-J1 生产禁 mock / D-J2 异步回执冻结决策；编排版 real=generic 代付插槽）
// PAYOUT_MODE=mock（缺省）| real；mock 态生产拒绝（逃生门仅预发）
// real 态=generic 代付（PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET，D0 通道带代付即填即用）
const mock = require('./mock');
const real = require('./real');
const { isProd, mockAllowedInProd } = require('../../lib/mock-guard');

function mode() {
  return require('../../lib/credential-resolver').readRuntime('PAYOUT_MODE') === 'real' ? 'real' : 'mock';
}

function payout(db, cashoutRow) {
  if (mode() === 'real') return real.payout(db, cashoutRow);
  if (isProd() && !mockAllowedInProd()) {
    const e = new Error('ERR_MOCK_IN_PROD: payout no está disponible en producción (pagos simulados); configura un Provider real con PAYOUT_MODE=real o ALLOW_MOCK_IN_PROD=1 (solo preproducción)');
    e.code = 'ERR_MOCK_IN_PROD';
    e.businessCode = 503;
    throw e;
  }
  return mock.payout(db, cashoutRow);
}

module.exports = { mode, payout, mock, real };
