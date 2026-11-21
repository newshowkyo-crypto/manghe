// HMAC-SHA256 签名（任务卡 J12）：secret = MX_PSP_SECRET（默认 dev 值，联调期 .env 覆盖）
const crypto = require('crypto');

function signPayload(secret, rawBody) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

function verify(secret, rawBody, signature) {
  if (!signature) return false;
  const expected = signPayload(secret, rawBody);
  const a = Buffer.from(expected, 'utf-8');
  const b = Buffer.from(String(signature), 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = { signPayload, verify };
