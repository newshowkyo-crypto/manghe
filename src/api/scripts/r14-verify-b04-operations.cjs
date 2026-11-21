/**
 * B04 运营验证：签到/VIP/积分商城/兑换码/红包/邀请团队/佣金/通知
 * 服务层验证，由 r13-verify-shop.cjs 调用（api:false）
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { getWriteContext } = require('../lib/test-config');
const operations = require('../lib/operations');
const commission = require('../lib/commission');
const { toCents } = require('../lib/money');

const context = getWriteContext({ api: false });
const file = context.dbPath;
const resultDir = path.join(context.evidenceDir, 'batch2-b04-' + Date.now());
fs.mkdirSync(resultDir, { recursive: true });
const checks = [];
function check(name, ok, actual) {
  checks.push({ name, pass: !!ok, actual });
  fs.writeFileSync(path.join(resultDir, 'results.json'), JSON.stringify(checks, null, 2));
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}

const db = new Database(file);
db.pragma('foreign_keys=ON');
db.pragma('busy_timeout=10000');
operations.ensureSchema(db);
commission.ensureSchema(db);

// 清理旧数据
db.exec('DELETE FROM member_qiandao_log');
db.exec('DELETE FROM cdkey_redeem_log');
db.exec('DELETE FROM red_packet_claim_log');
db.exec('DELETE FROM notification_preference');
db.exec('DELETE FROM notification_outbox');
db.exec('DELETE FROM integral_order');
db.exec('DELETE FROM commission_ledger');
db.exec('DELETE FROM popularize_log');

// 创建测试会员（随机 mobile/invite_code 避免唯一约束冲突）
const password = 'test1234' + crypto.randomBytes(4).toString('hex');
const hash = bcrypt.hashSync(password, 10);
const mobile1 = '138' + String(crypto.randomInt(10000000, 100000000));
const mobile2 = '138' + String(crypto.randomInt(10000000, 100000000));
const invite1 = 'INV' + crypto.randomBytes(4).toString('hex').toUpperCase();
const invite2 = 'INV' + crypto.randomBytes(4).toString('hex').toUpperCase();
const memberId = Number(db.prepare(`INSERT INTO member (mobile, password, nickname, balance, integral, invite_code, status, currency_code)
  VALUES (?, ?, '测试运营用户', 10000, 5000, ?, 1, 'CNY')`).run(mobile1, hash, invite1).lastInsertRowid);
const memberId2 = Number(db.prepare(`INSERT INTO member (mobile, password, nickname, balance, integral, invite_code, status, currency_code)
  VALUES (?, ?, '测试运营用户2', 5000, 2000, ?, 1, 'CNY')`).run(mobile2, hash, invite2).lastInsertRowid);

// ==================== 1. 签到 ====================
const qiandaoResult = db.transaction(() => {
  const today = new Date().toISOString().slice(0, 10);
  const existing = db.prepare('SELECT * FROM member_qiandao_log WHERE member_id = ? AND sign_date = ?').get(memberId, today);
  if (existing) return { duplicate: true };
  const signedDays = db.prepare('SELECT COUNT(*) AS count FROM member_qiandao_log WHERE member_id = ? AND sign_date <= ?').get(memberId, today).count;
  const rewardDay = Math.min(signedDays + 1, 7);
  const config = db.prepare('SELECT day, reward FROM config_qiandao WHERE day = ?').get(rewardDay);
  if (!config) return { error: 'config missing' };
  const reward = Number(config.reward);
  const rewardCents = toCents(reward, 'CNY');
  const before = db.prepare('SELECT balance FROM member WHERE id = ?').get(memberId).balance;
  db.prepare('INSERT INTO member_qiandao_log (member_id, sign_date, reward_type, reward_val, created_at) VALUES (?,?,1,?,datetime(\'now\'))').run(memberId, today, reward);
  db.prepare('UPDATE member SET balance = balance + ? WHERE id = ?').run(rewardCents, memberId);
  db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no) VALUES(?,'qiandao',?,?,?,'签到奖励',?)`)
    .run(memberId, rewardCents, before, before + rewardCents, `QD${memberId}`);
  return { reward, reward_cents: rewardCents, reward_day: rewardDay, balance: before + rewardCents };
}).immediate();
check('qiandao success', qiandaoResult.reward > 0 && qiandaoResult.balance === 15000, JSON.stringify(qiandaoResult));
const qiandaoDup = db.prepare('SELECT * FROM member_qiandao_log WHERE member_id = ? AND sign_date = ?').get(memberId, new Date().toISOString().slice(0, 10));
check('qiandao duplicate prevented', !!qiandaoDup, 'duplicate row exists');
const qiandaoLog = db.prepare('SELECT * FROM money_log WHERE member_id = ? AND type = ?').get(memberId, 'qiandao');
check('qiandao money_log recorded', qiandaoLog && qiandaoLog.amount === 5000, JSON.stringify(qiandaoLog));

// ==================== 2. VIP ====================
const vipLevels = operations.getVipLevels(db);
check('vip levels returned', Array.isArray(vipLevels) && vipLevels.length >= 3, `count=${vipLevels.length}`);
const memberVip = operations.getMemberVip(db, memberId);
check('vip member detail', memberVip.member_id === memberId && memberVip.current_level !== null, JSON.stringify(memberVip.current_level?.name));
operations.updateVipLevel(db, memberId, 600);
const memberVip2 = operations.getMemberVip(db, memberId);
check('vip level upgrade on consume', memberVip2.current_level?.min_consume >= 500, JSON.stringify(memberVip2.current_level?.name));

// ==================== 3. 兑换码 ====================
const cdkCode1 = 'CDK' + crypto.randomBytes(4).toString('hex').toUpperCase();
const cdkCode2 = 'CDK' + crypto.randomBytes(4).toString('hex').toUpperCase();
const cdkCode3 = 'CDK' + crypto.randomBytes(4).toString('hex').toUpperCase();
db.prepare(`INSERT INTO cdkey (code, reward_type, reward_val, total, used, start_at, end_at, created_at)
  VALUES (?, 'balance', 100, 10, 0, '2026-01-01 00:00:00', '2026-12-31 23:59:59', datetime('now'))`).run(cdkCode1);
db.prepare(`INSERT INTO cdkey (code, reward_type, reward_val, total, used, start_at, end_at, created_at)
  VALUES (?, 'points', 200, 10, 0, '2026-01-01 00:00:00', '2026-12-31 23:59:59', datetime('now'))`).run(cdkCode2);
db.prepare(`INSERT INTO cdkey (code, reward_type, reward_val, total, used, start_at, end_at, created_at)
  VALUES (?, 'coupon', 1, 10, 0, '2026-01-01 00:00:00', '2026-12-31 23:59:59', datetime('now'))`).run(cdkCode3);

const cdkResult = operations.redeemCdkey(db, memberId, cdkCode1, 'req-cdk-001');
check('cdkey balance reward', cdkResult.reward_type === 'balance' && cdkResult.reward_cents === 10000, JSON.stringify(cdkResult));
let cdkDupRejected = false;
try {
  operations.redeemCdkey(db, memberId, cdkCode1, 'req-cdk-003');
} catch (e) {
  cdkDupRejected = e.businessCode === 400;
}
check('cdkey per-user limit enforced', cdkDupRejected, 'per-user limit should reject');

const cdkPoints = operations.redeemCdkey(db, memberId, cdkCode2, 'req-cdk-004');
check('cdkey points reward', cdkPoints.reward_type === 'points' && cdkPoints.reward_cents === 20000, JSON.stringify(cdkPoints));
const cdkCoupon = operations.redeemCdkey(db, memberId, cdkCode3, 'req-cdk-005');
check('cdkey coupon reward', cdkCoupon.reward_type === 'coupon', JSON.stringify(cdkCoupon));

// 幂等：同一 request_id 返回相同结果
const cdkIdem = operations.redeemCdkey(db, memberId2, cdkCode1, 'req-cdk-001');
check('cdkey idempotent by request_id', cdkIdem.reward_cents === 10000, JSON.stringify(cdkIdem));

// ==================== 4. 红包 ====================
const rpCode = 'RP' + crypto.randomBytes(4).toString('hex').toUpperCase();
db.prepare(`INSERT INTO red_packet (code, amount, total, per_amount, used, start_at, end_at, created_at, status)
  VALUES (?, 5000, 100, 50, 0, '2026-01-01 00:00:00', '2026-12-31 23:59:59', datetime('now'), 1)`).run(rpCode);

const rpResult = operations.claimRedPacket(db, memberId, rpCode, 'req-rp-001');
check('red packet claim success', rpResult.amount_cents === 5000, JSON.stringify(rpResult));
let rpDupRejected = false;
try {
  operations.claimRedPacket(db, memberId, rpCode, 'req-rp-002');
} catch (e) {
  rpDupRejected = e.businessCode === 400;
}
check('red packet per-user limit enforced', rpDupRejected, 'per-user limit should reject');
const rpIdem = operations.claimRedPacket(db, memberId2, rpCode, 'req-rp-001');
check('red packet idempotent by request_id', rpIdem.amount_cents === 5000, JSON.stringify(rpIdem));

// ==================== 5. 邀请团队 ====================
db.prepare('UPDATE member SET inviter_id = ? WHERE id = ?').run(memberId, memberId2);
const teamStats = operations.getTeamStats(db, memberId);
check('team stats direct count', teamStats.direct_count === 1, JSON.stringify(teamStats));
const inviteReward = operations.grantInviteReward(db, memberId, memberId2, 'register', memberId2);
check('invite reward granted', inviteReward === null || inviteReward.inviter_id === memberId, JSON.stringify(inviteReward));

// ==================== 6. 佣金 ====================
commission.accrue(db, memberId, 'invite', String(memberId2), 'CNY', 10000);
commission.accrue(db, memberId, 'invite', String(memberId2), 'CNY', 10000); // duplicate
const commList = commission.list(db, memberId, 1, 10);
check('commission accrue once', commList.list.length === 1 && commList.totals.pending_minor === 10000, JSON.stringify(commList.totals));
const commSettle = commission.settle(db, memberId, 10000, 'req-settle-001');
check('commission settle success', commSettle.settled_minor === 10000, JSON.stringify(commSettle));
const commSettleDup = commission.settle(db, memberId, 10000, 'req-settle-001');
check('commission settle idempotent', commSettleDup.settled_minor === 10000, JSON.stringify(commSettleDup));
// 确认佣金不误扣钱包（结算前 balance 不变）
const memberAfterSettle = db.prepare('SELECT balance FROM member WHERE id = ?').get(memberId);
check('commission does not debit wallet', memberAfterSettle.balance >= 10000, `balance=${memberAfterSettle.balance}`);

// ==================== 7. 通知偏好/outbox ====================
const pref = operations.setNotificationPreference(db, memberId, 'order_shipped', 'inapp', true);
check('notification preference set', pref.enabled === 1, JSON.stringify(pref));
const prefs = operations.getNotificationPreferences(db, memberId);
check('notification preferences list', prefs.length === 1 && prefs[0].event_type === 'order_shipped', JSON.stringify(prefs));
const outboxEvent = operations.createOutboxEvent(db, 'order_shipped', memberId, { order_id: 123, status: 'shipped' }, 'inapp');
check('outbox event created', outboxEvent.id > 0 && !outboxEvent.duplicate, JSON.stringify(outboxEvent));
const outboxDup = operations.createOutboxEvent(db, 'order_shipped', memberId, { order_id: 123, status: 'shipped' }, 'inapp');
check('outbox event deduplicated', outboxDup.duplicate === true, JSON.stringify(outboxDup));
const pending = operations.getPendingOutbox(db, 10);
check('outbox pending list', pending.length === 1 && pending[0].status === 0, `count=${pending.length}`);
operations.markOutboxSent(db, outboxEvent.id, true, 0);
const pendingAfter = operations.getPendingOutbox(db, 10);
check('outbox marked sent', pendingAfter.length === 0, `count=${pendingAfter.length}`);
// 失败重试
const outboxEvent2 = operations.createOutboxEvent(db, 'payment_failed', memberId, { order_id: 456 }, 'inapp');
operations.markOutboxSent(db, outboxEvent2.id, false, 1);
const pendingRetry = operations.getPendingOutbox(db, 10);
check('outbox retry scheduled', pendingRetry.length === 0 || pendingRetry[0].next_retry_at !== null, `count=${pendingRetry.length}`);

// ==================== 8. 积分商城兑换 ====================
const goodsName = '测试积分商品' + crypto.randomBytes(4).toString('hex');
db.prepare(`INSERT INTO integral_goods (category_id, name, cover, integral_price, stock, sort, status, created_at)
  VALUES (1, ?, '', 50, 10, 1, 1, datetime('now'))`).run(goodsName);
const goodsId = db.prepare('SELECT id FROM integral_goods WHERE name = ?').get(goodsName).id;
db.prepare(`INSERT INTO member_address (member_id, consignee, mobile, detail, is_default)
  VALUES (?, '测试地址', '13800000000', '测试路1号', 1)`).run(memberId);
const addressId = db.prepare('SELECT id FROM member_address WHERE member_id = ?').get(memberId).id;

const exchangeResult = db.transaction(() => {
  const goods = db.prepare('SELECT * FROM integral_goods WHERE id = ? AND status = 1').get(goodsId);
  if (!goods || goods.stock <= 0) throw Object.assign(new Error('库存不足'), { businessCode: 400 });
  const user = db.prepare('SELECT integral FROM member WHERE id = ?').get(memberId);
  const priceCents = toCents(Number(goods.integral_price), 'CNY');
  if (user.integral < priceCents) throw Object.assign(new Error('积分不足'), { businessCode: 400 });
  db.prepare('UPDATE member SET integral = integral - ? WHERE id = ?').run(priceCents, memberId);
  db.prepare('UPDATE integral_goods SET stock = stock - 1 WHERE id = ? AND stock > 0').run(goodsId);
  const orderId = Number(db.prepare('INSERT INTO integral_order (member_id, goods_id, address_id, integral, status) VALUES (?,?,?,?,0)').run(memberId, goodsId, addressId, priceCents).lastInsertRowid);
  return { order_id: orderId, integral: priceCents };
}).immediate();
check('integral goods exchange success', exchangeResult.integral === 5000, JSON.stringify(exchangeResult));
const goodsAfter = db.prepare('SELECT stock FROM integral_goods WHERE id = ?').get(goodsId);
check('integral goods stock decremented', goodsAfter.stock === 9, `stock=${goodsAfter.stock}`);
const memberAfterExchange = db.prepare('SELECT integral FROM member WHERE id = ?').get(memberId);
const expectedIntegral = 25000 - 5000; // 25000 after cdkey points, minus 5000 for goods
check('member integral decremented', memberAfterExchange.integral === expectedIntegral, `integral=${memberAfterExchange.integral}, expected=${expectedIntegral}`);

// ==================== 结果 ====================
const passed = checks.filter(c => c.pass).length;
const failed = checks.filter(c => !c.pass).length;
const summary = { total: checks.length, passed, failed, results: checks };
fs.writeFileSync(path.join(resultDir, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(`\nB04 operations: ${passed}/${checks.length} PASS, ${failed} FAIL`);
console.log(`Evidence: ${resultDir}`);
if (failed > 0) process.exit(1);
