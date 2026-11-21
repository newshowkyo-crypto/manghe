/**
 * R6-P1-03: 修复现有manifest的发布映射
 * 
 * 功能：
 * 1. 为已下载的文件生成webp并发布到assets/images
 * 2. 更新manifest记录添加published_path
 * 3. 更新image_map.json
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const IMAGES_DIR = path.join(PROJECT_ROOT, 'assets/images');
const IMAGE_MAP_PATH = path.join(PROJECT_ROOT, 'assets/data/image_map.json');
const RUNS_DIR = path.join(PROJECT_ROOT, 'assets/runs');

async function main() {
  console.log('=== R6-P1-03: 修复现有manifest发布映射 ===\n');
  
  const runId = process.argv[2];
  if (!runId) {
    console.error('请指定run-id');
    process.exit(1);
  }
  
  const runDir = path.join(RUNS_DIR, runId);
  const manifestPath = path.join(runDir, 'manifest.json');
  
  if (!fs.existsSync(manifestPath)) {
    console.error(`manifest.json不存在: ${manifestPath}`);
    process.exit(1);
  }
  
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  console.log(`Run ID: ${runId}`);
  console.log(`Manifest记录: ${manifest.records.length}`);
  
  // 动态导入sharp
  const apiDir = path.resolve(__dirname, '../../api');
  const sharp = require(path.join(apiDir, 'node_modules', 'sharp'));
  const crypto = require('crypto');
  
  // 加载现有image_map
  let imageMap = {};
  if (fs.existsSync(IMAGE_MAP_PATH)) {
    imageMap = JSON.parse(fs.readFileSync(IMAGE_MAP_PATH, 'utf8'));
    console.log(`现有image_map条目: ${Object.keys(imageMap).length}`);
  }
  
  const stats = {
    processed: 0,
    published: 0,
    existing: 0,
    conflict: 0,
    error: 0,
    missing: 0,
    mapUpdated: 0,
  };
  
  const errors = [];
  
  for (const record of manifest.records) {
    if (record.status !== 'downloaded') continue;
    
    stats.processed++;
    
    if (!fs.existsSync(record.local_path)) {
      stats.missing++;
      continue;
    }
    
    // 如果已经发布过，跳过
    if (record.published_path && fs.existsSync(record.published_path)) {
      stats.existing++;
      continue;
    }
    
    try {
      // 转换为webp到临时文件
      const tempPath = path.join(IMAGES_DIR, `.temp-${Date.now()}-${Math.random().toString(36).substring(2)}.webp`);
      
      await sharp(record.local_path)
        .toFormat('webp', { quality: 85 })
        .toFile(tempPath);
      
      // 计算内容hash
      const content = fs.readFileSync(tempPath);
      const hash = crypto.createHash('sha256').update(content).digest('hex');
      
      // 按hash前2位分目录
      const subdir = hash.substring(0, 2);
      const finalDir = path.join(IMAGES_DIR, subdir);
      if (!fs.existsSync(finalDir)) {
        fs.mkdirSync(finalDir, { recursive: true });
      }
      
      const finalPath = path.join(finalDir, `${hash}.webp`);
      
      if (fs.existsSync(finalPath)) {
        const existingHash = crypto.createHash('sha256').update(fs.readFileSync(finalPath)).digest('hex');
        if (existingHash === hash) {
          fs.unlinkSync(tempPath);
          record.published_path = finalPath;
          record.published_hash = hash;
          stats.existing++;
        } else {
          fs.unlinkSync(tempPath);
          stats.conflict++;
          errors.push({ url: record.original_url, error: 'hash_conflict' });
        }
      } else {
        fs.renameSync(tempPath, finalPath);
        record.published_path = finalPath;
        record.published_hash = hash;
        stats.published++;
      }
      
      // 更新image_map
      if (record.published_path && !imageMap[record.original_url]) {
        const relPath = path.relative(PROJECT_ROOT, record.published_path).replace(/\\/g, '/');
        imageMap[record.original_url] = relPath;
        stats.mapUpdated++;
      }
    } catch (e) {
      stats.error++;
      errors.push({ url: record.original_url, error: e.message });
    }
  }
  
  console.log('\n--- 处理统计 ---');
  console.log(`  处理记录: ${stats.processed}`);
  console.log(`  新发布: ${stats.published}`);
  console.log(`  已存在: ${stats.existing}`);
  console.log(`  冲突: ${stats.conflict}`);
  console.log(`  错误: ${stats.error}`);
  console.log(`  缺失: ${stats.missing}`);
  console.log(`  image_map更新: ${stats.mapUpdated}`);
  
  if (errors.length > 0) {
    console.log('\n--- 错误详情 ---');
    errors.slice(0, 10).forEach(e => {
      console.log(`  ${e.url}: ${e.error}`);
    });
  }
  
  // 保存manifest
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`\n✅ manifest已更新: ${manifestPath}`);
  
  // 保存image_map
  if (stats.mapUpdated > 0) {
    fs.writeFileSync(IMAGE_MAP_PATH, JSON.stringify(imageMap, null, 2));
    console.log(`✅ image_map已更新: ${IMAGE_MAP_PATH}`);
    console.log(`   总条目: ${Object.keys(imageMap).length}`);
  }
  
  console.log('\n✅ 完成');
}

main().catch(e => {
  console.error('错误:', e.message);
  process.exit(1);
});
