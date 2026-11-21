const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P1-05 C 批验证：状态机修复
 *
 * R6-P1-05: 显式配置 DB_PATH 和 TEST_API_URL，拒绝主库
 *
 * 验证：
 * 1. 已收货（status=4）不可兑换
 * 2. 已兑换（status=1）不可重复兑换
 * 3. advanced_exchange_coupon 真实产券
 * 4. redraw_prize 真实重抽（非原奖品）
 * 5. apply_deliver 状态检查
 * 6. confirm_deliver 状态检查
 * 7. prize_give 状态检查
 * 8. 并发/幂等测试
 *
 * 用法：
 *   DB_PATH=<隔离库> TEST_API_URL=<API地址> node scripts/verify-r5-c-batch.js
 */
const http = require('http');
const Database = require('better-sqlite3');
const path = require('path');
const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
assertNotMainDb(DB_PATH);

// R7: 验证库身份
const RUN_ID = r13TestContext.runId;
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function login(mobile, password) {
  const res = await request('POST', '/api/login/account_login', { account: mobile, password });
  return res.body?.data?.token;
}

function getDB() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  return db;
}

async function main() {
  console.log('=== R5-P1-05 C 批验证：状态机修复 ===\n');

  const db = getDB();
  let passCount = 0;
  let failCount = 0;

  // 登录（使用测试用户 13800138001）
  const token = await login('18800000001', 'test123456');
  if (!token) {
    console.log('❌ 登录失败，终止测试');
    return;
  }
  console.log('✅ 登录成功\n');

  // 清理测试数据
  console.log('0. 清理测试数据');
  db.prepare("DELETE FROM prize_give_log WHERE prize_id IN (SELECT id FROM prize_record WHERE order_no LIKE 'TEST%')").run();
  db.prepare("DELETE FROM prize_record WHERE order_no LIKE 'TEST%'").run();
  console.log('   ✅ 测试数据已清理\n');

  // 创建一个测试奖品记录（status=0）
  console.log('1. 创建测试奖品');
  const testOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 1, 92, 1, '测试奖品', '', 'N', 1000, 0)
  `).run(testOrderNo);
  const testPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  console.log(`   ✅ 测试奖品 ID: ${testPrizeId}\n`);

  // 1. 测试 prize_exchange 正常兑换
  console.log('2. prize_exchange 正常兑换');
  const exchangeRes = await request('POST', '/api/order/prize_exchange', { prize_id: testPrizeId }, token);
  const exchangeOk = exchangeRes.body?.code === 200 && exchangeRes.body?.data?.exchange_integral > 0;
  console.log(`   ${exchangeOk ? '✅' : '❌'} 兑换结果: code=${exchangeRes.body?.code}, integral=${exchangeRes.body?.data?.exchange_integral}`);
  if (exchangeOk) passCount++; else failCount++;

  // 2. 测试重复兑换（应失败）
  console.log('\n3. 重复兑换（应失败）');
  const reExchangeRes = await request('POST', '/api/order/prize_exchange', { prize_id: testPrizeId }, token);
  const reExchangeOk = reExchangeRes.body?.code === 400;
  console.log(`   ${reExchangeOk ? '✅' : '❌'} 重复兑换: code=${reExchangeRes.body?.code}, msg=${reExchangeRes.body?.msg}`);
  if (reExchangeOk) passCount++; else failCount++;

  // 3. 创建已收货奖品（status=4）
  console.log('\n4. 创建已收货奖品');
  const receivedOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 1, 92, 2, '已收货奖品', '', 'N', 1000, 4)
  `).run(receivedOrderNo);
  const receivedPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  console.log(`   ✅ 已收货奖品 ID: ${receivedPrizeId}\n`);

  // 4. 测试已收货不可兑换
  console.log('5. 已收货不可兑换');
  const receivedExchangeRes = await request('POST', '/api/order/prize_exchange', { prize_id: receivedPrizeId }, token);
  const receivedExchangeOk = receivedExchangeRes.body?.code === 400;
  console.log(`   ${receivedExchangeOk ? '✅' : '❌'} 已收货兑换: code=${receivedExchangeRes.body?.code}, msg=${receivedExchangeRes.body?.msg}`);
  if (receivedExchangeOk) passCount++; else failCount++;

  // 5. 测试 advanced_exchange_coupon 真实产券
  console.log('\n6. advanced_exchange_coupon 真实产券');
  // 先创建一个新奖品
  const couponOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 1, 92, 3, '券兑换奖品', '', 'N', 1000, 0)
  `).run(couponOrderNo);
  const couponPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  
  // 检查是否有可用优惠券模板
  const couponTemplate = db.prepare('SELECT * FROM coupon_template WHERE status = 1 ORDER BY id LIMIT 1').get();
  if (couponTemplate) {
    const beforeCouponCount = db.prepare('SELECT COUNT(*) as c FROM member_coupon WHERE member_id = 1').get().c;
    const couponRes = await request('POST', '/api/prize_record/advanced_exchange_coupon', { prize_id: couponPrizeId }, token);
    const afterCouponCount = db.prepare('SELECT COUNT(*) as c FROM member_coupon WHERE member_id = 1').get().c;
    const couponOk = couponRes.body?.code === 200 && afterCouponCount > beforeCouponCount;
    console.log(`   ${couponOk ? '✅' : '❌'} 券兑换: code=${couponRes.body?.code}, 券数量变化: ${beforeCouponCount} -> ${afterCouponCount}`);
    if (couponOk) passCount++; else failCount++;
  } else {
    console.log('   ⚠️ 无可用优惠券模板，跳过');
  }

  // 6. 测试 redraw_prize 真实重抽
  console.log('\n7. redraw_prize 真实重抽');
  const redrawOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 1, 92, 4, '重抽前奖品', '', 'N', 1000, 0)
  `).run(redrawOrderNo);
  const redrawPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  
  const redrawRes = await request('POST', '/api/prize_record/redraw_prize', { prize_id: redrawPrizeId }, token);
  const redrawOk = redrawRes.body?.code === 200 && redrawRes.body?.data?.new_goods_id !== 4;
  console.log(`   ${redrawOk ? '✅' : '❌'} 重抽: code=${redrawRes.body?.code}, 新商品ID=${redrawRes.body?.data?.new_goods_id}`);
  if (redrawOk) {
    const updatedPrize = db.prepare('SELECT * FROM prize_record WHERE id = ?').get(redrawPrizeId);
    console.log(`   ✅ 数据库已更新: goods_id=${updatedPrize.goods_id}, goods_name=${updatedPrize.goods_name}`);
    passCount++;
  } else {
    failCount++;
  }

  // 7. 测试 apply_deliver 状态检查
  console.log('\n8. apply_deliver 状态检查');
  // 尝试对已兑换奖品发货（应失败）
  const deliverRes = await request('POST', '/api/order/apply_deliver', { prize_id: testPrizeId, address_id: 1 }, token);
  const deliverOk = deliverRes.body?.code === 400;
  console.log(`   ${deliverOk ? '✅' : '❌'} 已兑换发货: code=${deliverRes.body?.code}, msg=${deliverRes.body?.msg}`);
  if (deliverOk) passCount++; else failCount++;

  // 8. 测试 confirm_deliver 状态检查
  console.log('\n9. confirm_deliver 状态检查');
  // 尝试对未发货奖品确认收货（应失败）
  const confirmRes = await request('POST', '/api/order/confirm_deliver', { prize_id: redrawPrizeId }, token);
  const confirmOk = confirmRes.body?.code === 400;
  console.log(`   ${confirmOk ? '✅' : '❌'} 未发货确认: code=${confirmRes.body?.code}, msg=${confirmRes.body?.msg}`);
  if (confirmOk) passCount++; else failCount++;

  // 9. 测试 prize_give 状态检查
  console.log('\n10. prize_give 状态检查');
  // 尝试转赠已兑换奖品（应失败）
  const giveRes = await request('POST', '/api/order/prize_give', { prize_id: testPrizeId, to_uid: 4, note: 'test' }, token);
  const giveOk = giveRes.body?.code === 400;
  console.log(`   ${giveOk ? '✅' : '❌'} 已兑换转赠: code=${giveRes.body?.code}, msg=${giveRes.body?.msg}`);
  if (giveOk) passCount++; else failCount++;

  // 10. 并发测试：同时兑换同一奖品
  console.log('\n11. 并发测试：同时兑换同一奖品');
  const concurrentOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 1, 92, 5, '并发测试奖品', '', 'N', 1000, 0)
  `).run(concurrentOrderNo);
  const concurrentPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  
  const [res1, res2] = await Promise.all([
    request('POST', '/api/order/prize_exchange', { prize_id: concurrentPrizeId }, token),
    request('POST', '/api/order/prize_exchange', { prize_id: concurrentPrizeId }, token),
  ]);
  
  const successCount = [res1, res2].filter(r => r.body?.code === 200).length;
  const concurrentOk = successCount === 1;
  console.log(`   ${concurrentOk ? '✅' : '❌'} 并发兑换: 成功数=${successCount} (期望1)`);
  if (concurrentOk) passCount++; else failCount++;

  // 清理测试数据
  console.log('\n12. 清理测试数据');
  db.prepare("DELETE FROM prize_give_log WHERE prize_id IN (SELECT id FROM prize_record WHERE order_no LIKE 'TEST%')").run();
  db.prepare("DELETE FROM prize_record WHERE order_no LIKE 'TEST%'").run();
  console.log('   ✅ 测试数据已清理');

  db.close();

  console.log(`\n=== 验证完成: ${passCount} PASS / ${failCount} FAIL ===`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch(console.error);
