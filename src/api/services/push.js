// web-push VAPID 推送（任务卡 K11 / B07 / M15）
// MOCK 优先：无 VAPID 私钥 env → 全部落日志（track_event_log channel=push）
const crypto = require('crypto');
const credentials = require('../lib/credential-resolver');

function getVapid() {
  // 联调期：env VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/VAPID_SUBJECT；MOCK 态空
  return {
    publicKey: credentials.readRuntime('VAPID_PUBLIC_KEY'),
    privateKey: credentials.readRuntime('VAPID_PRIVATE_KEY'),
    subject: credentials.readRuntime('VAPID_SUBJECT', 'mailto:ops@cajamx.local'),
  };
}

function mockMode() { return !getVapid().privateKey; }

/** 发送单条（MOCK 只落日志）；返回 {status, response} */
async function send(db, memberId, payload) {
  const body = JSON.stringify(payload);
  const eventId = 'push:' + crypto.randomUUID();
  if (mockMode()) {
    db.prepare(`INSERT INTO track_event_log (event, click_id, member_id, value, event_id, channel, status, response, created_at)
                VALUES ('push', NULL, ?, 0, ?, 'push', 'mock', ?, datetime('now'))`)
      .run(memberId, eventId, body.slice(0, 300));
    return { status: 'mock' };
  }
  try {
    const webpush = require('web-push');
    const v = getVapid();
    webpush.setVapidDetails(v.subject, v.publicKey, v.privateKey);
    const subs = db.prepare('SELECT * FROM push_subscription WHERE member_id = ?').all(memberId);
    let ok = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(JSON.parse(s.endpoint), body);
        ok++;
      } catch (e) {
        // 404/410 订阅失效 → 清理
        if ([404, 410].includes(e.statusCode || 0)) {
          db.prepare('DELETE FROM push_subscription WHERE id = ?').run(s.id);
        }
      }
    }
    db.prepare(`INSERT INTO track_event_log (event, click_id, member_id, value, event_id, channel, status, response, created_at)
                VALUES ('push', NULL, ?, 0, ?, 'push', ?, ?, datetime('now'))`)
      .run(memberId, eventId, ok > 0 ? 'sent' : 'failed', 'delivered:' + ok);
    return { status: ok > 0 ? 'sent' : 'failed' };
  } catch (e) {
    // N34/G-83：真实态发送异常（密钥不齐/web-push 失败）不上抛——落 failed 日志供后台排查
    db.prepare(`INSERT INTO track_event_log (event, click_id, member_id, value, event_id, channel, status, response, created_at)
                VALUES ('push', NULL, ?, 0, ?, 'push', 'failed', ?, datetime('now'))`)
      .run(memberId, 'push:error:' + crypto.randomUUID(), String(e.message).slice(0, 200));
    return { status: 'failed', response: String(e.message).slice(0, 200) };
  }
}

function generateKeys() {
  const webpush = require('web-push');
  return webpush.generateVAPIDKeys();
}

module.exports = { send, getVapid, mockMode, generateKeys };
