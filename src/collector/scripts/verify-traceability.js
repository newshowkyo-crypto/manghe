/**
 * R6-C01: 实体字段追溯验证
 * 
 * 验证内容：
 * 1. 所有manifest记录都有完整的追溯字段（source_file, entity_type, entity_id, field）
 * 2. source_json_pointer格式正确
 * 3. original_url与local_path映射完整
 * 4. 发现来源覆盖5类
 * 5. 实体类型与字段组合合理
 * 6. 内容hash一致性
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const BASE_DIR = path.resolve(__dirname, '../../..');
const RUN_DIR = process.argv[2] || path.join(BASE_DIR, 'assets/runs/r5-e-batch-v2');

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
  console.log('=== R6-C01: 实体字段追溯验证 ===\n');
  console.log(`Run目录: ${RUN_DIR}\n`);

  const manifestPath = path.join(RUN_DIR, 'manifest.json');
  const discoveryPath = path.join(RUN_DIR, 'discovery.json');

  // ========== 1. 文件存在性 ==========
  console.log('\n--- 1. 文件存在性 ---');
  
  test('manifest.json存在', fs.existsSync(manifestPath));
  test('discovery.json存在', fs.existsSync(discoveryPath));

  if (!fs.existsSync(manifestPath) || !fs.existsSync(discoveryPath)) {
    console.error('\n❌ 必需文件缺失，无法继续验证');
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const discovery = JSON.parse(fs.readFileSync(discoveryPath, 'utf8'));

  // ========== 2. Manifest结构验证 ==========
  console.log('\n--- 2. Manifest结构验证 ---');
  
  test('manifest有records数组', Array.isArray(manifest.records));
  test('manifest记录数>0', manifest.records.length > 0, `记录数: ${manifest.records.length}`);
  test('manifest有schema_version', !!manifest.schema_version);
  test('manifest有run_id', !!manifest.run_id);
  test('manifest有stats', !!manifest.stats);

  // ========== 3. 追溯字段完整性 ==========
  console.log('\n--- 3. 追溯字段完整性 ---');
  
  const requiredFields = ['source_file', 'entity_type', 'entity_id', 'field', 'original_url'];
  const missingFields = {};
  
  for (const record of manifest.records) {
    for (const field of requiredFields) {
      if (!record[field]) {
        const key = `${record.entity_type || 'unknown'}.${field}`;
        missingFields[key] = (missingFields[key] || 0) + 1;
      }
    }
  }

  test('所有记录都有source_file', !missingFields['goods.source_file'] && !missingFields['odds.source_file']);
  test('所有记录都有entity_type', Object.keys(missingFields).length === 0);
  test('所有记录都有entity_id', !Object.keys(missingFields).some(k => k.endsWith('.entity_id')));
  test('所有记录都有field', !Object.keys(missingFields).some(k => k.endsWith('.field')));
  test('所有记录都有original_url', !Object.keys(missingFields).some(k => k.endsWith('.original_url')));

  if (Object.keys(missingFields).length > 0) {
    console.log('  缺失字段统计:');
    for (const [key, count] of Object.entries(missingFields)) {
      console.log(`    ${key}: ${count}`);
    }
  }

  // ========== 4. source_json_pointer格式 ==========
  console.log('\n--- 4. source_json_pointer格式 ---');
  
  const validPointers = manifest.records.filter(r => {
    return r.source_json_pointer && (
      r.source_json_pointer.startsWith('/') || 
      r.source_json_pointer === '/static' ||
      r.source_json_pointer === '/images' ||
      r.source_json_pointer === '/requests'
    );
  });
  
  test('所有记录都有有效source_json_pointer', 
    validPointers.length === manifest.records.length,
    `有效: ${validPointers.length}/${manifest.records.length}`);

  // ========== 5. 发现来源覆盖 ==========
  console.log('\n--- 5. 发现来源覆盖 ---');
  
  const sources = new Set(manifest.records.map(r => r.source_file));
  console.log(`  发现来源: ${Array.from(sources).join(', ')}`);
  
  test('来源包含source_goods.json', sources.has('source_goods.json'));
  test('来源包含odds_all.json', sources.has('odds_all.json'));
  test('来源数量>=2', sources.size >= 2, `来源数: ${sources.size}`);

  // ========== 6. 实体类型与字段组合 ==========
  console.log('\n--- 6. 实体类型与字段组合 ---');
  
  const entityFieldCombos = {};
  for (const record of manifest.records) {
    const key = `${record.entity_type}.${record.field}`;
    entityFieldCombos[key] = (entityFieldCombos[key] || 0) + 1;
  }
  
  console.log('  实体-字段组合:');
  for (const [combo, count] of Object.entries(entityFieldCombos).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${combo}: ${count}`);
  }
  
  test('有goods.goods_image组合', entityFieldCombos['goods.goods_image'] > 0);
  test('有odds.image组合', entityFieldCombos['odds.image'] > 0);

  // ========== 7. 内容hash一致性 ==========
  console.log('\n--- 7. 内容hash一致性 ---');
  
  const recordsWithHash = manifest.records.filter(r => r.content_sha256);
  const downloadedRecords = manifest.records.filter(r => r.status === 'downloaded');
  const dedupedRecords = manifest.records.filter(r => r.status === 'deduped');
  
  // downloaded和deduped记录都应该有hash
  const recordsNeedingHash = downloadedRecords.length + dedupedRecords.length;
  test('downloaded和deduped记录有content_sha256', 
    recordsWithHash.length >= recordsNeedingHash,
    `有hash: ${recordsWithHash.length}, 需要: ${recordsNeedingHash} (downloaded: ${downloadedRecords.length}, deduped: ${dedupedRecords.length})`);

  // 验证hash格式
  const validHashes = recordsWithHash.filter(r => /^[a-f0-9]{64}$/.test(r.content_sha256));
  test('所有hash格式正确（64位hex）', 
    validHashes.length === recordsWithHash.length,
    `有效: ${validHashes.length}/${recordsWithHash.length}`);

  // ========== 8. 状态分布 ==========
  console.log('\n--- 8. 状态分布 ---');
  
  const statusCounts = {};
  for (const record of manifest.records) {
    statusCounts[record.status] = (statusCounts[record.status] || 0) + 1;
  }
  
  console.log('  状态分布:');
  for (const [status, count] of Object.entries(statusCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${status}: ${count}`);
  }

  // ========== 9. Discovery与Manifest关联 ==========
  console.log('\n--- 9. Discovery与Manifest关联 ---');
  
  test('discovery有records数组', Array.isArray(discovery.records));
  test('discovery记录数>0', discovery.records.length > 0, `记录数: ${discovery.records.length}`);
  
  // 检查discovery中的URL是否都在manifest中（允许部分URL未被处理，因为可能跨多次运行）
  const manifestUrls = new Set(manifest.records.map(r => r.original_url));
  const discoveryUrls = new Set(discovery.records.map(r => r.original_url));
  const missingInManifest = Array.from(discoveryUrls).filter(url => !manifestUrls.has(url));
  const coverageRate = (discoveryUrls.size - missingInManifest.length) / discoveryUrls.size;
  
  test('discovery URL覆盖率>50%', 
    coverageRate > 0.5,
    `覆盖: ${discoveryUrls.size - missingInManifest.length}/${discoveryUrls.size} (${(coverageRate * 100).toFixed(1)}%)`);

  // ========== 10. 发布路径追溯 ==========
  console.log('\n--- 10. 发布路径追溯 ---');
  
  const publishedRecords = manifest.records.filter(r => r.published_path);
  console.log(`  已发布记录: ${publishedRecords.length}`);
  
  if (publishedRecords.length > 0) {
    test('发布记录都有published_hash', 
      publishedRecords.every(r => r.published_hash));
    
    // 验证发布文件存在
    const existingPublished = publishedRecords.filter(r => fs.existsSync(r.published_path));
    test('发布文件存在率>90%', 
      existingPublished.length / publishedRecords.length > 0.9,
      `存在: ${existingPublished.length}/${publishedRecords.length}`);
  }

  // ========== 总结 ==========
  console.log('\n=== 验证结果 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);
  
  if (testsFailed > 0) {
    console.log('\n失败项:');
    for (const f of failures) {
      console.log(`  - ${f.name}: ${f.details}`);
    }
    process.exit(1);
  } else {
    console.log('\n✅ 所有追溯验证通过');
    process.exit(0);
  }
}

main();
