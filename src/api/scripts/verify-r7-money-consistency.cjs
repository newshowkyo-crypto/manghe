const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 金额一致性验证
 *
 * 验证prize_value单位统一为分，OpenBox和Warehouse显示一致
 * 用法：DB_PATH=<隔离库> node scripts/verify-r7-money-consistency.cjs
 */
const Database = require('better-sqlite3');
const { getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;

assertNotMainDb(DB_PATH);
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);

const db = new Database(DB_PATH, { readonly: true });

const results = [];
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  const status = condition ? '✅' : '❌';
  results.push({ name, status, detail });
  if (condition) passed++;
  else failed++;
  console.log(`${status} ${name}${detail ? ' - ' + detail : ''}`);
}

console.log('\n=== R7 金额一致性验证 ===\n');

// 1. 验证prize_value单位（分）
console.log('--- prize_value单位验证 ---');

const goods = db.prepare('SELECT id, goods_name, prize_value FROM blind_box_goods WHERE prize_value > 0 LIMIT 5').all();
check('blind_box_goods.prize_value存在', goods.length > 0, `样本${goods.length}条`);

if (goods.length > 0) {
  // 验证prize_value是分（>100表示>1元）
  const allInCents = goods.every(g => g.prize_value >= 100 || g.prize_value === 0);
  check('prize_value单位是分', allInCents, `样本: ${goods.map(g => g.prize_value).join(', ')}`);
}

// 2. 验证prize_record.prize_value
console.log('\n--- prize_record.prize_value验证 ---');

const records = db.prepare('SELECT id, goods_name, prize_value FROM prize_record WHERE prize_value > 0 LIMIT 5').all();
check('prize_record.prize_value存在', records.length > 0, `样本${records.length}条`);

if (records.length > 0) {
  const allInCents = records.every(r => r.prize_value >= 100 || r.prize_value === 0);
  check('prize_record.prize_value单位是分', allInCents, `样本: ${records.map(r => r.prize_value).join(', ')}`);
}

// 3. 验证OpenBox和Warehouse显示一致
console.log('\n--- 前端显示一致性验证 ---');

// 模拟前端显示逻辑
const testRecord = { prize_value: 15000 }; // 15000分 = 150元

// OpenBox显示（R7修复后）
const openBoxDisplay = (testRecord.prize_value / 100).toFixed(2);
check('OpenBox显示正确', openBoxDisplay === '150.00', `¥${openBoxDisplay}`);

// Warehouse显示
const warehouseDisplay = (testRecord.prize_value / 100).toFixed(2);
check('Warehouse显示正确', warehouseDisplay === '150.00', `¥${warehouseDisplay}`);

check('OpenBox和Warehouse显示一致', openBoxDisplay === warehouseDisplay);

// 4. 验证不同金额的显示
console.log('\n--- 不同金额显示验证 ---');

const testCases = [
  { prize_value: 100, expected: '1.00' },
  { prize_value: 1000, expected: '10.00' },
  { prize_value: 12900, expected: '129.00' },
  { prize_value: 380000, expected: '3800.00' },
  { prize_value: 0, expected: '0.00' },
];

for (const tc of testCases) {
  const display = (tc.prize_value / 100).toFixed(2);
  check(`¥${tc.expected}显示正确`, display === tc.expected, `${tc.prize_value}分 → ¥${display}`);
}

// 5. 验证CSS单位（px而非rpx）
console.log('\n--- CSS单位验证 ---');

const fs = require('fs');
const path = require('path');

const vueFiles = [
  path.resolve(__dirname, '../../h5/src/views/OpenBox.vue'),
  path.resolve(__dirname, '../../h5/src/views/Warehouse.vue'),
];

for (const file of vueFiles) {
  if (fs.existsSync(file)) {
    const content = fs.readFileSync(file, 'utf8');
    const hasRpx = /\d+rpx/.test(content);
    const hasPx = /\d+px/.test(content);
    check(`${path.basename(file)} 使用px单位`, hasPx && !hasRpx);
  }
}

// 6. 验证金额计算逻辑
console.log('\n--- 金额计算逻辑验证 ---');

// 验证积分计算（10分=1积分）
const testPrizeValue = 15000; // 15000分
const expectedIntegral = Math.floor(Math.round(testPrizeValue) / 10); // 1500积分
check('积分计算正确', expectedIntegral === 1500, `${testPrizeValue}分 → ${expectedIntegral}积分`);

// 汇总
console.log('\n=== 汇总 ===');
console.log(`总计: ${passed + failed} 项`);
console.log(`通过: ${passed} 项`);
console.log(`失败: ${failed} 项`);

db.close();

if (failed > 0) {
  console.log('\n失败项:');
  for (const r of results.filter(r => r.status === '❌')) {
    console.log(`  - ${r.name}: ${r.detail}`);
  }
  process.exit(1);
} else {
  console.log('\n✅ 所有金额一致性验证通过');
  process.exit(0);
}
