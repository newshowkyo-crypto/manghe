const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-P1-01 保险柜同ID往返、真实分页>100条验证
 */
const http = require('http');
const Database = require('better-sqlite3');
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
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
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
  console.log('=== R6-P1-01 保险柜与分页验证 ===\n');
  
  const db = getDB();
  
  // 登录
  const token = await login('18800000001', 'test123456');
  if (!token) {
    console.log('FAIL: 登录失败');
    process.exit(1);
  }
  console.log('✅ 登录成功');
  
  // 创建一个测试奖品
  const box = db.prepare(`
    SELECT b.id FROM blind_box b 
    WHERE b.status = 1 AND EXISTS (
      SELECT 1 FROM blind_box_goods g WHERE g.box_id = b.id AND g.status = 1
    ) LIMIT 1
  `).get();
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1 LIMIT 1').get(box.id);
  
  const insertResult = db.prepare(`
    INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status, in_safe_box, created_at, updated_at)
    VALUES ('TEST-SAFEBOX', 1001, ?, ?, ?, ?, ?, ?, 0, 0, datetime('now'), datetime('now'))
  `).run(box.id, goods.id, goods.goods_name, goods.goods_image, goods.goods_level, goods.prize_value);
  const prizeId = insertResult.lastInsertRowid;
  console.log(`创建测试奖品: id=${prizeId}`);
  
  // 测试1: 初始状态 - 不在保险柜
  console.log('\n--- 测试1: 初始状态（不在保险柜）---');
  const res1 = await request('GET', '/api/order/get_prize_record?in_safe_box=0&limit=10', null, token);
  const inSafeBox0 = res1.body?.data?.find(p => p.id === prizeId);
  console.log(`in_safe_box=0 查询: ${inSafeBox0 ? '找到' : '未找到'}`);
  if (inSafeBox0) {
    console.log('✅ 初始状态正确（不在保险柜）');
  } else {
    console.log('❌ 初始状态错误');
  }
  
  // 测试2: 放入保险柜
  console.log('\n--- 测试2: 放入保险柜 ---');
  const res2 = await request('POST', '/api/order/prize_safe_box', { prize_id: prizeId, in_safe_box: 1 }, token);
  console.log(`放入保险柜: code=${res2.body?.code}, msg=${res2.body?.msg}`);
  if (res2.body?.code === 200) {
    console.log('✅ 放入保险柜成功');
  } else {
    console.log('❌ 放入保险柜失败');
  }
  
  // 测试3: 验证保险柜中能看到
  console.log('\n--- 测试3: 验证保险柜中能看到 ---');
  const res3 = await request('GET', '/api/order/get_prize_record?in_safe_box=1&limit=10', null, token);
  const inSafeBox1 = res3.body?.data?.find(p => p.id === prizeId);
  console.log(`in_safe_box=1 查询: ${inSafeBox1 ? '找到' : '未找到'}`);
  if (inSafeBox1) {
    console.log('✅ 保险柜中能看到同ID奖品');
  } else {
    console.log('❌ 保险柜中看不到同ID奖品');
  }
  
  // 测试4: 验证不在库奖品中
  console.log('\n--- 测试4: 验证不在库奖品中 ---');
  const res4 = await request('GET', '/api/order/get_prize_record?in_safe_box=0&limit=10', null, token);
  const notInSafeBox0 = res4.body?.data?.find(p => p.id === prizeId);
  console.log(`in_safe_box=0 查询: ${notInSafeBox0 ? '找到' : '未找到'}`);
  if (!notInSafeBox0) {
    console.log('✅ 库奖品中看不到保险柜奖品');
  } else {
    console.log('❌ 库奖品中仍能看到保险柜奖品');
  }
  
  // 测试5: 移出保险柜
  console.log('\n--- 测试5: 移出保险柜 ---');
  const res5 = await request('POST', '/api/order/prize_safe_box', { prize_id: prizeId, in_safe_box: 0 }, token);
  console.log(`移出保险柜: code=${res5.body?.code}, msg=${res5.body?.msg}`);
  if (res5.body?.code === 200) {
    console.log('✅ 移出保险柜成功');
  } else {
    console.log('❌ 移出保险柜失败');
  }
  
  // 测试6: 验证回到库奖品中
  console.log('\n--- 测试6: 验证回到库奖品中 ---');
  const res6 = await request('GET', '/api/order/get_prize_record?in_safe_box=0&limit=10', null, token);
  const backInSafeBox0 = res6.body?.data?.find(p => p.id === prizeId);
  console.log(`in_safe_box=0 查询: ${backInSafeBox0 ? '找到' : '未找到'}`);
  if (backInSafeBox0) {
    console.log('✅ 同ID奖品回到库奖品中');
  } else {
    console.log('❌ 同ID奖品未回到库奖品中');
  }
  
  // 测试7: 分页验证（创建超过100条记录）
  console.log('\n--- 测试7: 分页验证 ---');
  
  // 创建150条测试记录
  const testPrizes = [];
  for (let i = 0; i < 150; i++) {
    const result = db.prepare(`
      INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status, in_safe_box, created_at, updated_at)
      VALUES (?, 1001, ?, ?, ?, ?, ?, ?, 0, 0, datetime('now'), datetime('now'))
    `).run(`TEST-PAGE-${i}`, box.id, goods.id, `${goods.goods_name}-${i}`, goods.goods_image, goods.goods_level, goods.prize_value);
    testPrizes.push(result.lastInsertRowid);
  }
  console.log(`创建 ${testPrizes.length} 条测试记录`);
  
  // 分页查询
  const page1 = await request('GET', '/api/order/get_prize_record?in_safe_box=0&page=1&limit=50', null, token);
  const page2 = await request('GET', '/api/order/get_prize_record?in_safe_box=0&page=2&limit=50', null, token);
  const page3 = await request('GET', '/api/order/get_prize_record?in_safe_box=0&page=3&limit=50', null, token);
  
  console.log(`第1页: ${page1.body?.data?.length} 条`);
  console.log(`第2页: ${page2.body?.data?.length} 条`);
  console.log(`第3页: ${page3.body?.data?.length} 条`);
  
  if (page1.body?.data?.length === 50 && page2.body?.data?.length === 50 && page3.body?.data?.length === 50) {
    console.log('✅ 分页功能正常（超过100条可达）');
  } else {
    console.log('❌ 分页功能异常');
  }
  
  // 清理测试数据
  db.prepare("DELETE FROM prize_record WHERE order_no LIKE 'TEST-SAFEBOX%' OR order_no LIKE 'TEST-PAGE-%'").run();
  console.log('\n已清理测试数据');
  
  db.close();
  console.log('\n=== 验证完成 ===');
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
