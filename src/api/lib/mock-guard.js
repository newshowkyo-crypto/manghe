// L03：生产禁 mock 守卫——NODE_ENV=production 下模拟通道一律拒绝（逃生门 ALLOW_MOCK_IN_PROD=1 仅供预发联调）
// 铁律：不得静默造假流水。非生产零影响。
function isProd() {
  return process.env.NODE_ENV === 'production';
}

/** 生产逃生门（预发联调用）：显式 ALLOW_MOCK_IN_PROD=1 才放行 */
function mockAllowedInProd() {
  return process.env.ALLOW_MOCK_IN_PROD === '1';
}

/** 生产环境调用模拟实现 → 抛 ERR_MOCK_IN_PROD（503）；非生产静默放行 */
function assertRealOrNonProd(name) {
  if (isProd() && !mockAllowedInProd()) {
    const e = new Error(`ERR_MOCK_IN_PROD: ${name} no está disponible en producción (canal simulado); configura un Provider real o ALLOW_MOCK_IN_PROD=1 (solo preproducción)`);
    e.code = 'ERR_MOCK_IN_PROD';
    e.businessCode = 503;
    throw e;
  }
}

/** MX 回调验签密钥是否不安全（缺失 / dev 默认值 / <32 位）——生产必须拒绝 */
function pspSecretUnsafe() {
  const s = process.env.MX_PSP_SECRET || '';
  return !s || s === 'dev-mx-psp-secret' || s.length < 32;
}

module.exports = { isProd, mockAllowedInProd, assertRealOrNonProd, pspSecretUnsafe };
