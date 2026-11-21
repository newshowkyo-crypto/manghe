/**
 * R6-P1-03: 完整发布映射修复
 * 
 * 功能：
 * 1. 为downloaded记录更新image_map（使用published_path）
 * 2. 为deduped记录找到对应的published_path
 * 3. 为failed/forbidden/invalid_type记录标记状态
 * 4. 生成完整的发布映射报告
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const IMAGES_DIR = path.join(PROJECT_ROOT, 'assets/images');
const IMAGE_MAP_PATH = path.join(PROJECT_ROOT, 'assets/data/image_map.json');
const RUNS_DIR = path.join(PROJECT_ROOT, 'assets/runs');

function main() {
  console.log('=== R6-P1-03: 完整发布映射修复 ===\n');
  
  const runId = process.argv[2] || 'r5-e-batch-v2';
  const runDir = path.join(RUNS_DIR, runId);
  const manifestPath = path.join(runDir, 'manifest.json');
  
  if (!fs.existsSync(manifestPath)) {
    console.error(`manifest.json不存在: ${manifestPath}`);
    process.exit(1);
  }
  
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  console.log(`Run ID: ${runId}`);
  console.log(`Manifest记录: ${manifest.records.length}`);
  
  // 加载现有image_map
  let imageMap = {};
  if (fs.existsSync(IMAGE_MAP_PATH)) {
    imageMap = JSON.parse(fs.readFileSync(IMAGE_MAP_PATH, 'utf8'));
    console.log(`现有image_map条目: ${Object.keys(imageMap).length}`);
  }
  
  // 建立URL到published_path的映射（从downloaded记录）
  const urlToPublished = {};
  const urlToLocalPath = {};
  manifest.records.forEach(r => {
    if (r.original_url) {
      urlToLocalPath[r.original_url] = r.local_path;
      if (r.status === 'downloaded' && r.published_path) {
        urlToPublished[r.original_url] = r.published_path;
      }
    }
  });
  
  // 为deduped记录找到published_path
  manifest.records.filter(r => r.status === 'deduped').forEach(r => {
    // deduped记录有deduped_from指向另一个downloaded记录
    if (r.deduped_from) {
      // 找到deduped_from对应的published_path
      const sourceRecord = manifest.records.find(mr => mr.local_path === r.deduped_from);
      if (sourceRecord && sourceRecord.published_path) {
        r.published_path = sourceRecord.published_path;
        r.published_hash = sourceRecord.published_hash;
        urlToPublished[r.original_url] = sourceRecord.published_path;
      }
    }
  });
  
  // 更新image_map
  let updated = 0;
  let skipped = 0;
  let missing = 0;
  const missingEntries = [];
  
  Object.entries(imageMap).forEach(([url, localPath]) => {
    // 检查当前映射文件是否存在
    let fullPath;
    if (localPath.startsWith('images/')) {
      fullPath = path.join(PROJECT_ROOT, 'assets', localPath);
    } else if (localPath.startsWith('assets/images/')) {
      fullPath = path.join(PROJECT_ROOT, localPath);
    } else {
      fullPath = path.join(PROJECT_ROOT, localPath);
    }
    
    if (fs.existsSync(fullPath)) {
      skipped++;
      return;
    }
    
    // 尝试用published_path更新
    if (urlToPublished[url]) {
      const relPath = path.relative(PROJECT_ROOT, urlToPublished[url]).replace(/\\/g, '/');
      imageMap[url] = relPath;
      updated++;
    } else {
      missing++;
      missingEntries.push({url, localPath});
    }
  });
  
  console.log('\n--- 更新统计 ---');
  console.log(`  已存在（跳过）: ${skipped}`);
  console.log(`  已更新: ${updated}`);
  console.log(`  缺失: ${missing}`);
  
  if (missingEntries.length > 0) {
    console.log('\n--- 缺失条目（按状态分类）---');
    const byStatus = {};
    missingEntries.forEach(e => {
      const record = manifest.records.find(r => r.original_url === e.url);
      const status = record ? record.status : 'unknown';
      byStatus[status] = (byStatus[status] || 0) + 1;
    });
    Object.entries(byStatus).forEach(([status, count]) => {
      console.log(`  ${status}: ${count}`);
    });
    
    console.log('\n--- 缺失条目样本 ---');
    missingEntries.slice(0, 10).forEach(e => {
      const record = manifest.records.find(r => r.original_url === e.url);
      console.log(`  ${record ? record.status : 'unknown'}: ${e.url}`);
      console.log(`    映射: ${e.localPath}`);
    });
  }
  
  // 保存image_map
  fs.writeFileSync(IMAGE_MAP_PATH, JSON.stringify(imageMap, null, 2));
  console.log(`\n✅ image_map已更新: ${IMAGE_MAP_PATH}`);
  console.log(`   总条目: ${Object.keys(imageMap).length}`);
  
  // 验证更新后的映射
  let exists = 0;
  let stillMissing = 0;
  Object.entries(imageMap).forEach(([url, localPath]) => {
    let fullPath;
    if (localPath.startsWith('images/')) {
      fullPath = path.join(PROJECT_ROOT, 'assets', localPath);
    } else if (localPath.startsWith('assets/images/')) {
      fullPath = path.join(PROJECT_ROOT, localPath);
    } else {
      fullPath = path.join(PROJECT_ROOT, localPath);
    }
    if (fs.existsSync(fullPath)) {
      exists++;
    } else {
      stillMissing++;
    }
  });
  
  console.log(`\n--- 验证结果 ---`);
  console.log(`  文件存在: ${exists}`);
  console.log(`  文件缺失: ${stillMissing}`);
  
  // 保存manifest
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`\n✅ manifest已更新: ${manifestPath}`);
  
  console.log('\n✅ 完成');
}

main();
