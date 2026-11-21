const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * G-10: 概率分布测试（10000 次采样）
 *
 * 验证概率分布的正确性：
 * 1. 采样 10000 次，统计各等级分布
 * 2. 实际分布与配置概率的偏差在允许范围内
 * 3. 每个等级都有奖品被抽到
 * 4. 版本哈希校验通过
 */
const Database = require('better-sqlite3');
const path = require('path');
const { getActiveVersion, drawOnce } = require('../lib/probability');
const { getTestDbPath } = require('../lib/test-db');

// R3-P1-07: 支持 DB_PATH 环境变量，默认使用隔离测试库
const dbPath=r13TestContext.dbPath;
console.log(`使用数据库: ${dbPath}`);
const db = new Database(dbPath);

const results = [];
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

// ==================== 概率分布测试 ====================

test('G-10-1: 10000 次采样，各等级分布正确', () => {
  const boxId = 92;
  const version = getActiveVersion(db, boxId);
  assert(version, 'No active version for box 92');
  assert(version.hashValid, 'Version hash invalid');
  
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  
  // 统计各等级配置概率
  const configRates = {};
  let totalRate = 0;
  for (const o of odds) {
    const rate = o[rateField] || 0;
    if (rate > 0) {
      configRates[o.id] = rate;
      totalRate += rate;
    }
  }
  
  // 10000 次采样
  const sampleCount = 10000;
  const actualCounts = {};
  const prizeCounts = {};
  
  for (let i = 0; i < sampleCount; i++) {
    const result = drawOnce(db, boxId, version);
    if (!result) continue;
    
    const oddsId = result.odds.id;
    actualCounts[oddsId] = (actualCounts[oddsId] || 0) + 1;
    
    const prizeName = result.prize.goods_name;
    prizeCounts[prizeName] = (prizeCounts[prizeName] || 0) + 1;
  }
  
  // 验证各等级分布
  const deviations = [];
  for (const [oddsId, configRate] of Object.entries(configRates)) {
    const expectedCount = (configRate / totalRate) * sampleCount;
    const actualCount = actualCounts[oddsId] || 0;
    const deviation = Math.abs(actualCount - expectedCount) / expectedCount;
    deviations.push({ oddsId, configRate, expectedCount, actualCount, deviation });
  }
  
  // 偏差应在 15% 以内（95% 置信区间）
  for (const d of deviations) {
    assert(d.deviation < 0.15, `Level ${d.oddsId} deviation too high: ${(d.deviation * 100).toFixed(2)}%`);
  }
  
  console.log('  概率分布:');
  for (const d of deviations) {
    console.log(`    等级 ${d.oddsId}: 配置 ${(d.configRate * 100).toFixed(2)}%, 实际 ${(d.actualCount / sampleCount * 100).toFixed(2)}%, 偏差 ${(d.deviation * 100).toFixed(2)}%`);
  }
});

test('G-10-2: 每个等级都有奖品被抽到', () => {
  const boxId = 92;
  const version = getActiveVersion(db, boxId);
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  
  const validLevels = odds.filter(o => (o[rateField] || 0) > 0);
  
  // 10000 次采样
  const sampleCount = 10000;
  const drawnLevels = new Set();
  
  for (let i = 0; i < sampleCount; i++) {
    const result = drawOnce(db, boxId, version);
    if (!result) continue;
    drawnLevels.add(result.odds.id);
  }
  
  // 所有有效等级都应被抽到
  for (const level of validLevels) {
    assert(drawnLevels.has(level.id), `Level ${level.id} never drawn`);
  }
  
  console.log(`  抽到 ${drawnLevels.size}/${validLevels.length} 个等级`);
});

test('G-10-3: 版本哈希校验通过', () => {
  const boxId = 92;
  const version = getActiveVersion(db, boxId);
  assert(version, 'No active version');
  assert(version.hashValid, 'Hash validation failed');
  assert(version.snapshot_hash, 'No snapshot hash');
  assert(version.snapshot_data, 'No snapshot data');
});

test('G-10-4: 每个等级的奖品种类正确', () => {
  const boxId = 92;
  const version = getActiveVersion(db, boxId);
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  
  const validLevels = odds.filter(o => (o[rateField] || 0) > 0);
  
  // 验证每个等级都有奖品
  for (const level of validLevels) {
    const goods = db.prepare(`
      SELECT COUNT(*) c FROM blind_box_goods
      WHERE box_id = ? AND odds_id = ? AND status = 1 AND rate > 0
    `).get(boxId, level.id);
    assert(goods.c > 0, `Level ${level.id} has no goods`);
  }
  
  console.log(`  验证了 ${validLevels.length} 个等级的奖品配置`);
});

test('G-10-5: 无 fallback 到全池', () => {
  const boxId = 92;
  const version = getActiveVersion(db, boxId);
  
  // 10000 次采样，检查是否所有结果都来自配置的等级
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  const validOddsIds = new Set(odds.filter(o => (o[rateField] || 0) > 0).map(o => o.id));
  
  const sampleCount = 10000;
  for (let i = 0; i < sampleCount; i++) {
    const result = drawOnce(db, boxId, version);
    if (!result) continue;
    assert(validOddsIds.has(result.odds.id), `Drawn odds_id ${result.odds.id} not in valid set`);
  }
});

test('G-10-6: 等级内奖品等概率分布', () => {
  const boxId = 92;
  const version = getActiveVersion(db, boxId);
  
  // 选择一个等级，采样 10000 次
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  const validLevels = odds.filter(o => (o[rateField] || 0) > 0);
  
  // 选择普通等级（概率最高的）
  const targetLevel = validLevels.reduce((max, o) => (o[rateField] > max[rateField] ? o : max), validLevels[0]);
  
  // 获取该等级的奖品
  const goods = db.prepare(`
    SELECT * FROM blind_box_goods
    WHERE box_id = ? AND odds_id = ? AND status = 1 AND rate > 0
  `).all(boxId, targetLevel.id);
  
  // 10000 次采样该等级
  const sampleCount = 10000;
  const prizeCounts = {};
  
  for (let i = 0; i < sampleCount; i++) {
    const result = drawOnce(db, boxId, version);
    if (!result) continue;
    if (result.odds.id === targetLevel.id) {
      const prizeName = result.prize.goods_name;
      prizeCounts[prizeName] = (prizeCounts[prizeName] || 0) + 1;
    }
  }
  
  // 每个奖品应大致等概率
  const expectedCount = sampleCount / goods.length;
  for (const [prizeName, count] of Object.entries(prizeCounts)) {
    const deviation = Math.abs(count - expectedCount) / expectedCount;
    assert(deviation < 0.3, `Prize ${prizeName} deviation too high: ${(deviation * 100).toFixed(2)}%`);
  }
  
  console.log(`  等级 ${targetLevel.id} 有 ${goods.length} 个奖品，各奖品分布均匀`);
});

// ==================== 执行 ====================
async function run() {
  for (const { name, fn } of tests) {
    try {
      const result = fn();
      results.push({ name, pass: true, result });
      console.log(`✅ ${name}`);
    } catch (e) {
      results.push({ name, pass: false, error: e.message });
      console.log(`❌ ${name}: ${e.message}`);
    }
  }

  console.log('\n=== 概率分布测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`通过: ${passed}/${results.length}`);
  console.log(`失败: ${failed}`);
  if (failed > 0) {
    console.log('\n失败项:');
    for (const r of results.filter(r => !r.pass)) {
      console.log(`  - ${r.name}: ${r.error}`);
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}

run();
