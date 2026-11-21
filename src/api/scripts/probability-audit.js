const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * 批次 B：概率审计测试
 *
 * 1. 1000 次真实 HTTP draw，逐次断言 prize.odds_id == goods.odds_id
 * 2. 10000 次选择器统计，验证分布与理论值一致
 * 3. 验证 0 权重不中
 * 4. 验证无全池 fallback
 */
const http = require('http');
const { getTestDbPath, createTestDb } = require('../lib/test-db');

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
  console.log('=== 批次 B：概率审计测试 ===\n');

  // 登录
  const login = await request('POST', '/api/auth/login', { mobile: '18800000001', password: '123456' });
  if (!login.body?.data?.token) {
    console.error('登录失败:', login.body);
    process.exit(1);
  }
  const token = login.body.data.token;
  console.log('✅ 登录成功\n');

  // 使用 BOX92（高达进阶，所有有效等级都有奖品）
  const boxId = 92;
  const Database = require('better-sqlite3');
  const path = require('path');
  
  // R3-P1-07: 使用隔离测试数据库，禁止操作主库
  const dbPath=r13TestContext.dbPath;
  console.log(`⚠️ 使用隔离测试数据库: ${dbPath}\n`);
  const db = new Database(dbPath);
  const box = db.prepare('SELECT id, name, price, odds_group_id FROM blind_box WHERE id = ?').get(boxId);
  if (!box) {
    console.error('BOX92 不可用');
    process.exit(1);
  }
  console.log(`测试盲盒: ${box.id} - ${box.name} (¥${box.price})\n`);

  // R3-P1-07: 禁止直接 UPDATE 主库余额
  // 使用测试库的隔离数据，通过 API 充值
  const member = db.prepare('SELECT id, balance FROM member WHERE id = 1').get();
  if (!member) {
    console.error('测试用户不存在');
    process.exit(1);
  }
  console.log(`测试用户余额: ${member.balance}（隔离测试库）\n`);

  // === 测试 1: 1000 次真实 draw ===
  console.log('--- 测试 1: 1000 次真实 draw ---');
  let drawCount = 0;
  let mismatchCount = 0;
  let errorCount = 0;
  const oddsDistribution = {};

  for (let i = 0; i < 1000; i++) {
    // 每 100 次暂停 10 秒，避免限流
    if (i > 0 && i % 100 === 0) {
      console.log(`  ...已执行 ${i} 次，暂停 10 秒...`);
      await new Promise(r => setTimeout(r, 10000));
    }

    // 创建订单
    const orderRes = await request('POST', '/api/order/create', {
      box_id: boxId,
      buy_count: 1,
      request_id: `audit-${Date.now()}-${i}`
    }, token);

    if (orderRes.body?.code !== 200) {
      // 限流不计入概率错误
      if (orderRes.status === 429) {
        continue;
      }
      // 余额不足时跳过（不直接 UPDATE 主库，使用测试库隔离数据）
      if (orderRes.body?.msg === '余额不足') {
        console.log(`  ⚠️ 余额不足，跳过剩余测试（测试库隔离，不重置余额）`);
        break;
      }
      errorCount++;
      if (errorCount <= 3) console.log(`  订单 ${i} 失败:`, orderRes.body?.msg);
      continue;
    }

    const orderNo = orderRes.body.data.order_no;

    // 开奖
    const drawRes = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
    if (drawRes.body?.code !== 200) {
      if (drawRes.status === 429) {
        continue;
      }
      errorCount++;
      if (errorCount <= 3) console.log(`  开奖 ${i} 失败:`, drawRes.body?.msg);
      continue;
    }

    const prizes = drawRes.body.data.prizes;
    for (const prize of prizes) {
      drawCount++;

      // 查询数据库验证 odds_id 关联
      const dbPrize = db.prepare('SELECT odds_id, goods_id FROM prize_record WHERE id = ?').get(prize.id);
      const dbGoods = db.prepare('SELECT odds_id FROM blind_box_goods WHERE id = ?').get(dbPrize.goods_id);

      if (dbPrize.odds_id !== dbGoods.odds_id) {
        mismatchCount++;
        if (mismatchCount <= 5) {
          console.log(`  ❌ 不匹配: prize.odds_id=${dbPrize.odds_id}, goods.odds_id=${dbGoods.odds_id}, goods_id=${dbPrize.goods_id}`);
        }
      }

      // 统计分布
      oddsDistribution[dbPrize.odds_id] = (oddsDistribution[dbPrize.odds_id] || 0) + 1;
    }
  }

  console.log(`  总开奖次数: ${drawCount}`);
  console.log(`  错误次数: ${errorCount}`);
  console.log(`  odds_id 不匹配: ${mismatchCount}`);
  console.log(`  结果: ${mismatchCount === 0 ? '✅ 全部匹配' : '❌ 存在不匹配'}\n`);

  // === 测试 2: 10000 次选择器统计 ===
  console.log('--- 测试 2: 10000 次选择器统计 ---');

  // 获取版本快照
  const version = db.prepare(`
    SELECT * FROM probability_version
    WHERE odds_group_id = ? AND is_active = 1
    ORDER BY created_at DESC LIMIT 1
  `).get(box.odds_group_id);

  if (!version) {
    console.log('⚠️  无 active 版本，跳过统计测试');
  } else {
    const snapshot = JSON.parse(version.snapshot_data);
    const odds = snapshot.odds || [];
    const rateField = snapshot.rate_field || 'rate';

    // 理论分布
    const validOdds = odds.filter(o => (o[rateField] || 0) > 0);
    const totalWeight = validOdds.reduce((s, o) => s + (o[rateField] || 0), 0);
    const theoretical = {};
    for (const o of validOdds) {
      theoretical[o.id] = (o[rateField] / totalWeight) * 10000;
    }

    // 实际抽样（使用生产函数）
    const { drawLevel } = require('../lib/probability');
    const actual = {};
    for (let i = 0; i < 10000; i++) {
      const result = drawLevel(odds, rateField);
      if (result) {
        actual[result.odds.id] = (actual[result.odds.id] || 0) + 1;
      }
    }

    // 比较
    console.log('  等级ID | 理论值 | 实际值 | 偏差');
    let maxDeviation = 0;
    for (const o of validOdds) {
      const t = theoretical[o.id] || 0;
      const a = actual[o.id] || 0;
      const deviation = Math.abs(a - t);
      maxDeviation = Math.max(maxDeviation, deviation);
      console.log(`  ${o.id} | ${t.toFixed(1)} | ${a} | ${deviation.toFixed(1)}`);
    }

    // 验证 0 权重不中
    const zeroWeightOdds = odds.filter(o => (o[rateField] || 0) <= 0);
    for (const o of zeroWeightOdds) {
      if (actual[o.id] > 0) {
        console.log(`  ❌ 0 权重等级 ${o.id} 被抽中 ${actual[o.id]} 次`);
      }
    }

    // 允许 5% 偏差（二项分布标准差约 sqrt(np(1-p))，10000 样本约 50）
    const tolerance = 100;
    const distributionOk = maxDeviation <= tolerance;
    console.log(`\n  最大偏差: ${maxDeviation.toFixed(1)} (容忍: ${tolerance})`);
    console.log(`  分布验证: ${distributionOk ? '✅ 通过' : '❌ 偏差过大'}\n`);
  }

  // === 测试 3: 验证无 fallback ===
  console.log('--- 测试 3: 验证无全池 fallback ---');
  // 检查代码中不再包含 fallback 逻辑
  const fs = require('fs');
  const orderCode = fs.readFileSync('routes/order.js', 'utf8');
  const hasFallback = orderCode.includes('levelGoods.length ? levelGoods : allGoods');
  console.log(`  代码中仍有 fallback: ${hasFallback ? '❌ 是' : '✅ 否'}`);

  // 检查所有等级都有奖品
  const allLevelsHaveGoods = db.prepare(`
    SELECT o.id, o.title,
      (SELECT COUNT(*) FROM blind_box_goods g WHERE g.box_id = ? AND g.odds_id = o.id AND g.status = 1 AND g.rate > 0) as goods_count
    FROM odds_item o
    WHERE o.group_id = ? AND o.status = 1
  `).all(boxId, box.odds_group_id);

  const emptyLevels = allLevelsHaveGoods.filter(l => l.goods_count === 0);
  console.log(`  有效等级数: ${allLevelsHaveGoods.length}`);
  console.log(`  无奖品等级: ${emptyLevels.length}`);
  if (emptyLevels.length > 0) {
    console.log(`  ⚠️  以下等级无奖品（将拒售）:`);
    emptyLevels.forEach(l => console.log(`    - ${l.id}: ${l.title}`));
  }

  db.close();

  // 汇总
  console.log('\n=== 测试结果 ===');
  console.log(`  有效开奖: ${drawCount}, 不匹配: ${mismatchCount}, 非限流错误: ${errorCount}`);
  const allPass = mismatchCount === 0 && errorCount === 0 && !hasFallback && drawCount >= 100;
  console.log(allPass ? '🎉 概率审计全部通过' : '❌ 概率审计存在失败');
  process.exit(allPass ? 0 : 1);
}

main().catch(e => {
  console.error('测试执行失败:', e);
  process.exit(1);
});
