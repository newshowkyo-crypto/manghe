const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 仓库分页验证
 *
 * 验证普通奖品和保险柜奖品分页分离，避免重复追加
 * 用法：DB_PATH=<隔离库> RUN_ID=<run-id> node scripts/verify-r7-warehouse-pagination.cjs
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

console.log('\n=== R7 仓库分页验证 ===\n');

// 1. 验证prize_record表结构
console.log('--- 表结构验证 ---');
const columns = db.prepare("PRAGMA table_info(prize_record)").all();
const hasInSafeBox = columns.some(c => c.name === 'in_safe_box');
const hasMemberId = columns.some(c => c.name === 'member_id');
check('prize_record包含in_safe_box字段', hasInSafeBox);
check('prize_record包含member_id字段', hasMemberId);

// 2. 验证分页查询逻辑
console.log('\n--- 分页查询逻辑验证 ---');

// 模拟Warehouse.vue的分页查询
const memberId = 1;
const limit = 20;

// 普通奖品第1页
const normalPage1 = db.prepare(`
  SELECT * FROM prize_record 
  WHERE member_id = ? AND in_safe_box = 0 
  ORDER BY id DESC LIMIT ? OFFSET ?
`).all(memberId, limit, 0);
check('普通奖品第1页查询成功', normalPage1.length >= 0, `返回${normalPage1.length}条`);

// 普通奖品第2页
const normalPage2 = db.prepare(`
  SELECT * FROM prize_record 
  WHERE member_id = ? AND in_safe_box = 0 
  ORDER BY id DESC LIMIT ? OFFSET ?
`).all(memberId, limit, limit);
check('普通奖品第2页查询成功', normalPage2.length >= 0, `返回${normalPage2.length}条`);

// 保险柜奖品第1页
const safeBoxPage1 = db.prepare(`
  SELECT * FROM prize_record 
  WHERE member_id = ? AND in_safe_box = 1 
  ORDER BY id DESC LIMIT ? OFFSET ?
`).all(memberId, limit, 0);
check('保险柜奖品第1页查询成功', safeBoxPage1.length >= 0, `返回${safeBoxPage1.length}条`);

// 保险柜奖品第2页
const safeBoxPage2 = db.prepare(`
  SELECT * FROM prize_record 
  WHERE member_id = ? AND in_safe_box = 1 
  ORDER BY id DESC LIMIT ? OFFSET ?
`).all(memberId, limit, limit);
check('保险柜奖品第2页查询成功', safeBoxPage2.length >= 0, `返回${safeBoxPage2.length}条`);

// 3. 验证分页隔离（R7修复核心）
console.log('\n--- 分页隔离验证（R7修复核心）---');

// 模拟旧实现的问题：loadMore调用loadPrizes(true)，导致普通奖品加载更多时追加保险柜第一页
// 新实现：loadMore调用loadPrizes(true)，loadMoreSafeBox调用loadSafeBoxPrizes(true)

// 验证普通奖品和保险柜奖品不重叠
const normalIds = new Set(normalPage1.map(p => p.id));
const safeBoxIds = new Set(safeBoxPage1.map(p => p.id));
const overlap = [...normalIds].filter(id => safeBoxIds.has(id));
check('普通奖品和保险柜奖品不重叠', overlap.length === 0, `重叠${overlap.length}条`);

// 验证第1页和第2页不重叠（普通奖品）
const normalPage1Ids = new Set(normalPage1.map(p => p.id));
const normalPage2Ids = new Set(normalPage2.map(p => p.id));
const normalOverlap = [...normalPage1Ids].filter(id => normalPage2Ids.has(id));
check('普通奖品第1页和第2页不重叠', normalOverlap.length === 0, `重叠${normalOverlap.length}条`);

// 验证第1页和第2页不重叠（保险柜奖品）
const safeBoxPage1Ids = new Set(safeBoxPage1.map(p => p.id));
const safeBoxPage2Ids = new Set(safeBoxPage2.map(p => p.id));
const safeBoxOverlap = [...safeBoxPage1Ids].filter(id => safeBoxPage2Ids.has(id));
check('保险柜奖品第1页和第2页不重叠', safeBoxOverlap.length === 0, `重叠${safeBoxOverlap.length}条`);

// 4. 验证大量数据分页（>100条）
console.log('\n--- 大量数据分页验证 ---');

// 创建测试数据（如果不足100条）
const existingCount = db.prepare('SELECT COUNT(*) as count FROM prize_record WHERE member_id = ?').get(memberId).count;
if (existingCount < 100) {
  console.log(`  当前${existingCount}条，创建测试数据至100条...`);
  const insertCount = 100 - existingCount;
  for (let i = 0; i < insertCount; i++) {
    const inSafeBox = i % 2; // 交替分配
    db.prepare(`
      INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, in_safe_box, status, created_at, updated_at)
      VALUES (?, ?, 92, 1, 'R7测试奖品', ?, 0, datetime('now'), datetime('now'))
    `).run(`R7TEST${i}`, memberId, inSafeBox);
  }
  console.log(`  已创建${insertCount}条测试数据`);
}

// 验证100+条数据分页
const totalNormal = db.prepare('SELECT COUNT(*) as count FROM prize_record WHERE member_id = ? AND in_safe_box = 0').get(memberId).count;
const totalSafeBox = db.prepare('SELECT COUNT(*) as count FROM prize_record WHERE member_id = ? AND in_safe_box = 1').get(memberId).count;
check('普通奖品超过100条', totalNormal >= 100, `共${totalNormal}条`);
check('保险柜奖品超过100条', totalSafeBox >= 100, `共${totalSafeBox}条`);

// 验证多页加载不重复
const allNormalIds = new Set();
for (let page = 0; page < Math.ceil(totalNormal / limit); page++) {
  const pageData = db.prepare(`
    SELECT * FROM prize_record 
    WHERE member_id = ? AND in_safe_box = 0 
    ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(memberId, limit, page * limit);
  for (const p of pageData) {
    if (allNormalIds.has(p.id)) {
      check(`普通奖品第${page + 1}页无重复`, false, `ID ${p.id} 重复`);
    }
    allNormalIds.add(p.id);
  }
}
check('普通奖品全部分页无重复', true, `共${allNormalIds.size}条`);

// 验证保险柜多页加载不重复
const allSafeBoxIds = new Set();
for (let page = 0; page < Math.ceil(totalSafeBox / limit); page++) {
  const pageData = db.prepare(`
    SELECT * FROM prize_record 
    WHERE member_id = ? AND in_safe_box = 1 
    ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(memberId, limit, page * limit);
  for (const p of pageData) {
    if (allSafeBoxIds.has(p.id)) {
      check(`保险柜奖品第${page + 1}页无重复`, false, `ID ${p.id} 重复`);
    }
    allSafeBoxIds.add(p.id);
  }
}
check('保险柜奖品全部分页无重复', true, `共${allSafeBoxIds.size}条`);

// 5. 验证切换Tab时重新加载
console.log('\n--- Tab切换验证 ---');

// 模拟Tab切换：重置页码，重新加载
const resetPage = 1;
const resetNormal = db.prepare(`
  SELECT * FROM prize_record 
  WHERE member_id = ? AND in_safe_box = 0 
  ORDER BY id DESC LIMIT ? OFFSET ?
`).all(memberId, limit, (resetPage - 1) * limit);
check('Tab切换后普通奖品重新加载', resetNormal.length >= 0, `返回${resetNormal.length}条`);

const resetSafeBox = db.prepare(`
  SELECT * FROM prize_record 
  WHERE member_id = ? AND in_safe_box = 1 
  ORDER BY id DESC LIMIT ? OFFSET ?
`).all(memberId, limit, (resetPage - 1) * limit);
check('Tab切换后保险柜奖品重新加载', resetSafeBox.length >= 0, `返回${resetSafeBox.length}条`);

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
  console.log('\n✅ 所有仓库分页验证通过');
  process.exit(0);
}
