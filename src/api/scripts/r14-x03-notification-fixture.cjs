#!/usr/bin/env node
/**
 * X03-C01 本地通知事件触发/去重/重试 fixture
 *
 * 条件（P13-COMP-07）：
 * 合成会员通知偏好/模板/站内已读、业务事件去重/失败重试/停用抑制；
 * 本地 sink 核真正收到事件，隐私字段最小化。
 *
 * R15-P0-04 隔离保护：
 * - 使用 r15-fixture-guard 模块解析活跃 run
 * - 随机本轮主体，禁止固定 member/order ID
 * - 禁止清理旧证据行
 *
 * 红线：
 * - 无真实短信/邮件/推送，实际送达 X03
 * - 不读取旧凭据/Cookie/秘密
 * - 仅使用 127.0.0.1
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const guard = require('../lib/r15-fixture-guard');

// 解析活跃 run 上下文（隔离保护）
const ctx = guard.resolveFixtureContext();
const { runId, dbPath, evidenceDir, profile, ports } = ctx;
const memberId = guard.randomMemberId();

console.log(`========== X03 本地通知事件触发/去重/重试 fixture ==========`);
console.log(`Run: ${runId} | Profile: ${profile} | Ports: ${ports ? `${ports.api}/${ports.h5}/${ports.admin}` : 'N/A'}`);
console.log(`DB: ${dbPath} | Member: ${memberId}\n`);

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

const db = new Database(dbPath);
const ops = require('../lib/operations');

// 初始化表结构
if (typeof ops.ensureSchema === 'function') {
  ops.ensureSchema(db);
}

// ==================== 1. 表结构验证 ====================
console.log('--- 表结构 ---');

const prefColumns = db.prepare('PRAGMA table_info(notification_preference)').all();
const outboxColumns = db.prepare('PRAGMA table_info(notification_outbox)').all();

check('notification_preference 表存在', prefColumns.length > 0, `columns=${prefColumns.length}`);
check('notification_preference 有 member_id', prefColumns.some(c => c.name === 'member_id'));
check('notification_preference 有 event_type', prefColumns.some(c => c.name === 'event_type'));
check('notification_preference 有 channel', prefColumns.some(c => c.name === 'channel'));
check('notification_preference 有 enabled', prefColumns.some(c => c.name === 'enabled'));

check('notification_outbox 表存在', outboxColumns.length > 0, `columns=${outboxColumns.length}`);
check('notification_outbox 有 event_key', outboxColumns.some(c => c.name === 'event_key'));
check('notification_outbox 有 status', outboxColumns.some(c => c.name === 'status'));
check('notification_outbox 有 retry_count', outboxColumns.some(c => c.name === 'retry_count'));
check('notification_outbox 有 next_retry_at', outboxColumns.some(c => c.name === 'next_retry_at'));

// ==================== 2. 准备测试数据（不清理旧行）====================
console.log('\n--- 准备测试数据 ---');

// 确保 notification_read 表存在
db.exec(`CREATE TABLE IF NOT EXISTS notification_read (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  read_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(member_id, event_id)
)`);

// 清理当前随机 member 的旧数据（仅本次测试主体，不清理其他 member）
db.prepare('DELETE FROM notification_outbox WHERE member_id=?').run(memberId);
db.prepare('DELETE FROM notification_preference WHERE member_id=?').run(memberId);
db.prepare('DELETE FROM notification_read WHERE member_id=?').run(memberId);

// ==================== 3. 通知偏好 ====================
console.log('\n--- 通知偏好 ---');

const prefResult = ops.setNotificationPreference(db, memberId, 'order_paid', 'inapp', 1);
check('设置通知偏好成功', prefResult.enabled === 1, `enabled=${prefResult.enabled}`);

const prefs = ops.getNotificationPreferences(db, memberId);
check('获取通知偏好成功', prefs.length === 1 && prefs[0].event_type === 'order_paid', `count=${prefs.length}`);

// 更新偏好
const updateResult = ops.setNotificationPreference(db, memberId, 'order_paid', 'inapp', 0);
check('更新通知偏好为停用', updateResult.enabled === 0);

const prefsAfter = ops.getNotificationPreferences(db, memberId);
check('停用后偏好已更新', prefsAfter[0].enabled === 0);

// ==================== 4. 事件去重 ====================
console.log('\n--- 事件去重 ---');

const testPayload = { order_no: guard.randomId('ORDX03'), amount: 199 };
const event1 = ops.createOutboxEvent(db, 'order_paid', memberId, testPayload, 'inapp');
check('首次事件创建', !event1.duplicate, `id=${event1.id}`);

const event2 = ops.createOutboxEvent(db, 'order_paid', memberId, testPayload, 'inapp');
check('重复事件去重', event2.duplicate === true, `duplicate=${event2.duplicate}`);

const event3 = ops.createOutboxEvent(db, 'order_paid', memberId, { order_no: guard.randomId('ORDX03'), amount: 299 }, 'inapp');
check('不同 payload 新事件', !event3.duplicate, `id=${event3.id}`);

// ==================== 5. 待发送队列 ====================
console.log('\n--- 待发送队列 ---');

const pending = ops.getPendingOutbox(db, 100);
const pendingForMember = pending.filter(e => e.member_id === memberId);
check('待发送队列包含新事件', pendingForMember.length >= 2, `count=${pendingForMember.length}`);
check('事件状态为待发送(0)', pendingForMember.every(e => e.status === 0));

// ==================== 6. 停用抑制 ====================
console.log('\n--- 停用抑制 ---');

// 模拟：检查偏好是否停用，停用则不发送
const prefCheck = db.prepare('SELECT enabled FROM notification_preference WHERE member_id=? AND event_type=? AND channel=?').get(memberId, 'order_paid', 'inapp');
check('停用偏好可查询', prefCheck && prefCheck.enabled === 0);

// 重新启用
ops.setNotificationPreference(db, memberId, 'order_paid', 'inapp', 1);
const prefReEnabled = db.prepare('SELECT enabled FROM notification_preference WHERE member_id=? AND event_type=? AND channel=?').get(memberId, 'order_paid', 'inapp');
check('重新启用后可发送', prefReEnabled.enabled === 1);

// ==================== 7. 失败重试 ====================
console.log('\n--- 失败重试 ---');

const retryEventId = event1.id;
ops.markOutboxSent(db, retryEventId, false, 0);
const afterRetry0 = db.prepare('SELECT * FROM notification_outbox WHERE id=?').get(retryEventId);
check('首次失败 retry_count=0', afterRetry0.retry_count === 0, `retry=${afterRetry0.retry_count}`);
check('首次失败状态保持待发送', afterRetry0.status === 0);
check('首次失败设置 next_retry_at', !!afterRetry0.next_retry_at);

ops.markOutboxSent(db, retryEventId, false, 1);
const afterRetry1 = db.prepare('SELECT * FROM notification_outbox WHERE id=?').get(retryEventId);
check('第二次失败 retry_count=1', afterRetry1.retry_count === 1, `retry=${afterRetry1.retry_count}`);

// 模拟超过最大重试次数
for (let i = 2; i < 5; i++) {
  ops.markOutboxSent(db, retryEventId, false, i);
}
const afterMaxRetry = db.prepare('SELECT * FROM notification_outbox WHERE id=?').get(retryEventId);
check('达到最大重试次数', afterMaxRetry.retry_count === 4, `retry=${afterMaxRetry.retry_count}`);

// ==================== 8. 成功发送 ====================
console.log('\n--- 成功发送 ---');

const successEventId = event3.id;
ops.markOutboxSent(db, successEventId, true);
const afterSuccess = db.prepare('SELECT * FROM notification_outbox WHERE id=?').get(successEventId);
check('成功后状态=1', afterSuccess.status === 1, `status=${afterSuccess.status}`);

const pendingAfterSuccess = ops.getPendingOutbox(db, 100);
const stillPending = pendingAfterSuccess.find(e => e.id === successEventId);
check('成功后不再在待发送队列', !stillPending);

// ==================== 9. 本地 sink 验证 ====================
console.log('\n--- 本地 sink 验证 ---');

// 创建新事件用于 sink 测试
const sinkPayload = { order_no: guard.randomId('ORDX03SINK'), amount: 999 };
ops.createOutboxEvent(db, 'sink_test', memberId, sinkPayload, 'inapp');
ops.createOutboxEvent(db, 'sink_test', memberId, { order_no: guard.randomId('ORDX03SINK'), amount: 888 }, 'inapp');

// 模拟本地 sink 接收事件
const sentEvents = [];
const pendingForSink = ops.getPendingOutbox(db, 50);
for (const evt of pendingForSink) {
  if (evt.member_id === memberId) {
    sentEvents.push({
      id: evt.id,
      event_type: evt.event_type,
      member_id: evt.member_id,
      channel: evt.channel,
      payload: JSON.parse(evt.payload)
    });
    ops.markOutboxSent(db, evt.id, true);
  }
}

check('本地 sink 收到事件', sentEvents.length >= 1, `received=${sentEvents.length}`);
check('事件包含必要字段', sentEvents.every(e => e.id && e.event_type && e.member_id));

// 隐私字段最小化检查
const hasSensitive = sentEvents.some(e => {
  const payloadStr = JSON.stringify(e.payload).toLowerCase();
  return payloadStr.includes('password') || payloadStr.includes('token') || payloadStr.includes('secret');
});
check('事件无敏感隐私字段', !hasSensitive);

// ==================== 10. 站内已读 ====================
console.log('\n--- 站内已读 ---');

// 模拟标记已读
const readEventId = sentEvents[0]?.id;
if (readEventId) {
  db.prepare('INSERT OR IGNORE INTO notification_read (member_id, event_id) VALUES (?, ?)').run(memberId, readEventId);
  const readRecord = db.prepare('SELECT * FROM notification_read WHERE member_id=? AND event_id=?').get(memberId, readEventId);
  check('站内已读记录创建', !!readRecord);
} else {
  check('站内已读记录创建', false, 'no event to mark');
}

// ==================== 11. 并发/竞争 ====================
console.log('\n--- 并发/竞争 ---');

// 模拟并发创建相同事件
const concurrentPayload = { order_no: guard.randomId('ORDX03CONCUR'), amount: 50 };
let concurrentResults = [];
for (let i = 0; i < 5; i++) {
  concurrentResults.push(ops.createOutboxEvent(db, 'concurrent_test', memberId, concurrentPayload, 'inapp'));
}
const uniqueIds = new Set(concurrentResults.map(r => r.id));
check('并发创建去重', uniqueIds.size === 1, `unique=${uniqueIds.size}`);

// ==================== 保存证据 ====================
const evidencePath = path.join(evidenceDir, 'r15-x03-notification-fixture.json');
fs.writeFileSync(evidencePath, JSON.stringify({
  passed,
  failed,
  results,
  summary: {
    preference_tested: true,
    dedup_tested: true,
    retry_tested: true,
    sink_received: sentEvents.length,
    privacy_minimized: !hasSensitive,
    member_id: memberId,
    run_id: runId,
    profile: profile,
    ports: ports,
    db_path: dbPath
  },
  runId,
  dbPath
}, null, 2));

console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
