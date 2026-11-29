// sms.js — 短信通道抽象（H05 / LOOP-G）
// env SMS_PROVIDER = mock(默认) | aliyun | twilio；凭证未配一律自动降级 mock 并如实日志（MOCK 纪律：不得标真实通过）
// preflight 第 8 项据 realReady 判定
const crypto = require('crypto');
const credentials = require('../lib/credential-resolver');

function config() {
  const provider = String(process.env.SMS_PROVIDER || 'mock').toLowerCase();
  const aliyun = {
    accessKeyId: credentials.readRuntime('SMS_ALIYUN_ACCESS_KEY_ID'),
    accessKeySecret: credentials.readRuntime('SMS_ALIYUN_ACCESS_KEY_SECRET'),
    signName: credentials.readRuntime('SMS_ALIYUN_SIGN_NAME'),
    templateCode: credentials.readRuntime('SMS_ALIYUN_TEMPLATE_CODE'),
  };
  const twilio = {
    accountSid: credentials.readRuntime('SMS_TWILIO_ACCOUNT_SID'),
    authToken: credentials.readRuntime('SMS_TWILIO_AUTH_TOKEN'),
    from: credentials.readRuntime('SMS_TWILIO_FROM'),
  };
  let realReady = false;
  if (provider === 'aliyun') realReady = !!(aliyun.accessKeyId && aliyun.accessKeySecret && aliyun.signName && aliyun.templateCode);
  if (provider === 'twilio') realReady = !!(twilio.accountSid && twilio.authToken && twilio.from);
  const mock = provider === 'mock' || !realReady; // 凭证不齐自动降级
  return { provider: mock ? 'mock' : provider, mock, realReady, aliyun, twilio };
}

function generateCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/** 发送验证码：mock=打印+落 track_event_log；真实通道=骨架（凭证齐后联调替换 sendReal） */
async function send(mobile, code) {
  const cfg = config();
  if (cfg.mock) {
    console.log(`[sms-mock] ${mobile} code=${code}（MOCK 态：不真发；回显由 send_sms 端点控制）`);
    try {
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
  console.log(`[sms] provider=${cfg.provider} 未识别，降级 mock`);
  return { ok: true, provider: 'mock' };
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
  if (!resp.ok || !j || j.sid === undefined) {
    const e = new Error(`ERR_SMS_TWILIO: ${resp.status} ${JSON.stringify(j).slice(0, 160)}`);
    console.error('[sms:twilio]', e.message);
    return { ok: false, provider: 'twilio', error: e.message };
  }
  return { ok: true, provider: 'twilio', sid: j.sid };
}

/** 阿里云国际短信 Dysmsapi（RPC 签名 V1：HMAC-SHA1）——公开规范；⚠ 签名报备名/模板号以控制台为准 */
async function sendAliyun(a, mobile, code) {
  const params = {
    AccessKeyId: a.accessKeyId,
    Action: 'SendSms',
    Format: 'JSON',
    PhoneNumbers: fullPhone(mobile),
    RegionId: 'ap-southeast-1',       // 国际短信固定区域
    SignName: a.signName,
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: require('crypto').randomBytes(16).toString('hex'),
    SignatureVersion: '1.0',
    TemplateCode: a.templateCode,
    TemplateParam: JSON.stringify({ code }),
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Version: '2017-05-25',
  };
  // RPC V1 签名：sorted query 的 percentEncode(RFC3986) 串 → HMAC-SHA1 → base64
  const pct = (v) => encodeURIComponent(v).replace(/\+/g, '%20').replace(/\*/g, '%2A').replace(/%7E/g, '~');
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
  if (!resp.ok || !j || j.Code !== 'OK') {
    const msg = `ERR_SMS_ALIYUN: ${JSON.stringify(j).slice(0, 160)}`;
    console.error('[sms:aliyun]', msg);
    return { ok: false, provider: 'aliyun', error: msg };
  }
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
