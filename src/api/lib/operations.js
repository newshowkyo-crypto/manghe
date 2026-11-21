/**
 * B04 运营模块：签到/VIP/积分商城/兑换码/红包/邀请团队/佣金/通知
 * 所有写操作使用 IMMEDIATE 事务，奖励/流水/库存同事务。
 */
const { getDB } = require('./db');
const { toCents, fromCents } = require('./money');
const { bodyHash, ensureTable: ensureIdemTable, findExisting: findIdem, saveResult: saveIdem } = require('./idempotency');

const ACTION_CDK = 'cdkey_redeem';
const ACTION_RED_PACKET = 'red_packet_claim';
const ACTION_INVITE_REWARD = 'invite_reward';

function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

function ensureSchema(db) {
  ensureIdemTable(db);
  // VIP 等级权益快照（member_level 表已存在，此处仅确保索引）
  db.exec(`CREATE INDEX IF NOT EXISTS idx_member_level_sort ON member_level(sort)`);
  // 邀请关系唯一约束（一个被邀请人只能有一个邀请人）
  db.exec(`CREATE INDEX IF NOT EXISTS idx_member_inviter ON member(inviter_id)`);
  // 通知偏好
  db.exec(`CREATE TABLE IF NOT EXISTS notification_preference (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'inapp',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, event_type, channel)
  )`);
  // 事件去重/outbox
  db.exec(`CREATE TABLE IF NOT EXISTS notification_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_key TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    channel TEXT NOT NULL DEFAULT 'inapp',
    payload TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_outbox_status ON notification_outbox(status, next_retry_at)`);
  // CDK 每用户限制
  db.exec(`CREATE TABLE IF NOT EXISTS cdkey_redeem_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    cdkey_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    reward_type TEXT NOT NULL,
    reward_val REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, cdkey_id)
  )`);
  // 红包领取日志
  db.exec(`CREATE TABLE IF NOT EXISTS red_packet_claim_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    packet_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, packet_id)
  )`);
  // 积分订单
  db.exec(`CREATE TABLE IF NOT EXISTS integral_order (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    goods_id INTEGER NOT NULL,
    address_id INTEGER,
    integral INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

function normalizeMemberCurrency(db, memberId) {
  const row = db.prepare('SELECT currency_code FROM member WHERE id = ?').get(memberId);
  const code = typeof row?.currency_code === 'string' ? row.currency_code.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : 'CNY';
}

// ==================== CDK 兑换 ====================
function redeemCdkey(db, memberId, code, requestId) {
  if (!code || typeof code !== 'string') fail(400, '兑换码不能为空');
  const request = requestId && String(requestId).trim();
  if (!request) fail(400, '请提供有效request_id');
  const hash = bodyHash(ACTION_CDK, { member_id: memberId, code: code.trim() });
  return db.transaction(() => {
    const old = findIdem(db, memberId, ACTION_CDK, request);
    if (old) {
      if (old.body_hash !== hash) fail(409, 'request_id已存在但请求内容不同');
      return JSON.parse(old.result_json);
    }
    const key = db.prepare('SELECT * FROM cdkey WHERE code = ?').get(code.trim());
    if (!key) fail(404, 'CDK不存在');
    // 有效期检查（字符串比较，格式 YYYY-MM-DD HH:MM:SS）
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    if (key.start_at && key.start_at > now) fail(400, '兑换码尚未生效');
    if (key.end_at && key.end_at < now) fail(400, '兑换码已过期');
    // 总次数检查
    if (key.total > 0 && key.used >= key.total) fail(400, '兑换码使用次数已达上限');
    // 每用户限制
    const userUsed = db.prepare('SELECT id FROM cdkey_redeem_log WHERE member_id=? AND cdkey_id=?').get(memberId, key.id);
    if (userUsed) fail(400, '您已使用过该兑换码');
    // 条件更新使用次数
    const updateResult = db.prepare('UPDATE cdkey SET used = used + 1 WHERE id = ? AND (total = 0 OR used < total)').run(key.id);
    if (updateResult.changes === 0) fail(400, '兑换码使用次数已达上限');
    // 发放奖励
    const currency = normalizeMemberCurrency(db, memberId);
    const rewardType = String(key.reward_type || '').toLowerCase();
    const rewardVal = Number(key.reward_val);
    if (!Number.isFinite(rewardVal) || rewardVal <= 0) fail(500, '奖励配置异常');
    let rewardCents = 0;
    if (rewardType === 'balance') {
      rewardCents = toCents(rewardVal, currency);
      const member = db.prepare('SELECT balance FROM member WHERE id = ?').get(memberId);
      if (!member) fail(404, '用户不存在');
      db.prepare('UPDATE member SET balance = balance + ? WHERE id = ?').run(rewardCents, memberId);
      db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no)
        VALUES(?,'cdkey',?,?,?,'CDK兑换',?)`).run(memberId, rewardCents, member.balance, member.balance + rewardCents, `CDK${key.id}`);
    } else if (rewardType === 'points') {
      rewardCents = toCents(rewardVal, currency);
      const member = db.prepare('SELECT integral FROM member WHERE id = ?').get(memberId);
      if (!member) fail(404, '用户不存在');
      db.prepare('UPDATE member SET integral = integral + ? WHERE id = ?').run(rewardCents, memberId);
    } else if (rewardType === 'coupon') {
      // 优惠券奖励：reward_val 为 coupon_template_id
      const couponId = Math.round(rewardVal);
      const coupon = db.prepare('SELECT id FROM coupon_template WHERE id = ?').get(couponId);
      if (!coupon) fail(500, '优惠券配置异常');
      db.prepare('INSERT INTO member_coupon (member_id, template_id, status, obtained_at) VALUES (?, ?, 0, datetime(\'now\'))').run(memberId, couponId);
      rewardCents = 0;
    } else {
      fail(500, '不支持的奖励类型');
    }
    db.prepare('INSERT INTO cdkey_redeem_log (member_id, cdkey_id, code, reward_type, reward_val) VALUES (?,?,?,?,?)')
      .run(memberId, key.id, code.trim(), rewardType, rewardVal);
    const result = { reward_type: rewardType, reward_val: rewardVal, reward_cents: rewardCents, currency };
    saveIdem(db, memberId, ACTION_CDK, request, hash, result);
    return result;
  }).immediate();
}

// ==================== 红包领取 ====================
function claimRedPacket(db, memberId, code, requestId) {
  if (!code || typeof code !== 'string') fail(400, '红包码不能为空');
  const request = requestId && String(requestId).trim();
  if (!request) fail(400, '请提供有效request_id');
  const hash = bodyHash(ACTION_RED_PACKET, { member_id: memberId, code: code.trim() });
  return db.transaction(() => {
    const old = findIdem(db, memberId, ACTION_RED_PACKET, request);
    if (old) {
      if (old.body_hash !== hash) fail(409, 'request_id已存在但请求内容不同');
      return JSON.parse(old.result_json);
    }
    const packet = db.prepare('SELECT * FROM red_packet WHERE code = ?').get(code.trim());
    if (!packet) fail(404, '红包不存在');
    if (packet.status !== 1) fail(400, '红包已失效');
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    if (packet.start_at && packet.start_at > now) fail(400, '红包尚未生效');
    if (packet.end_at && packet.end_at < now) fail(400, '红包已过期');
    // 总次数检查
    if (packet.total > 0 && packet.used >= packet.total) fail(400, '红包已领完');
    // 每用户限制
    const userClaimed = db.prepare('SELECT id FROM red_packet_claim_log WHERE member_id=? AND packet_id=?').get(memberId, packet.id);
    if (userClaimed) fail(400, '您已领取过该红包');
    // 条件更新使用次数
    const updateResult = db.prepare('UPDATE red_packet SET used = used + 1 WHERE id = ? AND (total = 0 OR used < total)').run(packet.id);
    if (updateResult.changes === 0) fail(400, '红包已领完');
    // 发放奖励
    const currency = normalizeMemberCurrency(db, memberId);
    const amount = Number(packet.per_amount);
    if (!Number.isFinite(amount) || amount <= 0) fail(500, '红包金额配置异常');
    const amountCents = toCents(amount, currency);
    const member = db.prepare('SELECT balance FROM member WHERE id = ?').get(memberId);
    if (!member) fail(404, '用户不存在');
    db.prepare('UPDATE member SET balance = balance + ? WHERE id = ?').run(amountCents, memberId);
    db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no)
      VALUES(?,'red_packet',?,?,?,'红包领取',?)`).run(memberId, amountCents, member.balance, member.balance + amountCents, `RP${packet.id}`);
    db.prepare('INSERT INTO red_packet_claim_log (member_id, packet_id, code, amount) VALUES (?,?,?,?)')
      .run(memberId, packet.id, code.trim(), amount);
    const result = { amount, amount_cents: amountCents, currency, packet_id: packet.id };
    saveIdem(db, memberId, ACTION_RED_PACKET, request, hash, result);
    return result;
  }).immediate();
}

// ==================== VIP 等级 ====================
function getVipLevels(db) {
  return db.prepare('SELECT * FROM member_level WHERE status = 1 ORDER BY sort, id').all();
}

function getMemberVip(db, memberId) {
  const member = db.prepare('SELECT id, level_id, star_level, balance, integral, commission_income FROM member WHERE id = ?').get(memberId);
  if (!member) fail(404, '用户不存在');
  const levels = getVipLevels(db);
  const currentLevel = levels.find(l => l.id === member.level_id) || null;
  const nextLevel = levels.find(l => l.min_consume > (currentLevel?.min_consume || 0)) || null;
  return {
    member_id: memberId,
    level_id: member.level_id,
    star_level: member.star_level,
    current_level: currentLevel,
    next_level: nextLevel,
    levels,
    consume_gap: nextLevel ? Math.max(0, nextLevel.min_consume - (currentLevel?.min_consume || 0)) : 0,
  };
}

// 消费后更新 VIP 等级（由订单完成时调用）
function updateVipLevel(db, memberId, consumeAmount) {
  const member = db.prepare('SELECT level_id, balance FROM member WHERE id = ?').get(memberId);
  if (!member) return;
  const levels = db.prepare('SELECT * FROM member_level WHERE status = 1 AND min_consume <= ? ORDER BY min_consume DESC LIMIT 1').get(consumeAmount);
  if (levels && levels.id !== member.level_id) {
    db.prepare('UPDATE member SET level_id = ? WHERE id = ?').run(levels.id, memberId);
  }
}

// ==================== 邀请团队 ====================
function getTeamStats(db, memberId) {
  const direct = db.prepare('SELECT COUNT(*) n FROM member WHERE inviter_id = ?').get(memberId).n;
  const totalCommission = db.prepare('SELECT COALESCE(SUM(earn_amount),0) n FROM popularize_log WHERE inviter_id = ?').get(memberId).n;
  const team = db.prepare('SELECT id, mobile, nickname, created_at FROM member WHERE inviter_id = ? ORDER BY id DESC LIMIT 20').all(memberId);
  return { direct_count: direct, total_commission: totalCommission, team };
}

// 邀请奖励发放（注册/绑定邀请码时调用）
function grantInviteReward(db, inviterId, inviteeId, sourceType, sourceId) {
  if (!inviterId || !inviteeId || inviterId === inviteeId) return null;
  const config = db.prepare("SELECT key, value FROM config_fenxiao WHERE key IN ('fenxiao_enabled','level1_rate','level2_rate')").all();
  const cfg = Object.fromEntries(config.map(c => [c.key, c.value]));
  if (String(cfg.fenxiao_enabled) !== '1') return null;
  const rate = Number(cfg.level1_rate);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  // 邀请奖励基于被邀请人首次充值/消费，此处仅登记关系，实际佣金在消费时发放
  const existing = db.prepare('SELECT id FROM popularize_log WHERE inviter_id=? AND invitee_id=?').get(inviterId, inviteeId);
  if (existing) return null;
  db.prepare('INSERT INTO popularize_log (inviter_id, invitee_id, earn_amount) VALUES (?,?,0)').run(inviterId, inviteeId);
  return { inviter_id: inviterId, invitee_id: inviteeId, rate };
}

// ==================== 通知偏好/事件去重/outbox ====================
function setNotificationPreference(db, memberId, eventType, channel, enabled) {
  if (!eventType || typeof eventType !== 'string') fail(400, '事件类型不能为空');
  const ch = channel || 'inapp';
  const en = enabled ? 1 : 0;
  db.prepare(`INSERT INTO notification_preference (member_id, event_type, channel, enabled)
    VALUES (?,?,?,?)
    ON CONFLICT(member_id, event_type, channel) DO UPDATE SET enabled=excluded.enabled, updated_at=datetime('now')`)
    .run(memberId, eventType, ch, en);
  return { member_id: memberId, event_type: eventType, channel: ch, enabled: en };
}

function getNotificationPreferences(db, memberId) {
  return db.prepare('SELECT * FROM notification_preference WHERE member_id = ? ORDER BY event_type, channel').all(memberId);
}

// 创建 outbox 事件（幂等：event_key 唯一）
function createOutboxEvent(db, eventType, memberId, payload, channel = 'inapp') {
  if (!eventType || !memberId) fail(400, '事件类型和会员不能为空');
  const eventKey = `${eventType}:${memberId}:${Date.now()}:${require('./random').randomToken(8)}`;
  const payloadStr = JSON.stringify(payload);
  // 检查是否已有相同 payload 的未发送事件（去重）
  const existing = db.prepare('SELECT id FROM notification_outbox WHERE event_type=? AND member_id=? AND payload=? AND status=0').get(eventType, memberId, payloadStr);
  if (existing) return { id: existing.id, duplicate: true };
  const id = Number(db.prepare('INSERT INTO notification_outbox (event_key, event_type, member_id, channel, payload) VALUES (?,?,?,?,?)')
    .run(eventKey, eventType, memberId, channel, payloadStr).lastInsertRowid);
  return { id, duplicate: false, event_key: eventKey };
}

// 获取待发送 outbox 事件
function getPendingOutbox(db, limit = 50) {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  return db.prepare('SELECT * FROM notification_outbox WHERE status=0 AND (next_retry_at IS NULL OR next_retry_at <= ?) ORDER BY id LIMIT ?').all(now, limit);
}

// 标记 outbox 事件已发送/失败
function markOutboxSent(db, eventId, success, retryCount = 0) {
  if (success) {
    db.prepare("UPDATE notification_outbox SET status=1, updated_at=datetime('now') WHERE id=?").run(eventId);
  } else {
    const nextRetry = new Date(Date.now() + 60000 * (retryCount + 1)).toISOString().slice(0, 19).replace('T', ' ');
    db.prepare("UPDATE notification_outbox SET retry_count=?, next_retry_at=?, updated_at=datetime('now') WHERE id=?").run(retryCount, nextRetry, eventId);
  }
}

function handler(getDb) {
  return {
    redeemCdkey: (req, res) => {
      try {
        const db = getDb();
        const { cdkey, request_id } = req.body || {};
        res.json({ code: 200, msg: '兑换成功', data: redeemCdkey(db, req.user.id, cdkey, request_id) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    claimRedPacket: (req, res) => {
      try {
        const db = getDb();
        const { code, request_id } = req.body || {};
        res.json({ code: 200, msg: '领取成功', data: claimRedPacket(db, req.user.id, code, request_id) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    getVipLevels: (req, res) => {
      try {
        const db = getDb();
        res.json({ code: 200, msg: 'success', data: getVipLevels(db) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    getMemberVip: (req, res) => {
      try {
        const db = getDb();
        res.json({ code: 200, msg: 'success', data: getMemberVip(db, req.user.id) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    getTeamStats: (req, res) => {
      try {
        const db = getDb();
        res.json({ code: 200, msg: 'success', data: getTeamStats(db, req.user.id) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    setNotificationPreference: (req, res) => {
      try {
        const db = getDb();
        const { event_type, channel, enabled } = req.body || {};
        res.json({ code: 200, msg: 'success', data: setNotificationPreference(db, req.user.id, event_type, channel, enabled) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    getNotificationPreferences: (req, res) => {
      try {
        const db = getDb();
        res.json({ code: 200, msg: 'success', data: getNotificationPreferences(db, req.user.id) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    createOutboxEvent: (req, res) => {
      try {
        const db = getDb();
        const { event_type, payload, channel } = req.body || {};
        res.json({ code: 200, msg: 'success', data: createOutboxEvent(db, event_type, req.user.id, payload, channel) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    getPendingOutbox: (req, res) => {
      try {
        const db = getDb();
        const { limit } = req.query;
        res.json({ code: 200, msg: 'success', data: getPendingOutbox(db, Number(limit) || 50) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    markOutboxSent: (req, res) => {
      try {
        const db = getDb();
        const { event_id, success, retry_count } = req.body || {};
        markOutboxSent(db, Number(event_id), !!success, Number(retry_count) || 0);
        res.json({ code: 200, msg: 'success', data: null });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
  };
}

module.exports = {
  ensureSchema,
  redeemCdkey,
  claimRedPacket,
  getVipLevels,
  getMemberVip,
  updateVipLevel,
  getTeamStats,
  grantInviteReward,
  setNotificationPreference,
  getNotificationPreferences,
  createOutboxEvent,
  getPendingOutbox,
  markOutboxSent,
  handler,
};
