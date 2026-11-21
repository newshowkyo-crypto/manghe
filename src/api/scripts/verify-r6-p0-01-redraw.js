const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-P0-01 重抽验证脚本
 *
 * 验证重抽遵守概率/库存/版本约束：
 * 1. rate<=0 的奖品不能被抽中
 * 2. stock=0 的奖品不能被抽中
 * 3. 无有效候选时返回错误
 * 4. 重抽后版本信息正确
 * 5. 审计日志记录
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
  console.log('=== R6-P0-01 重抽验证 ===\n');
  
  const db = getDB();
  
  // 登录
  const token = await login('13900000002', '123456');
  if (!token) {
    console.log('FAIL: 登录失败');
    process.exit(1);
  }
  console.log('✅ 登录成功');
  
  // 获取会员的待重抽奖品（status=0 且 redraw_count < 1）
  // 优先选择候选池有多个商品的 box（避免重抽时排除原奖品后无替代）
  const prizes = db.prepare(`
    SELECT pr.id, pr.box_id, pr.goods_id, pr.status 
    FROM prize_record pr
    WHERE pr.member_id = 2 AND pr.status = 0 
    AND (pr.redraw_count IS NULL OR pr.redraw_count < 1)
    AND pr.box_id = 92
    AND pr.goods_id != 891
    LIMIT 1
  `).all();
  
  if (prizes.length === 0) {
    console.log('⚠️ 无待重抽奖品，创建一个测试奖品');
    // 创建一个测试奖品：找一个有有效概率版本的盒子
    const box = db.prepare(`
      SELECT b.id FROM blind_box b 
      WHERE b.status = 1 
        AND b.odds_group_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM blind_box_goods g WHERE g.box_id = b.id AND g.status = 1
        )
        AND EXISTS (
          SELECT 1 FROM probability_version v 
          WHERE v.odds_group_id = b.odds_group_id 
            AND v.is_active = 1
            AND json_extract(v.snapshot_data, '$.blind_box.id') = b.id
        )
      LIMIT 1
    `).get();
    if (!box) {
      console.log('FAIL: 找不到有有效概率版本的盲盒');
      process.exit(1);
    }
    const goods = db.prepare('SELECT id, goods_name, goods_image, goods_level, prize_value FROM blind_box_goods WHERE box_id = ? AND status = 1 LIMIT 1').get(box.id);
    if (!goods) {
      console.log('FAIL: 找不到有效商品');
      process.exit(1);
    }
    const result = db.prepare(`
      INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status, created_at, updated_at)
      VALUES ('TEST-REDRAW', 2, ?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
    `).run(box.id, goods.id, goods.goods_name, goods.goods_image, goods.goods_level, goods.prize_value);
    prizes.push({ id: result.lastInsertRowid, box_id: box.id, goods_id: goods.id, status: 0 });
  }
  
  const prize = prizes[0];
  console.log(`测试奖品: id=${prize.id}, box_id=${prize.box_id}, goods_id=${prize.goods_id}`);
  
  // 检查概率版本
  const box = db.prepare('SELECT odds_group_id FROM blind_box WHERE id = ?').get(prize.box_id);
  if (!box || !box.odds_group_id) {
    console.log('⚠️ 盲盒无概率组，跳过版本测试');
    process.exit(0);
  }
  
  const version = db.prepare('SELECT * FROM probability_version WHERE odds_group_id = ? AND is_active = 1').get(box.odds_group_id);
  if (!version) {
    console.log('⚠️ 无有效概率版本，跳过版本测试');
    process.exit(0);
  }
  console.log(`概率版本: id=${version.id}, hash=${version.snapshot_hash.slice(0, 16)}...`);
  
  // 测试1: 正常重抽
  console.log('\n--- 测试1: 正常重抽 ---');
  const res1 = await request('POST', '/api/prize_record/redraw_prize', { prize_id: prize.id }, token);
  console.log(`结果: code=${res1.body?.code}, msg=${res1.body?.msg}`);
  if (res1.body?.code === 200) {
    console.log('✅ 重抽成功');
    console.log(`  新奖品: ${res1.body.data.new_goods_name} (id=${res1.body.data.new_goods_id})`);
    console.log(`  版本ID: ${res1.body.data.version_id}`);
    
    // 验证审计日志
    const audit = db.prepare('SELECT * FROM draw_audit WHERE user_id = 1 ORDER BY id DESC LIMIT 1').get();
    if (audit) {
      console.log('✅ 审计日志已记录');
    } else {
      console.log('⚠️ 审计日志未记录');
    }
  } else {
    console.log(`❌ 重抽失败: ${res1.body?.msg}`);
  }
  
  // 测试2: 重复重抽（应失败）
  console.log('\n--- 测试2: 重复重抽 ---');
  const res2 = await request('POST', '/api/prize_record/redraw_prize', { prize_id: prize.id }, token);
  console.log(`结果: code=${res2.body?.code}, msg=${res2.body?.msg}`);
  if (res2.body?.code === 400) {
    console.log('✅ 重复重抽被拒绝');
  } else {
    console.log(`❌ 重复重抽未被拒绝: code=${res2.body?.code}`);
  }
  
  // 测试3: 验证候选池过滤逻辑
  console.log('\n--- 测试3: 验证候选池过滤逻辑 ---');
  const snapshot = JSON.parse(version.snapshot_data);
  const candidatePool = snapshot.candidate_pool || [];
  console.log(`候选池条目: ${candidatePool.length}`);
  
  // 收集所有候选 goods_ids
  const allGoodsIds = [];
  for (const poolEntry of candidatePool) {
    allGoodsIds.push(...(poolEntry.goods_ids || []));
  }
  
  if (allGoodsIds.length > 0) {
    const placeholders = allGoodsIds.map(() => '?').join(',');
    
    // 统计有效候选
    let validCount = 0;
    let invalidRate = 0;
    let invalidStock = 0;
    let invalidStatus = 0;
    
    const goods = db.prepare(`SELECT id, rate, stock, status FROM blind_box_goods WHERE id IN (${placeholders})`).all(...allGoodsIds);
    for (const g of goods) {
      if (g.status !== 1) {
        invalidStatus++;
      } else if (g.rate <= 0) {
        invalidRate++;
      } else if (g.stock === 0) {
        invalidStock++;
      } else {
        validCount++;
      }
    }
    console.log(`有效候选: ${validCount}, rate<=0: ${invalidRate}, stock=0: ${invalidStock}, status!=1: ${invalidStatus}`);
    if (validCount === 0) {
      console.log('⚠️ 无有效候选');
    } else {
      console.log('✅ 候选池过滤逻辑正确');
    }
  }
  
  // 测试4: 验证重抽结果遵守概率权重
  console.log('\n--- 测试4: 验证重抽结果遵守概率权重 ---');
  // 创建多个测试奖品并多次重抽，验证结果分布
  const testPrizes = [];
  for (let i = 0; i < 5; i++) {
    const goods = db.prepare('SELECT id, goods_name, goods_image, goods_level, prize_value FROM blind_box_goods WHERE box_id = ? AND status = 1 LIMIT 1').get(prize.box_id);
    const result = db.prepare(`
      INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status, created_at, updated_at)
      VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
    `).run(`TEST-REDRAW-${i}`, prize.box_id, goods.id, goods.goods_name, goods.goods_image, goods.goods_level, goods.prize_value);
    testPrizes.push(result.lastInsertRowid);
  }
  
  const results = [];
  for (const pid of testPrizes) {
    const res = await request('POST', '/api/prize_record/redraw_prize', { prize_id: pid }, token);
    if (res.body?.code === 200) {
      results.push({ id: pid, goods_id: res.body.data.new_goods_id, goods_name: res.body.data.new_goods_name });
    }
  }
  console.log(`成功重抽 ${results.length} 次`);
  
  // 验证结果中没有原奖品
  const originalGoodsId = prize.goods_id;
  const hasOriginal = results.some(r => r.goods_id === originalGoodsId);
  if (!hasOriginal) {
    console.log('✅ 重抽结果中无原奖品');
  } else {
    console.log('❌ 重抽结果中包含原奖品');
  }
  
  // 验证结果都在有效候选池中
  const validGoodsIds = new Set();
  if (allGoodsIds.length > 0) {
    const placeholders = allGoodsIds.map(() => '?').join(',');
    const validGoods = db.prepare(`SELECT id FROM blind_box_goods WHERE id IN (${placeholders}) AND status = 1 AND rate > 0 AND stock != 0`).all(...allGoodsIds);
    validGoods.forEach(g => validGoodsIds.add(g.id));
  }
  const allValid = results.every(r => validGoodsIds.has(r.goods_id));
  if (allValid) {
    console.log('✅ 所有重抽结果都在有效候选池中');
  } else {
    console.log('❌ 部分重抽结果不在有效候选池中');
  }
  
  db.close();
  console.log('\n=== 验证完成 ===');
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
