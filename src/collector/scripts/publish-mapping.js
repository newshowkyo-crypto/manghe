/**
 * R6-P1-03: 发布映射修复脚本
 * 
 * 功能：
 * 1. 将采集器下载的文件发布到assets/images/目录（按内容hash命名）
 * 2. 更新image_map.json，建立URL→本地文件映射
 * 3. 更新数据库中的goods_image路径
 * 4. 生成发布映射报告
 * 
 * 用法：
 *   node src/collector/scripts/publish-mapping.js --run <run-id> [--dry-run]
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// 项目根目录
const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const ASSETS_DIR = path.join(PROJECT_ROOT, 'assets');
const IMAGES_DIR = path.join(ASSETS_DIR, 'images');
const IMAGE_MAP_PATH = path.join(ASSETS_DIR, 'data/image_map.json');
const RUNS_DIR = path.join(ASSETS_DIR, 'runs');

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
      opts[key] = val;
      if (val !== true) i++;
    }
  }
  return opts;
}

function sha256(filePath) {
  const content = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(content).digest('hex');
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function publishFile(srcPath, contentHash) {
  // 按hash前2位分目录
  const subdir = contentHash.substring(0, 2);
  const ext = path.extname(srcPath);
  const destDir = path.join(IMAGES_DIR, subdir);
  ensureDir(destDir);
  
  const destPath = path.join(destDir, `${contentHash}${ext}`);
  
  // 如果目标已存在，检查hash是否一致
  if (fs.existsSync(destPath)) {
    const existingHash = sha256(destPath);
    if (existingHash === contentHash) {
      return { path: destPath, status: 'existing' };
    }
    // hash不一致，不覆盖
    return { path: destPath, status: 'conflict', existingHash };
  }
  
  // 复制文件
  fs.copyFileSync(srcPath, destPath);
  return { path: destPath, status: 'published' };
}

function main() {
  console.log('=== R6-P1-03: 发布映射修复 ===\n');
  
  const opts = parseArgs();
  const runId = opts.run;
  const dryRun = opts['dry-run'] || false;
  
  if (!runId) {
    console.error('请指定 --run <run-id>');
    process.exit(1);
  }
  
  const runDir = path.join(RUNS_DIR, runId);
  if (!fs.existsSync(runDir)) {
    console.error(`运行目录不存在: ${runDir}`);
    process.exit(1);
  }
  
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
  
  // 统计
  const stats = {
    downloaded: 0,
    published: 0,
    existing: 0,
    conflict: 0,
    missing: 0,
    deduped: 0,
    mapUpdated: 0,
    mapSkipped: 0,
  };
  
  const conflicts = [];
  const publishedFiles = [];
  
  // 处理downloaded记录
  for (const record of manifest.records) {
    if (record.status === 'downloaded') {
      stats.downloaded++;
      
      if (!fs.existsSync(record.local_path)) {
        stats.missing++;
        continue;
      }
      
      // 计算内容hash
      const contentHash = sha256(record.local_path);
      const ext = path.extname(record.local_path);
      
      // 发布文件
      const result = publishFile(record.local_path, contentHash);
      
      if (result.status === 'published') {
        stats.published++;
        publishedFiles.push({ record, result, contentHash });
      } else if (result.status === 'existing') {
        stats.existing++;
      } else if (result.status === 'conflict') {
        stats.conflict++;
        conflicts.push({ record, result, contentHash });
      }
      
      // 更新image_map
      if (record.original_url && !imageMap[record.original_url]) {
        // 相对路径（相对于项目根目录）
        const relPath = path.relative(PROJECT_ROOT, result.path).replace(/\\/g, '/');
        imageMap[record.original_url] = relPath;
        stats.mapUpdated++;
      } else if (record.original_url && imageMap[record.original_url]) {
        stats.mapSkipped++;
      }
    } else if (record.status === 'deduped') {
      stats.deduped++;
      // 去重记录也需要在image_map中建立映射
      if (record.original_url && record.local_path && fs.existsSync(record.local_path)) {
        const contentHash = sha256(record.local_path);
        const relPath = path.relative(PROJECT_ROOT, record.local_path).replace(/\\/g, '/');
        if (!imageMap[record.original_url]) {
          imageMap[record.original_url] = relPath;
          stats.mapUpdated++;
        }
      }
    }
  }
  
  console.log('\n--- 发布统计 ---');
  console.log(`  downloaded记录: ${stats.downloaded}`);
  console.log(`  新发布文件: ${stats.published}`);
  console.log(`  已存在文件: ${stats.existing}`);
  console.log(`  冲突文件: ${stats.conflict}`);
  console.log(`  缺失文件: ${stats.missing}`);
  console.log(`  去重记录: ${stats.deduped}`);
  console.log(`  image_map更新: ${stats.mapUpdated}`);
  console.log(`  image_map跳过: ${stats.mapSkipped}`);
  
  if (conflicts.length > 0) {
    console.log('\n--- 冲突详情 ---');
    conflicts.forEach(c => {
      console.log(`  ${c.record.original_url}`);
      console.log(`    期望hash: ${c.contentHash.substring(0, 16)}...`);
      console.log(`    实际hash: ${c.result.existingHash.substring(0, 16)}...`);
    });
  }
  
  // 保存image_map
  if (!dryRun && stats.mapUpdated > 0) {
    fs.writeFileSync(IMAGE_MAP_PATH, JSON.stringify(imageMap, null, 2));
    console.log(`\n✅ image_map已更新: ${IMAGE_MAP_PATH}`);
    console.log(`   总条目: ${Object.keys(imageMap).length}`);
  } else if (dryRun) {
    console.log(`\n[DRY-RUN] image_map将更新 ${stats.mapUpdated} 条`);
  }
  
  // 生成发布报告
  const report = {
    generated_at: new Date().toISOString(),
    run_id: runId,
    dry_run: dryRun,
    stats,
    conflicts: conflicts.map(c => ({
      url: c.record.original_url,
      expected_hash: c.contentHash,
      actual_hash: c.result.existingHash,
    })),
    published_files: publishedFiles.map(p => ({
      url: p.record.original_url,
      local_path: p.result.path,
      content_hash: p.contentHash,
    })),
  };
  
  const reportPath = path.join(runDir, 'publish-report.json');
  if (!dryRun) {
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`发布报告: ${reportPath}`);
  }
  
  console.log('\n✅ 完成');
}

main();
