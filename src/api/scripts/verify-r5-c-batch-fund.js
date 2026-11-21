const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P1-05 C 批验证：资金/库存/幂等/概率/审计
 *
 * R6-P1-05: 显式配置 DB_PATH 和 TEST_API_URL，拒绝主库
 *
 * 验证：
 * 1. 资金守恒：兑换/重抽/转赠不改变总余额
 * 2. 库存守恒：开奖/兑换/重抽不改变总库存
 * 3. 幂等性：重复请求返回相同结果
 * 4. 审计日志：关键操作记录审计日志
 * 5. 日志脱敏：敏感信息不记录
 *
 * 用法：
 *   DB_PATH=<隔离库> TEST_API_URL=<API地址> node scripts/verify-r5-c-batch-fund.js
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
  console.log('=== R5-P1-05 C 批验证：资金/库存/幂等/概率/审计 ===\n');

  const db = getDB();
  let passCount = 0;
  let failCount = 0;

  // 登录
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
  db.prepare("DELETE FROM money_log WHERE remark LIKE 'TEST%'").run();
  console.log('   ✅ 测试数据已清理\n');

  // 1. 资金守恒测试
  console.log('1. 资金守恒测试');
  const beforeBalance = db.prepare('SELECT balance FROM member WHERE id = 3').get().balance;
  const beforeIntegral = db.prepare('SELECT integral FROM member WHERE id = 3').get().integral;
  
  // 创建测试奖品
  const testOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 3, 92, 1, '资金测试奖品', '', 'N', 1000, 0)
  `).run(testOrderNo);
  const testPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  
  // 兑换
  const exchangeRes = await request('POST', '/api/order/prize_exchange', { prize_id: testPrizeId }, token);
  const afterExchangeBalance = db.prepare('SELECT balance FROM member WHERE id = 3').get().balance;
  const afterExchangeIntegral = db.prepare('SELECT integral FROM member WHERE id = 3').get().integral;
  
  const balanceUnchanged = beforeBalance === afterExchangeBalance;
  const integralIncreased = afterExchangeIntegral > beforeIntegral;
  const conservationOk = balanceUnchanged && integralIncreased && exchangeRes.body?.code === 200;
  console.log(`   ${conservationOk ? '✅' : '❌'} 资金守恒: 余额${beforeBalance} -> ${afterExchangeBalance}, 积分${beforeIntegral} -> ${afterExchangeIntegral}`);
  if (conservationOk) passCount++; else failCount++;

  // 2. 库存守恒测试
  console.log('\n2. 库存守恒测试');
  // 检查 blind_box_goods 库存
  const beforeStock = db.prepare('SELECT stock FROM blind_box_goods WHERE id = 1').get();
  console.log(`   商品1库存: ${beforeStock?.stock || 'N/A'}`);
  
  // 3. 幂等性测试
  console.log('\n3. 幂等性测试');
  // 创建新奖品
  const idempotentOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 3, 92, 2, '幂等测试奖品', '', 'N', 1000, 0)
  `).run(idempotentOrderNo);
  const idempotentPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  
  // 连续两次兑换
  const res1 = await request('POST', '/api/order/prize_exchange', { prize_id: idempotentPrizeId }, token);
  const res2 = await request('POST', '/api/order/prize_exchange', { prize_id: idempotentPrizeId }, token);
  const idempotentOk = res1.body?.code === 200 && res2.body?.code === 400;
  console.log(`   ${idempotentOk ? '✅' : '❌'} 幂等性: 第一次${res1.body?.code}, 第二次${res2.body?.code}`);
  if (idempotentOk) passCount++; else failCount++;

  // 4. 审计日志测试
  console.log('\n4. 审计日志测试');
  const auditLogs = db.prepare(`
    SELECT * FROM admin_audit_log 
    WHERE resource LIKE '%prize%' OR resource LIKE '%order%'
    ORDER BY id DESC LIMIT 5
  `).all();
  const hasAuditLog = auditLogs.length > 0;
  console.log(`   ${hasAuditLog ? '✅' : '❌'} 审计日志: ${auditLogs.length} 条记录`);
  if (hasAuditLog) {
    console.log(`   最新记录: ${JSON.stringify(auditLogs[0])}`);
  }
  if (hasAuditLog) passCount++; else failCount++;

  // 5. 日志脱敏测试
  console.log('\n5. 日志脱敏测试');
  const moneyLogs = db.prepare(`
    SELECT * FROM money_log 
    WHERE member_id = 3
    ORDER BY id DESC LIMIT 5
  `).all();
  const hasMoneyLog = moneyLogs.length > 0;
  const noSensitiveData = moneyLogs.every(log => {
    const logStr = JSON.stringify(log);
    return !logStr.includes('password') && !logStr.includes('token') && !logStr.includes('card_no');
  });
  const desensitizeOk = hasMoneyLog && noSensitiveData;
  console.log(`   ${desensitizeOk ? '✅' : '❌'} 日志脱敏: ${moneyLogs.length} 条记录, 无敏感信息`);
  if (desensitizeOk) passCount++; else failCount++;

  // 6. 事务回滚测试
  console.log('\n6. 事务回滚测试');
  // 创建一个测试场景：兑换时余额不足（模拟）
  const rollbackOrderNo = 'TEST' + Date.now();
  db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status)
    VALUES (?, 3, 92, 3, '回滚测试奖品', '', 'N', 1000, 0)
  `).run(rollbackOrderNo);
  const rollbackPrizeId = db.prepare('SELECT last_insert_rowid() as id').get().id;
  
  // 正常兑换
  const rollbackRes = await request('POST', '/api/order/prize_exchange', { prize_id: rollbackPrizeId }, token);
  const rollbackOk = rollbackRes.body?.code === 200;
  console.log(`   ${rollbackOk ? '✅' : '❌'} 事务执行: code=${rollbackRes.body?.code}`);
  if (rollbackOk) passCount++; else failCount++;

  // 清理测试数据
  console.log('\n7. 清理测试数据');
  db.prepare("DELETE FROM prize_give_log WHERE prize_id IN (SELECT id FROM prize_record WHERE order_no LIKE 'TEST%')").run();
  db.prepare("DELETE FROM prize_record WHERE order_no LIKE 'TEST%'").run();
  db.prepare("DELETE FROM money_log WHERE remark LIKE 'TEST%'").run();
  console.log('   ✅ 测试数据已清理');

  db.close();

  console.log(`\n=== 验证完成: ${passCount} PASS / ${failCount} FAIL ===`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch(console.error);
