// 出站 S2S postback 客户端（任务卡 J32 / v2 F 节 / M21；026 归因编排扩展）
// RichAds/Pop 无官方 CAPI → 自建出站：track_settings.postback_out = [{url_template, events:['FirstOpen','FirstDeposit']}]
// 026：+ 点击级联盟回调（投放系统链接 ?callback= 点参）→ 转化时动态调用（追加在静态规则后）
// 宏：{click_id} {goal} {payout} {random}；MOCK 模式只记日志；失败重试 1 次后标 failed
// ⚠ 循环 require：index ↔ postback-out——必须惰性 require（函数体内取），顶层取会拿到
//   index 尾部重新赋值前的旧空 exports（capi.getSettings is not a function 实测教训）

async function sendOne(urlTemplate, event, ctx, attempt = 1) {
  const url = urlTemplate
    .replace('{click_id}', encodeURIComponent(ctx.click_id || ''))
    .replace('{goal}', encodeURIComponent(event))
    .replace('{payout}', encodeURIComponent(((ctx.value || 0) / 100).toFixed(2)))
    .replace('{random}', encodeURIComponent(ctx.random_click || ''));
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
  const capi = require('./index'); // 惰性：此时 index 模块已完成，拿到完整 exports
  const s = capi.getSettings(db);
  const rules = (s.postback_out || []).filter((r) => !(r.events || []).length || r.events.includes(event));
  // 026：点击级联盟回调（attribution.callback_url）追加为动态规则
  if (ctx.callback_url) rules.push({ url_template: ctx.callback_url, events: [] });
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
