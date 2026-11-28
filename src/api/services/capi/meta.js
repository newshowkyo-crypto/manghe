// Meta Conversions API 客户端（任务卡 J09/J31 / M11；LOOP-L L50 契约补齐）
// 请求体：Graph API v18.0 /events（data[].event_name/event_time/action_source/event_id/user_data/custom_data）
// 真实发送仅在 TRACK_MOCK=false 且 access_token 存在时发生（J09 骨架；J31 补心跳与字段断言）
// L50（G-85）：PII 脱敏——email/phone 以 SHA-256（hex）出网（em/ph），明文绝不出网；
//   email 小写去空格、phone 仅保留数字（+52 前缀国家的本地号原样哈希——哈希一致性按同输入恒定即可）。
// api_base：settings.meta.api_base 可注入（fake endpoint 契约测试用）；生产缺省不设 → graph.facebook.com。
const crypto = require('crypto');

const sha256Hex = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const normalizeEmail = (e) => String(e || '').trim().toLowerCase() || null;
const normalizePhone = (p) => {
  const digits = String(p || '').replace(/\D+/g, '');
  return digits || null;
};

async function send(settings, logicalEvent, metaEventName, ctx, eventId) {
  const em = normalizeEmail(ctx.email);
  const ph = normalizePhone(ctx.phone);
  const body = {
    data: [
      {
        event_name: metaEventName,
        event_time: Math.floor(Date.now() / 1000),
        action_source: 'website',
        event_id: eventId,
        user_data: {
          client_ip_address: ctx.ip || undefined,
          client_user_agent: ctx.ua || undefined,
          ...(em ? { em: sha256Hex(em) } : {}),
          ...(ph ? { ph: sha256Hex(ph) } : {}),
        },
        custom_data: {
          value: Number(ctx.value || 0) / 100, // MXN 分 → 元（Meta 金额为十进制主单位）
          currency: ctx.currency || 'MXN',
        },
      },
    ],
    test_event_code: settings.meta.test_event_code || undefined,
  };
  try {
    // 026 归因编排：点击级像素优先（投放系统 ?pixel_ID=，多 BM 并投每链接不同）；缺省 settings 级
    const pixelId = ctx.pixel_id || settings.meta.pixel_id;
    const base = (settings.meta.api_base || 'https://graph.facebook.com').replace(/\/+$/, '');
    const url = `${base}/v18.0/${pixelId}/events?access_token=${encodeURIComponent(settings.meta.access_token)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const text = await resp.text();
    return { status: resp.ok ? 'sent' : 'failed', response: text.slice(0, 500) };
  } catch (e) {
    return { status: 'failed', response: String(e.message).slice(0, 500) };
  }
}

module.exports = { send };
