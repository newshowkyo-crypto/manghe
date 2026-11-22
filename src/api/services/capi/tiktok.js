// TikTok Events API 2.0 客户端（任务卡 J09/J31 / M11；026 归因编排：点击级像素优先）
// 请求体：/open_api/v1.3/event/track/（event_source=web, data[].event/event_id/timestamp/context.ad.callback_url=ttclid 原值）
async function send(settings, logicalEvent, ttEventName, ctx, eventId) {
  const body = {
    event_source: 'web',
    event_source_id: ctx.pixel_id || settings.tiktok.pixel_id, // 026：投放系统 ?pixel_ID= 点击级优先
    data: [
      {
        event: ttEventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        user: {
          ip: ctx.ip || undefined,
          user_agent: ctx.ua || undefined,
        },
        context: {
          ad: { callback_url: ctx.click_id || ctx.ttclid || undefined }, // ttclid 原值透传（红线 11）
        },
        properties: {
          value: Number(ctx.value || 0) / 100, // 分 → 主单位
          currency: ctx.currency || 'MXN',
        },
      },
    ],
    test_event: settings.tiktok.test_event || undefined,
  };
  try {
    const resp = await fetch('https://business-api.tiktok.com/open_api/v1.3/event/track/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Access-Token': settings.tiktok.access_token },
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
