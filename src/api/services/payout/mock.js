// mock payout（L05 从 lib/cashout.js 原样迁入；E14 按国 Provider 标识；spei_ref 字段名保留兼容）
// 生产环境由 services/payout/index.js 的 mock-guard 拦截（逃生门仅预发）
function payout(db, cashoutRow) {
  void db;
  const suffix = Date.now().toString(36).toUpperCase() + String(cashoutRow.id % 97).padStart(2, '0');
  const byCountry = {
    MX: { prefix: 'CX', provider: 'MOCK_STP' },
    CO: { prefix: 'NEQ', provider: 'MOCK_NEQUI' },
    CL: { prefix: 'TRF', provider: 'MOCK_TRANSFERENCIA' },
    PE: { prefix: 'YAP', provider: 'MOCK_YAPE' },
  };
  const def = byCountry[String(cashoutRow.country || 'MX').toUpperCase()] || byCountry.MX;
  return { spei_ref: def.prefix + suffix, provider: def.provider, eta: '1-2h' };
}

module.exports = { name: 'mock', payout };
