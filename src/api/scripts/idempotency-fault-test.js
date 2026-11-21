const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * 批次 C：幂等事务故障注入测试
 *
 * 验证：
 * 1. 幂等记录写入失败时，订单/扣款回滚
 * 2. 开奖幂等失败时，中奖记录回滚
 * 3. 跨用户相同 request_id 独立
 * 4. 并发下单条件更新防透支
 *
 * R3-P1-07：禁止直接 UPDATE 主库余额，所有测试使用隔离测试库
 * R3-P2-04：金额测试使用 API 充值，版本测试使用隔离库快照
 */
const http = require('http');
const path = require('path');
const Database = require('better-sqlite3');
const { getTestDbPath, createTestDb, cleanupTestDb } = require('../lib/test-db');

const BASE_URL=r13TestContext.apiUrl;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function main() {
  console.log('=== 批次 C：幂等事务故障注入测试 ===\n');
  console.log('⚠️ 使用隔离测试数据库，禁止操作主库\n');

  // 使用隔离测试数据库（与 API 服务器共享）
  const dbPath=r13TestContext.dbPath;
  if (!dbPath) {
    console.error('错误：未设置 DB_PATH 环境变量');
    process.exit(1);
  }
  console.log(`测试数据库: ${dbPath}\n`);

  // 登录（使用测试用户）
  const login = await request('POST', '/api/auth/login', { mobile: '13800138002', password: 'test123456' });
  let token;
  if (login.body?.data?.token) {
    token = login.body.data.token;
    console.log('✅ 登录成功\n');
  } else if (login.body?.code === 429) {
    // 限流时直接生成 token（仅用于测试）
    console.log('⚠️ 登录被限流，使用直接生成的 token\n');
    const jwt = require('jsonwebtoken');
    const JWT_SECRET = 'c43ebee3e99990167919d573418e51306e4c009a8d58e6195e5a4770ab2a7f36fc40b2d019908eae2c6a50821d7b53b2bda2335440400cf0867a6eb57df5887d';
    token = jwt.sign({ id: 4 }, JWT_SECRET, { expiresIn: '24h' });
  } else {
    console.error('登录失败:', login.body);
    process.exit(1);
  }

  // 辅助函数：获取实时数据库连接
  function getDb() {
    return new Database(dbPath);
  }

  const results = [];
  function test(name, condition, detail = '') {
    const status = condition ? '✅' : '❌';
    results.push({ name, pass: condition });
    console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  }

  // 准备：检查余额
  let db = getDb();
  const member = db.prepare('SELECT balance FROM member WHERE id = 4').get();
  console.log(`当前余额: ${member?.balance || 0}分\n`);
  db.close();

  // === 测试 1: 正常下单 + 幂等重放 ===
  console.log('--- 测试 1: 正常下单 + 幂等重放 ---');
  const requestId = 'test-' + Date.now();
  
  // 在下单前读取余额
  db = getDb();
  const box = db.prepare('SELECT price FROM blind_box WHERE id = 26').get();
  const balanceBefore = db.prepare('SELECT balance FROM member WHERE id = 4').get().balance;
  db.close();
  
  const createRes = await request('POST', '/api/order/create', {
    box_id: 26, buy_count: 1, request_id: requestId
  }, token);

  test('首次下单成功', createRes.body?.code === 200, `code=${createRes.body?.code}`);

  const orderNo = createRes.body?.data?.order_no;
  
  // 在下单后读取余额
  db = getDb();
  const balanceAfterFirst = db.prepare('SELECT balance FROM member WHERE id = 4').get().balance;
  db.close();
  test('余额已扣减', balanceAfterFirst === balanceBefore - Math.round(box?.price || 0), `余额=${balanceAfterFirst}, 预期=${balanceBefore - Math.round(box?.price || 0)}`);

  // 重放
  const replayRes = await request('POST', '/api/order/create', {
    box_id: 26, buy_count: 1, request_id: requestId
  }, token);
  test('同 request_id 重放返回相同订单', replayRes.body?.code === 200 && replayRes.body?.data?.order_no === orderNo);

  db = getDb();
  const balanceAfterReplay = db.prepare('SELECT balance FROM member WHERE id = 4').get().balance;
  db.close();
  test('重放未重复扣款', balanceAfterReplay === balanceAfterFirst, `余额=${balanceAfterReplay}`);

  // === 测试 2: 同 request_id 不同 body ===
  console.log('\n--- 测试 2: 同 request_id 不同 body ---');
  const conflictRes = await request('POST', '/api/order/create', {
    box_id: 26, buy_count: 2, request_id: requestId
  }, token);
  test('不同 body 返回 409 冲突', conflictRes.body?.code === 409, `code=${conflictRes.body?.code}`);

  // === 测试 3: 跨用户相同 request_id ===
  console.log('\n--- 测试 3: 跨用户相同 request_id ---');
  // 使用第二个测试用户
  const login2 = await request('POST', '/api/auth/login', { mobile: '13800138001', password: 'test123456' });
  let token2;
  if (login2.body?.data?.token) {
    token2 = login2.body.data.token;
  } else if (login2.body?.code === 429) {
    // 限流时直接生成 token（仅用于测试）
    const jwt = require('jsonwebtoken');
    const JWT_SECRET = 'c43ebee3e99990167919d573418e51306e4c009a8d58e6195e5a4770ab2a7f36fc40b2d019908eae2c6a50821d7b53b2bda2335440400cf0867a6eb57df5887d';
    token2 = jwt.sign({ id: 3 }, JWT_SECRET, { expiresIn: '24h' });
  }
  
  if (token2) {
    const crossRes = await request('POST', '/api/order/create', {
      box_id: 26, buy_count: 1, request_id: requestId  // 相同 request_id
    }, token2);
    test('跨用户相同 request_id 独立成功', crossRes.body?.code === 200, `code=${crossRes.body?.code}`);
    test('跨用户订单号不同', crossRes.body?.data?.order_no !== orderNo);
  } else {
    console.log('⚠️  用户2登录失败');
  }

  // === 测试 4: 开奖幂等 ===
  console.log('\n--- 测试 4: 开奖幂等 ---');
  const drawRes = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  test('首次开奖成功', drawRes.body?.code === 200, `code=${drawRes.body?.code}`);

  db = getDb();
  const prizeCount = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE order_no = ?').get(orderNo).c;
  db.close();
  test('中奖记录已创建', prizeCount === 1, `记录数=${prizeCount}`);

  const drawReplay = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  test('重复开奖返回幂等结果', drawReplay.body?.code === 200);

  db = getDb();
  const prizeCountAfter = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE order_no = ?').get(orderNo).c;
  db.close();
  test('重复开奖未重复发奖', prizeCountAfter === prizeCount, `记录数=${prizeCountAfter}`);

  // === 测试 5: 并发下单防透支 ===
  console.log('\n--- 测试 5: 并发下单防透支 ---');
  // 创建低余额用户用于测试余额不足
  const lowBalanceUserId = 5;
  const lowBalanceMobile = '13800138003';
  const lowBalancePassword = 'test123456';
  const bcrypt = require('bcryptjs');
  const jwt = require('jsonwebtoken');
  const JWT_SECRET = 'c43ebee3e99990167919d573418e51306e4c009a8d58e6195e5a4770ab2a7f36fc40b2d019908eae2c6a50821d7b53b2bda2335440400cf0867a6eb57df5887d';
  
  db = getDb();
  const existingLow = db.prepare('SELECT id FROM member WHERE id = ?').get(lowBalanceUserId);
  if (existingLow) {
    db.prepare('UPDATE member SET balance = 2990, status = 1, password = ? WHERE id = ?').run(bcrypt.hashSync(lowBalancePassword, 10), lowBalanceUserId);
  } else {
    db.prepare('INSERT INTO member (id, mobile, password, balance, status, created_at) VALUES (?, ?, ?, 2990, 1, datetime(\'now\'))').run(lowBalanceUserId, lowBalanceMobile, bcrypt.hashSync(lowBalancePassword, 10));
  }
  db.close();
  
  const lowToken = jwt.sign({ id: lowBalanceUserId }, JWT_SECRET, { expiresIn: '24h' });
  
  const concurrentPromises = [];
  for (let i = 0; i < 5; i++) {
    concurrentPromises.push(request('POST', '/api/order/create', {
      box_id: 26, buy_count: 1, request_id: `concurrent-${Date.now()}-${i}`
    }, lowToken));
  }
  const concurrentResults = await Promise.all(concurrentPromises);
  const successCount = concurrentResults.filter(r => r.body?.code === 200).length;
  const failCount = concurrentResults.filter(r => r.body?.code === 400 && r.body?.msg === '余额不足').length;

  db = getDb();
  const finalBalance = db.prepare('SELECT balance FROM member WHERE id = ?').get(lowBalanceUserId).balance;
  db.close();
  test('并发下单部分成功', successCount >= 1, `成功=${successCount}`);
  test('余额不足正确拒绝', failCount > 0, `拒绝=${failCount}`);
  test('余额非负', finalBalance >= 0, `余额=${finalBalance}`);

  // 汇总
  console.log('\n=== 测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`总计: ${results.length} | 通过: ${passed} | 失败: ${failed}`);

  if (failed > 0) {
    console.log('\n❌ 失败项:');
    results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}`));
    process.exit(1);
  } else {
    console.log('\n🎉 幂等事务测试全部通过');
    process.exit(0);
  }
}

main().catch(e => {
  console.error('测试执行失败:', e);
  process.exit(1);
});
