// 出站 S2S postback 客户端（任务卡 J32 / v2 F 节 / M21）
// RichAds/Pop 无官方 CAPI → 自建出站：track_settings.postback_out = [{url_template, events:['FirstOpen','FirstDeposit']}]
// 宏：{click_id} {goal} {payout}；MOCK 模式只记日志；失败重试 1 次后标 failed
const capi = require('./index');

async function sendOne(urlTemplate, event, ctx, attempt = 1) {
  const url = urlTemplate
    .replace('{click_id}', encodeURIComponent(ctx.click_id || ''))
    .replace('{goal}', encodeURIComponent(event))
    .replace('{payout}', encodeURIComponent(((ctx.value || 0) / 100).toFixed(2)));
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return { status: resp.ok ? 'sent' : 'failed', response: `HTTP ${resp.status}` };
  } catch (e) {
    if (attempt < 2) return sendOne(urlTemplate, event, ctx, attempt + 1); // 重试 1 次
    return { status: 'failed', response: String(e.message).slice(0, 200) };
  }
}

/**
 * 事件分发（capi.emit 尾部调用）
 * @returns {dispatched:[{url,status}], mock:boolean}
 */
async function dispatch(db, event, ctx, eventId) {
  const s = capi.getSettings(db);
  const rules = (s.postback_out || []).filter((r) => !(r.events || []).length || r.events.includes(event));
  if (!rules.length) return { dispatched: [], mock: false };
  const mock = s.track_mock;
  const results = [];
  for (const rule of rules) {
    let status = 'mock';
    let response = 'mock:no-dispatch';
    if (!mock) {
      const r = await sendOne(rule.url_template, event, ctx);
      status = r.status;
      response = r.response;
    }
    db.prepare(`INSERT INTO track_event_log
      (event, click_id, member_id, value, event_id, channel, status, response, created_at)
      VALUES (?, ?, ?, ?, ?, 'postback_out', ?, ?, datetime('now'))`)
      .run(event, ctx.click_id || null, ctx.member_id || null, ctx.value || 0,
        eventId + ':pb:' + crypto.randomUUID().slice(0, 8), status, response);
    results.push({ url: rule.url_template, status });
  }
  return { dispatched: results, mock };
}

module.exports = { dispatch };
