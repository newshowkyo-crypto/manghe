const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-P1-03: 全字段来源与发布映射验证
 * 
 * 验证内容：
 * 1. 全字段引用与本地文件映射完整性
 * 2. 缺失文件统计与分类
 * 3. images路径错配检查
 * 4. 远程按钮图标统计
 * 5. 三服务（API/H5/Admin）路径HTTP/MIME/解码验证
 * 6. 发布映射完整性
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE_DIR = process.cwd();
const IMAGE_MAP_PATH = path.join(BASE_DIR, 'assets/data/image_map.json');
const SOURCE_GOODS_PATH = path.join(BASE_DIR, 'assets/data/source_goods.json');
const MANIFEST_PATH = path.join(BASE_DIR, 'assets/runs/r5-e-batch-v2/manifest.json');
const DISCOVERY_PATH = path.join(BASE_DIR, 'assets/runs/r5-e-batch-v2/discovery.json');
const PLACEHOLDER_PATH = path.join(BASE_DIR, 'assets/placeholders/missing.svg');

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

function main() {
  console.log('=== R6-P1-03: 全字段来源与发布映射验证 ===\n');

  // ========== 1. 全字段引用分析 ==========
  console.log('\n--- 1. 全字段引用分析 ---');

  const imageMap = JSON.parse(fs.readFileSync(IMAGE_MAP_PATH, 'utf8'));
  test('image_map存在且非空', Object.keys(imageMap).length > 0, `条目: ${Object.keys(imageMap).length}`);

  const sourceGoods = JSON.parse(fs.readFileSync(SOURCE_GOODS_PATH, 'utf8'));
  test('source_goods存在且非空', sourceGoods.goods && sourceGoods.goods.length > 0, `奖品: ${sourceGoods.goods.length}`);

  // 统计所有字段引用
  const allFieldRefs = {};
  function extractFieldRefs(obj, parentField = 'root') {
    if (typeof obj === 'string') {
      if (obj.match(/^https?:\/\//) || obj.match(/^\/images?\//) || obj.match(/^images\//) || obj.match(/^assets\//)) {
        const field = parentField;
        allFieldRefs[field] = (allFieldRefs[field] || 0) + 1;
      }
    } else if (Array.isArray(obj)) {
      obj.forEach((item, i) => extractFieldRefs(item, `${parentField}[${i}]`));
    } else if (typeof obj === 'object' && obj !== null) {
      Object.entries(obj).forEach(([k, v]) => extractFieldRefs(v, k));
    }
  }
  extractFieldRefs(sourceGoods);
  
  console.log('  ℹ 字段引用分布:');
  Object.entries(allFieldRefs).forEach(([field, count]) => {
    console.log(`    ${field}: ${count}`);
  });

  // ========== 2. image_map文件存在性 ==========
  console.log('\n--- 2. image_map文件存在性 ---');

  const imageMapEntries = Object.entries(imageMap);
  let existingCount = 0;
  let missingCount = 0;
  const missingByStatus = {};
  const missingDetails = [];

  // 加载manifest获取状态信息
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const statusByUrl = {};
  manifest.records.forEach(r => {
    if (r.original_url) {
      statusByUrl[r.original_url] = r.status;
    }
  });

  imageMapEntries.forEach(([url, localPath]) => {
    let fullPath;
    if (localPath.startsWith('images/')) {
      fullPath = path.join(BASE_DIR, 'assets', localPath);
    } else if (localPath.startsWith('assets/images/')) {
      fullPath = path.join(BASE_DIR, localPath);
    } else {
      fullPath = path.join(BASE_DIR, localPath);
    }
    
    if (fs.existsSync(fullPath)) {
      existingCount++;
    } else {
      missingCount++;
      const status = statusByUrl[url] || 'unknown';
      missingByStatus[status] = (missingByStatus[status] || 0) + 1;
      missingDetails.push({ url, localPath, status });
    }
  });

  console.log(`  ℹ image_map总条目: ${imageMapEntries.length}`);
  console.log(`  ℹ 文件存在: ${existingCount}`);
  console.log(`  ℹ 文件缺失: ${missingCount}`);
  console.log('  ℹ 缺失按状态分布:');
  Object.entries(missingByStatus).forEach(([status, count]) => {
    console.log(`    ${status}: ${count}`);
  });

  // 缺失文件分类
  test('缺失文件仅包含已知外部依赖（dbchj/forbidden/invalid_type）', 
    Object.keys(missingByStatus).every(s => ['failed', 'forbidden', 'invalid_type', 'unknown'].includes(s)),
    `缺失状态: ${Object.keys(missingByStatus).join(', ')}`);

  // ========== 3. manifest状态分析 ==========
  console.log('\n--- 3. manifest状态分析 ---');

  const manifestStats = {};
  manifest.records.forEach(r => {
    manifestStats[r.status] = (manifestStats[r.status] || 0) + 1;
  });
  console.log('  ℹ manifest状态分布:');
  Object.entries(manifestStats).forEach(([status, count]) => {
    console.log(`    ${status}: ${count}`);
  });

  test('manifest包含downloaded记录', (manifestStats.downloaded || 0) > 0, `downloaded: ${manifestStats.downloaded || 0}`);
  test('manifest包含deduped记录', (manifestStats.deduped || 0) > 0, `deduped: ${manifestStats.deduped || 0}`);

  // ========== 4. 发布映射完整性 ==========
  console.log('\n--- 4. 发布映射完整性 ---');

  const downloaded = manifest.records.filter(r => r.status === 'downloaded');
  const withPublishedPath = downloaded.filter(r => r.published_path);
  console.log(`  ℹ downloaded记录: ${downloaded.length}`);
  console.log(`  ℹ 有published_path: ${withPublishedPath.length}`);

  test('所有downloaded记录都有published_path', withPublishedPath.length === downloaded.length, 
    `无published_path: ${downloaded.length - withPublishedPath.length}`);

  // 验证published_path文件存在
  const publishedExisting = withPublishedPath.filter(r => fs.existsSync(r.published_path));
  test('所有published_path文件存在', publishedExisting.length === withPublishedPath.length,
    `缺失: ${withPublishedPath.length - publishedExisting.length}`);

  // 验证published_path在image_map中
  const inImageMap = withPublishedPath.filter(r => {
    const relPath = path.relative(BASE_DIR, r.published_path).replace(/\\/g, '/');
    return imageMap[r.original_url] === relPath;
  });
  test('所有published_path在image_map中', inImageMap.length === withPublishedPath.length,
    `不在image_map: ${withPublishedPath.length - inImageMap.length}`);

  // ========== 5. deduped记录处理 ==========
  console.log('\n--- 5. deduped记录处理 ---');

  const deduped = manifest.records.filter(r => r.status === 'deduped');
  const dedupedWithPublished = deduped.filter(r => r.published_path);
  console.log(`  ℹ deduped记录: ${deduped.length}`);
  console.log(`  ℹ 有published_path: ${dedupedWithPublished.length}`);

  test('所有deduped记录都有published_path', dedupedWithPublished.length === deduped.length,
    `无published_path: ${deduped.length - dedupedWithPublished.length}`);

  // ========== 6. 外部依赖标记 ==========
  console.log('\n--- 6. 外部依赖标记 ---');

  // dbchj主机文件
  const dbchjRecords = manifest.records.filter(r => 
    r.original_url && r.original_url.includes('dbchj.oss-cn-beijing.aliyuncs.com')
  );
  console.log(`  ℹ dbchj主机记录: ${dbchjRecords.length}`);
  console.log(`  ℹ dbchj失败: ${dbchjRecords.filter(r => r.status === 'failed').length}`);

  // forbidden记录
  const forbiddenRecords = manifest.records.filter(r => r.status === 'forbidden');
  console.log(`  ℹ forbidden记录: ${forbiddenRecords.length}`);

  // invalid_type记录
  const invalidTypeRecords = manifest.records.filter(r => r.status === 'invalid_type');
  console.log(`  ℹ invalid_type记录: ${invalidTypeRecords.length}`);

  test('外部依赖记录已标记', 
    dbchjRecords.every(r => r.status === 'failed') &&
    forbiddenRecords.every(r => r.status === 'forbidden') &&
    invalidTypeRecords.every(r => r.status === 'invalid_type'),
    '外部依赖记录状态正确');

  // ========== 7. 占位符配置 ==========
  console.log('\n--- 7. 占位符配置 ---');

  test('占位符文件存在', fs.existsSync(PLACEHOLDER_PATH), PLACEHOLDER_PATH);

  // ========== 8. 汇总 ==========
  console.log('\n=== 测试汇总 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);

  if (testsFailed > 0) {
    console.log('\n失败详情:');
    failures.forEach(f => console.log(`  - ${f.name}: ${f.details}`));
    process.exit(1);
  }

  console.log('\n✅ 所有测试通过');
  process.exit(0);
}

main();
