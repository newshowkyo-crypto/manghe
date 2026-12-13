// sms.js — 短信通道抽象（H05 / LOOP-G）
// 只有显式模拟模式或首次未配置才可以返回模拟验证码。
// preflight 第 8 项据 realReady 判定
const crypto = require('crypto');
const credentials = require('../lib/credential-resolver');

function config() {
  const provider = String(credentials.readRuntime('SMS_PROVIDER', 'mock')).toLowerCase();
  const aliyun = {
    accessKeyId: credentials.readRuntime('SMS_ALIYUN_ACCESS_KEY_ID'),
    accessKeySecret: credentials.readRuntime('SMS_ALIYUN_ACCESS_KEY_SECRET'),
    signName: credentials.readRuntime('SMS_ALIYUN_SIGN_NAME'),
  };
  const twilio = {
    accountSid: credentials.readRuntime('SMS_TWILIO_ACCOUNT_SID'),
    authToken: credentials.readRuntime('SMS_TWILIO_AUTH_TOKEN'),
    from: credentials.readRuntime('SMS_TWILIO_FROM'),
  };
  let realReady = false;
  if (provider === 'aliyun') realReady = !!(aliyun.accessKeyId && aliyun.accessKeySecret && aliyun.signName);
  if (provider === 'twilio') realReady = !!(twilio.accountSid && twilio.authToken && twilio.from);
  const unavailable = provider !== 'mock' && !realReady;
  return { provider, mock: !realReady, unavailable, realReady, aliyun, twilio };
}

function generateCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

async function send(mobile, code) {
  const cfg = config();
  if (cfg.unavailable || (cfg.mock && process.env.NODE_ENV === 'production')) return { ok: false, provider: cfg.provider };
  if (cfg.mock) {
    try {
      if (!process.env.MX_DB_PATH && !process.env.DB_PATH) return { ok: true, provider: 'mock' };
      const { getDB } = require('../lib/db');
      getDB().prepare(`INSERT INTO track_event_log (channel, event, value, response, created_at)
                       VALUES ('sms', 'mock_send', 0, ?, datetime('now'))`)
        .run(JSON.stringify({ mobile, provider: 'mock' }));
    } catch { /* 日志表缺失静默 */ }
    return { ok: true, provider: 'mock' };
  }
  // 真实发送（LOOP-I 预接线：凭证齐即真实调用，无 SDK 纯 REST）
  if (cfg.provider === 'twilio') return sendTwilio(cfg.twilio, mobile, code);
  if (cfg.provider === 'aliyun') return sendAliyun(cfg.aliyun, mobile, code);
  return { ok: false, provider: cfg.provider };
}

/** Twilio：POST /2010-04-01/Accounts/{SID}/Messages.json（Basic Auth，form-encoded）——公开 REST 规范，稳定 */
async function sendTwilio(t, mobile, code) {
  const body = new URLSearchParams({ To: fullPhone(mobile), From: t.from, Body: smsText(code) });
  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${t.accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(`${t.accountSid}:${t.authToken}`).toString('base64'),
    },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || !j?.sid || ['failed', 'undelivered', 'canceled'].includes(j.status)) {
    return { ok: false, provider: 'twilio', error: 'ERR_SMS_TWILIO' };
  }
  return { ok: true, provider: 'twilio', sid: j.sid };
}

/** Alibaba Cloud 国际站 SendMessageToGlobe，墨西哥号码使用国家码加本地号码。 */
async function sendAliyun(a, mobile, code) {
  const params = {
    AccessKeyId: a.accessKeyId,
    Action: 'SendMessageToGlobe',
    Format: 'JSON',
    To: fullPhone(mobile).replace(/^\+/, ''),
    Message: smsText(code),
    RegionId: 'ap-southeast-1',       // 国际短信固定区域
    From: a.signName,
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: require('crypto').randomBytes(16).toString('hex'),
    SignatureVersion: '1.0',
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Version: '2018-05-01',
  };
  // RPC V1 签名：sorted query 的 percentEncode(RFC3986) 串 → HMAC-SHA1 → base64
  const pct = (v) => encodeURIComponent(v).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const sorted = Object.keys(params).sort().map((k) => `${pct(k)}=${pct(params[k])}`).join('&');
  const stringToSign = `POST&${pct('/')}&${pct(sorted)}`;
  const signature = require('crypto').createHmac('sha1', a.accessKeySecret + '&').update(stringToSign).digest('base64');
  const resp = await fetch('https://dysmsapi.ap-southeast-1.aliyuncs.com/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, Signature: signature }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || j?.ResponseCode !== 'OK') return { ok: false, provider: 'aliyun', error: 'ERR_SMS_ALIYUN' };
  return { ok: true, provider: 'aliyun', requestId: j.RequestId };
}

/** 手机号规范化为 E.164（本地 10/11 位→+52 墨西哥；已 + 开头原样） */
function fullPhone(mobile) {
  let m = String(mobile).replace(/[^+\d]/g, '');
  if (m.startsWith('+')) return m;
  if (m.length === 10) return '+52' + m;      // MX 本地 10 位
  if (m.length === 11 && m.startsWith('52')) return '+' + m;
  if (m.length >= 11) return '+' + m;          // 已带国码无 +
  return '+52' + m;
}

function smsText(code) {
  return `Tu código de verificación es: ${code}. No lo compartas con nadie.`;
}

module.exports = { config, generateCode, send, fullPhone, smsText };
