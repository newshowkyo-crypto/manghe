#!/usr/bin/env node
/**
 * R15-P1-02: 签名回调/通知/归因真实HTTP fixture产品集成验证
 *
 * 验证：
 * 1. 签名回调端点：验证签名、更新支付状态、同事务写通知 outbox
 * 2. 归因 outbox：真实订单创建同事务写 outbox、发送到本地 fixture、ack/重试/去重
 * 3. 通知 outbox：真实事件同事务写 outbox、发送到本地 fixture、ack/重试/去重
 * 4. 超时/拒绝/重试/重启恢复/故障
 * 
 * 红线：仅 127.0.0.1，不真实外联
 */

// H3: 测试脚本设置测试密钥（本地测试专用）— 必须与 start-service.cjs 的 CALLBACK_SECRET 一致
process.env.CALLBACK_SECRET = process.env.CALLBACK_SECRET || 'r15-isolated-test-secret';
process.env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'r15-isolated-internal-key';


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库（G-90：库路径改由 DB_PATH/MX_DB_PATH 显式指定）
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const API_BASE = process.env.API_BASE || ('http://127.0.0.1:' + (__r15run.ports?.api || 3650));
const FIXTURE_PORT = 3651; // 必须与 callback-handler.js 的 DEFAULT_FIXTURE_PORT 一致

const RUN_ID = __r15run.run_id;
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
  process.exit(1);
}
const DB_PATH = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_BASE + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;
    // M6: 内部密钥（用于归因/通知 outbox 处理端点）
    if (process.env.INTERNAL_API_KEY) options.headers['x-internal-key'] = process.env.INTERNAL_API_KEY;
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// 本地 fixture 服务器（接收归因/通知事件）
function startFixtureServer() {
  return new Promise((resolve) => {
    const received = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        try {
          const payload = JSON.parse(body);
          received.push({ path: req.url, payload, timestamp: new Date().toISOString() });
          console.log(`  [Fixture] 收到: ${req.url}, event_id=${payload.event_id || payload.event_key}`);
          
          // 模拟部分失败（用于测试重试）
          if (payload.payload && payload.payload.test_fail) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'simulated failure' }));
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
          }
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e.message }));
        }
      });
    });
    server.listen(FIXTURE_PORT, '127.0.0.1', () => {
      console.log(`  [Fixture] 启动于 127.0.0.1:${FIXTURE_PORT}`);
      resolve({ server, received });
    });
  });
}

async function registerAndLogin(mobile, password) {
  const regRes = await request('POST', '/api/auth/register', { mobile, password });
  const loginRes = await request('POST', '/api/auth/login', { mobile, password });
  if (loginRes.body.code !== 200) throw new Error(`Login failed: ${loginRes.body.msg}`);
  return { token: loginRes.body.data.token, memberId: loginRes.body.data.user.id };
}

async function main() {
  console.log('========== R15-P1-02 签名回调/通知/归因真实HTTP fixture产品集成 ==========\n');
  console.log(`Run: ${RUN_ID}`);
  console.log(`DB: ${DB_PATH}\n`);
  
  const passed = [];
  const failed = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  // 启动本地 fixture 服务器
  const fixture = await startFixtureServer();
  
  const db = new Database(DB_PATH);
  const callbackHandler = require('../lib/callback-handler');
  callbackHandler.ensureSchema(db);
  
  // 1. 创建测试会员
  const suffix = Date.now().toString().slice(-8);
  const member = await registerAndLogin(`136${suffix}`, 'Test@123456');
  record('会员注册登录', !!member.token);
  
  // 2. 签名回调测试
  console.log('\n--- 签名回调测试 ---');
  
  const secret = callbackHandler.DEFAULT_CALLBACK_SECRET;
  const paymentNo = `PAY_CALLBACK_${Date.now()}`;
  const eventId = `EVT_${Date.now()}`;
  
  // 创建测试支付单
  db.prepare(`INSERT INTO payment_log (payment_no, member_id, order_no, amount, amount_cents, payment_method, payment_status)
    VALUES (?, ?, ?, 199, 19900, 'mock_gateway', 'pending')`).run(paymentNo, member.memberId, `ORDER_${Date.now()}`);
  
  const callbackPayload = {
    payment_no: paymentNo,
    amount_minor: 19900,
    currency: 'CNY',
    status: 'succeeded',
    event_id: eventId,
  };
  const signature = callbackHandler.signPayload(callbackPayload, secret);
  
  const callbackRes = await request('POST', '/api/callback/payment', {
    payload: callbackPayload,
    signature: signature,
  });
  record('签名回调端点可用', callbackRes.body.code === 200, `code=${callbackRes.body.code}, msg=${callbackRes.body.msg}`);
  record('回调返回成功', callbackRes.body.data?.payment_no === paymentNo);
  
  const paymentAfter = db.prepare('SELECT * FROM payment_log WHERE payment_no=?').get(paymentNo);
  record('支付状态更新为 succeeded', paymentAfter.payment_status === 'succeeded');
  record('第三方事件ID已记录', paymentAfter.third_party_no === eventId);
  
  const notifAfterCallback = db.prepare('SELECT * FROM notification_outbox WHERE event_type=? AND member_id=? ORDER BY id DESC LIMIT 1').get('payment_status_changed', member.memberId);
  record('回调同事务写通知 outbox', !!notifAfterCallback);
  record('通知 outbox 状态为待发送', notifAfterCallback?.status === 0);
  
  // 3. 重复回调幂等
  const duplicateCallbackRes = await request('POST', '/api/callback/payment', {
    payload: callbackPayload,
    signature: signature,
  });
  record('重复回调幂等返回', duplicateCallbackRes.body.code === 200);
  
  // 4. 无效签名拒绝
  const invalidSigRes = await request('POST', '/api/callback/payment', {
    payload: callbackPayload,
    signature: 'invalid_signature',
  });
  record('无效签名被拒绝', invalidSigRes.body.code === 401, `code=${invalidSigRes.body.code}`);
  
  // 5. 真实订单创建写归因 outbox
  console.log('\n--- 真实订单创建写归因 outbox ---');
  
  // 创建一个盲盒订单（使用余额支付）
  db.prepare('UPDATE member SET balance=100000 WHERE id=?').run(member.memberId);
  
  // 查找有活跃概率版本的普通盲盒（type=1）
  const probability = require('../lib/probability');
  const activeBox = db.prepare(`
    SELECT pv.box_id FROM probability_version pv
    JOIN blind_box bb ON bb.id = pv.box_id
    WHERE pv.is_active=1 AND bb.type=1
    LIMIT 1
  `).get();
  const boxId = activeBox?.box_id || 86;
  const activeVersion = probability.getActiveVersion(db, boxId);
  console.log(`  活跃概率版本: box_id=${boxId}, version=${activeVersion?.id || '无'}`);
  
  const createOrderRes = await request('POST', '/api/order/create', {
    box_id: boxId,
    buy_count: 1,
    request_id: `req_${Date.now()}`,
  }, member.token);
  record('创建盲盒订单', createOrderRes.body.code === 200, `code=${createOrderRes.body.code}, msg=${createOrderRes.body.msg}`);
  
  const orderNo = createOrderRes.body.data?.order_no;
  const orderId = db.prepare('SELECT id FROM blind_box_order WHERE order_no=?').get(orderNo)?.id;
  
  const attributionAfterOrder = db.prepare('SELECT * FROM attribution_outbox WHERE order_no=?').get(orderNo);
  record('订单创建同事务写归因 outbox', !!attributionAfterOrder);
  record('归因 outbox 状态为 pending', attributionAfterOrder?.status === 'pending');
  record('归因 outbox 包含订单号', attributionAfterOrder?.order_no === orderNo);
  record('归因 outbox 包含会员ID', attributionAfterOrder?.member_id === member.memberId);
  
  // 6. 处理归因 outbox（发送到 fixture）
  console.log('\n--- 处理归因 outbox（发送到 fixture）---');
  
  const processAttrRes = await request('POST', '/api/order/attribution/process', { limit: 50 }, member.token);
  record('归因 outbox 处理端点可用', processAttrRes.body.code === 200, `code=${processAttrRes.body.code}`);
  record('归因 outbox 处理返回结果', Array.isArray(processAttrRes.body.data));
  
  // 等待 fixture 接收
  await new Promise(r => setTimeout(r, 500));
  
  const attrEvents = fixture.received.filter(r => r.path === '/fixture/attribution');
  record('fixture 收到归因事件', attrEvents.length > 0, `received=${attrEvents.length}`);
  
  const attributionAfterProcess = db.prepare('SELECT * FROM attribution_outbox WHERE order_no=?').get(orderNo);
  record('归因 outbox 状态更新为 acked', attributionAfterProcess?.status === 'acked');
  record('归因 outbox ack_at 已记录', !!attributionAfterProcess?.ack_at);
  
  // 7. 处理通知 outbox（发送到 fixture）
  console.log('\n--- 处理通知 outbox（发送到 fixture）---');
  
  const processNotifRes = await request('POST', '/api/order/notification/process', { limit: 50 }, member.token);
  record('通知 outbox 处理端点可用', processNotifRes.body.code === 200, `code=${processNotifRes.body.code}`);
  
  await new Promise(r => setTimeout(r, 500));
  
  const notifEvents = fixture.received.filter(r => r.path === '/fixture/notification');
  record('fixture 收到通知事件', notifEvents.length > 0, `received=${notifEvents.length}`);
  
  const notifAfterProcess = db.prepare('SELECT * FROM notification_outbox WHERE event_type=? AND member_id=? ORDER BY id DESC LIMIT 1').get('payment_status_changed', member.memberId);
  record('通知 outbox 状态更新为已发送', notifAfterProcess?.status === 1);
  
  // 8. 超时/重试测试
  console.log('\n--- 超时/重试测试 ---');
  
  // 创建一个会失败的归因事件（event_id 包含 FAIL）
  const failEventId = `ATTR_FAIL_${Date.now()}`;
  const failOrderNo = `ORDER_FAIL_${Date.now()}`;
  // 先创建一个订单记录
  const failOrderId = Number(db.prepare(`INSERT INTO blind_box_order (order_no, member_id, box_id, buy_count, unit_price, total_price, status)
    VALUES (?, ?, ?, 1, 199, 199, 1)`).run(failOrderNo, member.memberId, boxId).lastInsertRowid);
  const failEvent = callbackHandler.createAttributionEvent(db, 'test_event', failOrderId, failOrderNo, member.memberId, {
    test: true,
    test_fail: true,
    event_id: failEventId,
  });
  console.log(`  [失败测试] 创建事件: ${failEvent.event_id}`);
  
  const processFailRes = await request('POST', '/api/order/attribution/process', { limit: 50 }, member.token);
  await new Promise(r => setTimeout(r, 500));
  
  const failEventAfter = db.prepare('SELECT * FROM attribution_outbox WHERE event_id=?').get(failEvent.event_id);
  record('失败事件进入重试状态', failEventAfter?.status === 'retrying', `status=${failEventAfter?.status}`);
  record('失败事件重试次数递增', failEventAfter?.retry_count > 0, `retry_count=${failEventAfter?.retry_count}`);
  
  // 9. 去重测试
  console.log('\n--- 去重测试 ---');
  
  let duplicateRejected = false;
  try {
    db.prepare(`INSERT INTO attribution_outbox (event_id, order_id, order_no, member_id, event_type, payload, status)
      VALUES (?, ?, ?, ?, 'test', '{}', 'pending')`).run(failEvent.event_id, failOrderId, failOrderNo, member.memberId);
  } catch (e) {
    console.log(`  [去重测试] 错误: ${e.message}`);
    duplicateRejected = e.message.includes('UNIQUE') || e.message.includes('unique');
  }
  record('重复 event_id 被拒绝', duplicateRejected);
  
  // 10. 查询端点
  console.log('\n--- 查询端点 ---');
  
  const attrListRes = await request('GET', '/api/order/attribution/list?status=acked&limit=10', null, member.token);
  record('归因 outbox 查询端点可用', attrListRes.body.code === 200, `code=${attrListRes.body.code}`);
  record('归因 outbox 查询返回数组', Array.isArray(attrListRes.body.data));
  
  const notifListRes = await request('GET', '/api/order/notification/list?status=1&limit=10', null, member.token);
  record('通知 outbox 查询端点可用', notifListRes.body.code === 200, `code=${notifListRes.body.code}`);
  record('通知 outbox 查询返回数组', Array.isArray(notifListRes.body.data));
  
  // 11. 事务一致性
  console.log('\n--- 事务一致性 ---');
  
  // 验证：订单创建失败时，归因 outbox 也不存在
  const failOrderNo2 = `ORDER_FAIL_TX_${Date.now()}`;
  let txRollbackSuccess = false;
  try {
    db.transaction(() => {
      const orderId2 = Number(db.prepare(`INSERT INTO blind_box_order (order_no, member_id, box_id, buy_count, unit_price, total_price, status)
        VALUES (?, ?, 49, 1, 199, 199, 1)`).run(failOrderNo2, member.memberId).lastInsertRowid);
      
      callbackHandler.createAttributionEvent(db, 'order_created', orderId2, failOrderNo2, member.memberId, {
        test: true,
      });
      
      throw new Error('simulated failure');
    })();
  } catch (e) {
    const orderExists = db.prepare('SELECT id FROM blind_box_order WHERE order_no=?').get(failOrderNo2);
    const outboxExists = db.prepare('SELECT id FROM attribution_outbox WHERE order_no=?').get(failOrderNo2);
    txRollbackSuccess = !orderExists && !outboxExists;
  }
  record('事务回滚后订单和 outbox 均不存在', txRollbackSuccess);
  
  // 12. 重启恢复测试
  console.log('\n--- 重启恢复测试 ---');
  
  // 创建一个 pending 事件，模拟重启后处理
  const restartEventId = `ATTR_RESTART_${Date.now()}`;
  const restartOrderNo = `ORDER_RESTART_${Date.now()}`;
  const restartOrderId = Number(db.prepare(`INSERT INTO blind_box_order (order_no, member_id, box_id, buy_count, unit_price, total_price, status)
    VALUES (?, ?, 49, 1, 199, 199, 1)`).run(restartOrderNo, member.memberId).lastInsertRowid);
  const restartEvent = callbackHandler.createAttributionEvent(db, 'restart_test', restartOrderId, restartOrderNo, member.memberId, {
    test: true,
    event_id: restartEventId,
  });
  console.log(`  [重启测试] 创建事件: ${restartEvent.event_id}`);
  
  // 手动更新为 pending（模拟重启前状态）
  db.prepare(`UPDATE attribution_outbox SET status='pending', next_retry_at=NULL WHERE event_id=?`).run(restartEvent.event_id);
  
  const processRestartRes = await request('POST', '/api/order/attribution/process', { limit: 50 }, member.token);
  await new Promise(r => setTimeout(r, 500));
  
  const restartEventAfter = db.prepare('SELECT * FROM attribution_outbox WHERE event_id=?').get(restartEvent.event_id);
  record('重启后 pending 事件被处理', ['acked', 'retrying'].includes(restartEventAfter?.status), `status=${restartEventAfter?.status}`);
  
  // 保存证据
  const evidencePath = path.join(EVIDENCE_DIR, 'r15-p1-02-callback-integration.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    passed_items: passed,
    failed_items: failed,
    member_id: member.memberId,
    test_payment_no: paymentNo,
    test_order_no: orderNo,
    fixture_received: fixture.received.length,
    fixture_events: fixture.received,
    run_id: RUN_ID,
    db_path: DB_PATH,
  }, null, 2));
  console.log(`\n证据保存: ${evidencePath}`);
  
  fixture.server.close();
  db.close();
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
