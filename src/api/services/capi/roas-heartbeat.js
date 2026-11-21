// ROAS 心跳（任务卡 J31 / M11+M21 / API规格 §9+§13）
// 对 T+1h/24h/72h/168h 到点的 click_id，聚合其名下净充值 → emit ROAS_UPDATE
// 幂等：event_id = `roas:{click_id}:{window}`（track_event_log UNIQUE 兜底）
const capi = require('./index');

const WINDOWS_H = [1, 24, 72, 168];

function netDepositsForClick(db, clickId) {
  const rows = db.prepare(`SELECT COALESCE(SUM(o.amount - o.bonus), 0) net FROM mxpay_order o
    JOIN attribution a ON a.member_id = o.member_id
    WHERE a.click_id = ? AND o.status = 'paid'`).get(clickId);
  return rows ? rows.net : 0;
}

/** 单次扫描：对到期窗口发 ROAS_UPDATE */
async function sweep(db) {
  const sent = [];
  const attrs = db.prepare("SELECT DISTINCT click_id, created_at FROM attribution WHERE click_id IS NOT NULL AND member_id IS NOT NULL").all();
  for (const a of attrs) {
    const clickTime = new Date(a.created_at.includes('T') ? a.created_at : a.created_at.replace(' ', 'T') + 'Z').getTime();
    for (const h of WINDOWS_H) {
      const dueAt = clickTime + h * 3600 * 1000;
      if (Date.now() < dueAt) continue;
      const eventId = `roas:${a.click_id}:${h}h`;
      const dup = db.prepare('SELECT id FROM track_event_log WHERE event_id = ?').get(eventId);
      if (dup) continue;
      const net = netDepositsForClick(db, a.click_id);
      try {
        await capi.emit(db, 'ROAS_UPDATE', {
          click_id: a.click_id,
          member_id: null,
          value: net, // 累计净充值（扣赠送口径）
          event_id: eventId,
        });
        sent.push({ click_id: a.click_id, window: h + 'h', net });
      } catch (e) { console.error('[roas-heartbeat]', e.message); }
    }
  }
  return sent;
}

function start(db, intervalMs = 3600000) {
  const timer = setInterval(() => {
    sweep(db).catch((e) => console.error('[roas-heartbeat]', e.message));
  }, intervalMs);
  timer.unref && timer.unref();
  return timer;
}

module.exports = { sweep, start, WINDOWS_H, netDepositsForClick };
