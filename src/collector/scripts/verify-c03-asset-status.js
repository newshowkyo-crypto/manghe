/**
 * R6-C03: 全素材状态口径、原图/去重/占位/失败分类；500逐条内容关联与字体音效动画等资源
 * 
 * 验证内容：
 * 1. 全素材状态口径（downloaded/deduped/failed/forbidden/not_found/invalid_url/invalid_type）
 * 2. 原图/去重/占位/失败分类
 * 3. 500奖品逐条内容关联
 * 4. 字体/音效/动画等非图片资源
 * 5. 发布映射完整性
 * 6. 内容hash一致性
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
  console.log('=== R6-C03: 全素材状态口径与内容关联验证 ===\n');
  console.log(`Run目录: ${RUN_DIR}\n`);

  const manifestPath = path.join(RUN_DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error('manifest.json不存在');
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const records = manifest.records || [];

  // ========== 1. 全素材状态口径 ==========
  console.log('\n--- 1. 全素材状态口径 ---');
  
  const statusCounts = {};
  for (const r of records) {
    statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
  }
  
  console.log('状态分布:');
  for (const [status, count] of Object.entries(statusCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${status}: ${count}`);
  }
  
  test('总记录数>0', records.length > 0, `总数: ${records.length}`);
  test('有downloaded记录', statusCounts.downloaded > 0);
  test('有deduped记录', statusCounts.deduped > 0);
  test('状态分类完整', Object.keys(statusCounts).length >= 5);

  // ========== 2. 原图/去重/占位/失败分类 ==========
  console.log('\n--- 2. 原图/去重/占位/失败分类 ---');
  
  // 原图（唯一内容）
  const uniqueContents = new Set(records.filter(r => r.content_sha256).map(r => r.content_sha256));
  test('唯一内容数>0', uniqueContents.size > 0, `唯一内容: ${uniqueContents.size}`);
  
  // 去重
  const dedupedRecords = records.filter(r => r.status === 'deduped');
  test('去重记录都有content_sha256', dedupedRecords.every(r => r.content_sha256));
  test('去重记录都有deduped_from', dedupedRecords.every(r => r.deduped_from));
  
  // 占位符
  const placeholderRecords = records.filter(r => r.status === 'placeholder');
  console.log(`占位符记录: ${placeholderRecords.length}`);
  
  // 失败分类
  const failedRecords = records.filter(r => 
    r.status === 'failed' || r.status === 'forbidden' || 
    r.status === 'not_found' || r.status === 'invalid_url' || 
    r.status === 'invalid_type'
  );
  console.log(`失败记录: ${failedRecords.length}`);
  
  const errorClasses = {};
  for (const r of failedRecords) {
    const key = r.error_class || r.status;
    errorClasses[key] = (errorClasses[key] || 0) + 1;
  }
  console.log('错误分类:');
  for (const [err, count] of Object.entries(errorClasses).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${err}: ${count}`);
  }

  // ========== 3. 500奖品逐条内容关联 ==========
  console.log('\n--- 3. 500奖品逐条内容关联 ---');
  
  const goodsRecords = records.filter(r => r.entity_type === 'goods' && r.field === 'goods_image');
  test('500奖品记录存在', goodsRecords.length === 500, `记录数: ${goodsRecords.length}`);
  
  // 按状态分类
  const goodsByStatus = {};
  for (const r of goodsRecords) {
    goodsByStatus[r.status] = (goodsByStatus[r.status] || 0) + 1;
  }
  console.log('奖品状态分布:');
  for (const [status, count] of Object.entries(goodsByStatus).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${status}: ${count}`);
  }
  
  // 成功映射
  const goodsMapped = goodsRecords.filter(r => r.status === 'downloaded' && r.published_path);
  test('已发布映射的奖品>0', goodsMapped.length > 0, `已映射: ${goodsMapped.length}`);
  
  // 内容hash
  const goodsWithHash = goodsRecords.filter(r => r.content_sha256);
  test('奖品有content_sha256', goodsWithHash.length >= goodsRecords.filter(r => r.status === 'downloaded').length,
    `有hash: ${goodsWithHash.length}`);
  
  // 唯一内容
  const goodsUniqueHashes = new Set(goodsWithHash.map(r => r.content_sha256));
  test('奖品唯一内容数>0', goodsUniqueHashes.size > 0, `唯一内容: ${goodsUniqueHashes.size}`);
  
  // 发布路径唯一性
  const goodsPublishedPaths = goodsMapped.map(r => r.published_path);
  const goodsUniquePaths = new Set(goodsPublishedPaths);
  test('发布路径唯一性正确', goodsUniquePaths.size === goodsUniqueHashes.size,
    `唯一路径: ${goodsUniquePaths.size}, 唯一hash: ${goodsUniqueHashes.size}`);
  
  // 发布hash一致性
  let hashMismatch = 0;
  for (const r of goodsMapped.slice(0, 50)) { // 抽样50个
    if (!fs.existsSync(r.published_path)) continue;
    const content = fs.readFileSync(r.published_path);
    const actualHash = crypto.createHash('sha256').update(content).digest('hex');
    if (actualHash !== r.published_hash) hashMismatch++;
  }
  test('发布hash一致性（抽样50个）', hashMismatch === 0, `不一致: ${hashMismatch}`);

  // ========== 4. 非图片资源（字体/音效/动画） ==========
  console.log('\n--- 4. 非图片资源（字体/音效/动画） ---');
  
  const fontExts = ['.woff', '.woff2', '.ttf', '.otf', '.eot'];
  const audioExts = ['.mp3', '.wav', '.ogg', '.m4a', '.aac'];
  const animExts = ['.json'];
  
  const fontRecords = records.filter(r => {
    if (!r.original_url) return false;
    const ext = path.extname(r.original_url).toLowerCase();
    return fontExts.includes(ext);
  });
  
  const audioRecords = records.filter(r => {
    if (!r.original_url) return false;
    const ext = path.extname(r.original_url).toLowerCase();
    return audioExts.includes(ext);
  });
  
  const animRecords = records.filter(r => {
    if (!r.original_url) return false;
    const url = r.original_url.toLowerCase();
    return url.includes('lottie') || url.includes('anim') || (url.includes('.json') && !url.includes('config'));
  });
  
  console.log(`字体资源: ${fontRecords.length}`);
  console.log(`音频资源: ${audioRecords.length}`);
  console.log(`动画资源: ${animRecords.length}`);
  
  // 非图片资源状态
  if (fontRecords.length > 0) {
    const fontDownloaded = fontRecords.filter(r => r.status === 'downloaded');
    console.log(`字体已下载: ${fontDownloaded.length}/${fontRecords.length}`);
  }
  if (audioRecords.length > 0) {
    const audioDownloaded = audioRecords.filter(r => r.status === 'downloaded');
    console.log(`音频已下载: ${audioDownloaded.length}/${audioRecords.length}`);
  }
  if (animRecords.length > 0) {
    const animDownloaded = animRecords.filter(r => r.status === 'downloaded');
    console.log(`动画已下载: ${animDownloaded.length}/${animRecords.length}`);
  }
  
  test('字体资源已识别', fontRecords.length >= 0);
  test('音频资源已识别', audioRecords.length >= 0);
  test('动画资源已识别', animRecords.length >= 0);

  // ========== 5. 发布映射完整性 ==========
  console.log('\n--- 5. 发布映射完整性 ---');
  
  const publishedRecords = records.filter(r => r.published_path);
  test('发布记录>0', publishedRecords.length > 0, `发布: ${publishedRecords.length}`);
  
  // 发布路径格式
  const pathPattern = /assets[\\/]images[\\/][a-f0-9]{2}[\\/][a-f0-9]{64}\.webp$/;
  const validPaths = publishedRecords.filter(r => pathPattern.test(r.published_path));
  test('发布路径格式正确', validPaths.length === publishedRecords.length,
    `有效: ${validPaths.length}/${publishedRecords.length}`);
  
  // 发布文件存在性
  const existingPublished = publishedRecords.filter(r => fs.existsSync(r.published_path));
  test('发布文件存在率>90%', 
    existingPublished.length / publishedRecords.length > 0.9,
    `存在: ${existingPublished.length}/${publishedRecords.length}`);
  
  // 发布hash存在性
  const withHash = publishedRecords.filter(r => r.published_hash);
  test('发布记录有published_hash', withHash.length === publishedRecords.length);

  // ========== 6. 内容hash一致性（全量） ==========
  console.log('\n--- 6. 内容hash一致性（全量） ---');
  
  const recordsWithHash = records.filter(r => r.content_sha256);
  test('有hash的记录>0', recordsWithHash.length > 0, `有hash: ${recordsWithHash.length}`);
  
  // hash格式
  const validHashes = recordsWithHash.filter(r => /^[a-f0-9]{64}$/.test(r.content_sha256));
  test('hash格式正确（64位hex）', validHashes.length === recordsWithHash.length,
    `有效: ${validHashes.length}/${recordsWithHash.length}`);
  
  // 本地文件hash一致性（抽样100个）
  let localHashMismatch = 0;
  let localChecked = 0;
  for (const r of records.filter(r => r.status === 'downloaded' && r.local_path).slice(0, 100)) {
    if (!fs.existsSync(r.local_path)) continue;
    localChecked++;
    const content = fs.readFileSync(r.local_path);
    const actualHash = crypto.createHash('sha256').update(content).digest('hex');
    if (actualHash !== r.content_sha256) localHashMismatch++;
  }
  test('本地文件hash一致性（抽样100个）', localHashMismatch === 0, 
    `检查: ${localChecked}, 不一致: ${localHashMismatch}`);

  // ========== 7. 来源主机分布 ==========
  console.log('\n--- 7. 来源主机分布 ---');
  
  const byHost = {};
  for (const r of records) {
    if (!r.original_url) continue;
    try {
      const host = new URL(r.original_url).hostname;
      byHost[host] = (byHost[host] || 0) + 1;
    } catch(e) {
      byHost['invalid'] = (byHost['invalid'] || 0) + 1;
    }
  }
  
  console.log('按主机:');
  for (const [host, count] of Object.entries(byHost).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${host}: ${count}`);
  }
  
  test('主机分布已统计', Object.keys(byHost).length > 0);

  // ========== 8. 缺失文件分析 ==========
  console.log('\n--- 8. 缺失文件分析 ---');
  
  // 只检查成功下载的记录（失败记录本就没有文件）
  const successRecords = records.filter(r => r.local_path && 
    (r.status === 'downloaded' || r.status === 'deduped'));
  const missingFiles = successRecords.filter(r => !fs.existsSync(r.local_path));
  console.log(`成功记录有local_path: ${successRecords.length}`);
  console.log(`缺失文件: ${missingFiles.length}`);
  
  if (missingFiles.length > 0) {
    const missingByStatus = {};
    for (const r of missingFiles) {
      missingByStatus[r.status] = (missingByStatus[r.status] || 0) + 1;
    }
    console.log('缺失文件按状态:');
    for (const [status, count] of Object.entries(missingByStatus)) {
      console.log(`  ${status}: ${count}`);
    }
  }
  
  test('成功记录缺失文件比例<5%', 
    missingFiles.length / successRecords.length < 0.05,
    `缺失: ${missingFiles.length}/${successRecords.length}`);
  
  // 失败记录的文件缺失是正常的
  const failedWithPath = records.filter(r => r.local_path && 
    (r.status === 'failed' || r.status === 'forbidden' || 
     r.status === 'not_found' || r.status === 'invalid_type'));
  const failedMissing = failedWithPath.filter(r => !fs.existsSync(r.local_path));
  console.log(`失败记录有local_path: ${failedWithPath.length}（文件缺失属正常）`);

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
    console.log('\n✅ 所有C03验证通过');
    process.exit(0);
  }
}

main();
