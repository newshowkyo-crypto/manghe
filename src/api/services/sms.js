// sms.js — 短信通道抽象（H05 / LOOP-G）
// env SMS_PROVIDER = mock(默认) | aliyun | twilio；凭证未配一律自动降级 mock 并如实日志（MOCK 纪律：不得标真实通过）
// preflight 第 8 项据 realReady 判定
const crypto = require('crypto');

function config() {
  const provider = String(process.env.SMS_PROVIDER || 'mock').toLowerCase();
  const aliyun = {
    accessKeyId: process.env.SMS_ALIYUN_ACCESS_KEY_ID || '',
    accessKeySecret: process.env.SMS_ALIYUN_ACCESS_KEY_SECRET || '',
    signName: process.env.SMS_ALIYUN_SIGN_NAME || '',
    templateCode: process.env.SMS_ALIYUN_TEMPLATE_CODE || '',
  };
  const twilio = {
    accountSid: process.env.SMS_TWILIO_ACCOUNT_SID || '',
    authToken: process.env.SMS_TWILIO_AUTH_TOKEN || '',
    from: process.env.SMS_TWILIO_FROM || '',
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
  // 真实通道骨架（联调期替换 sendReal；当前即便凭证齐也走占位实现并如实标注）
  console.log(`[sms] provider=${cfg.provider} 真实发送骨架（联调期接入 SDK）`);
  return { ok: true, provider: cfg.provider, placeholder: true };
}

module.exports = { config, generateCode, send };
