// Meta Conversions API 客户端（任务卡 J09/J31 / M11）
// 请求体：Graph API v18.0 /events（data[].event_name/event_time/action_source/event_id/user_data/custom_data）
// 真实发送仅在 TRACK_MOCK=false 且 access_token 存在时发生（J09 骨架；J31 补心跳与字段断言）
async function send(settings, logicalEvent, metaEventName, ctx, eventId) {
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
    const url = `https://graph.facebook.com/v18.0/${pixelId}/events?access_token=${encodeURIComponent(settings.meta.access_token)}`;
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
