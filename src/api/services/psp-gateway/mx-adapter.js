// mx-adapter — 既有 mx-psp 四通道包装（LOOP-E05 适配器化；L03 生产禁 mock）
// 业务语义零改动：createDeposit/parseCallback 直接转发；getSecret 保留在原模块
const mxpsp = require('../mx-psp');
const { assertRealOrNonProd } = require('../../lib/mock-guard');

module.exports = {
  name: 'mx-psp',
  async createDeposit(payId, channel, amountMinor, country) {
    assertRealOrNonProd('mx-psp'); // L03：生产环境模拟收款拒绝（逃生门仅预发）
    void country; // MX 通道仅 MX
    return mxpsp.createDeposit(payId, channel, amountMinor);
  },
  parseCallback(raw) {
    return mxpsp.PROVIDERS.spei.parseCallback(raw); // 与 callback-mx.js 现行解析一致
  },
  verifySignature(headers) {
    void headers;
    return true; // MX 回调验签在 callback-mx.js 内实现（HMAC rawBody），网关层不重复
  },
  getSecret: () => mxpsp.getSecret(),
};
