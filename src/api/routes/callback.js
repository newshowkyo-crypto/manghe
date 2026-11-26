/**
 * R15-P1-02: 签名回调路由（无需用户登录，签名验证）
 *
 * R22-P1-03: 叠加来源 IP 白名单（默认仅 127.0.0.1/::1）。
 * 回调是公开的免鉴权端点，仅依赖签名时任何能访问端口的来源都可发起探测；
 * 限制来源后再配合 HMAC 签名，收敛攻击面。
 */
const express = require('express');
const { getDB } = require('../lib/db');
const callbackHandler = require('../lib/callback-handler');

const router = express.Router();

callbackHandler.ensureSchema(getDB());

// 签名支付回调端点（本地 fixture 调用）
router.post('/payment', (req, res) => {
  const db = getDB();
  try {
    // 先做来源校验，尽早拒绝非预期来源
    callbackHandler.assertAllowedClient(req);

    const { payload, signature } = req.body || {};
    if (!payload || !signature) return res.json({ code: 400, msg: 'Parámetros de callback incompletos.', data: null });
    const result = callbackHandler.handlePaymentCallback(db, payload, signature);
    return res.json({ code: 200, msg: 'success', data: result });
  } catch (e) {
    // 不把内部错误细节回传给可能未授权的调用方
    return res.json({ code: e.businessCode || 500, msg: e.businessCode ? e.message : 'Error al procesar el callback.', data: null });
  }
});

module.exports = router;
