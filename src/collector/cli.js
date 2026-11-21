/**
 * V6MAX 素材采集器 CLI
 * R3-P1-06：完整实现规格要求
 *
 * 命令：
 *   node cli.js discover   -- 发现所有素材 URL
 *   node cli.js collect    -- 下载素材（支持断点恢复、转码、去重）
 *   node cli.js verify     -- 验证已下载素材
 *   node cli.js plan-apply -- 生成映射计划
 *   node cli.js apply      -- 安全应用映射（备份、隔离验证）
 */
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { loadConfig, resolvePath, ensureDir } from './lib/config.js';
import { discoverAll } from './lib/discover.js';
import { Manifest, createRunDir, generateRunId } from './lib/manifest.js';
import { DownloadManager, validateMagic, detectFormat, validateContentType, sha256 } from './lib/http.js';
import { generateDerivatives, validateImage, rasterizeSvg, convertToWebp } from './lib/derive.js';
import { generatePlan, savePlan, applyPlan, generateFailureReport, backupDatabase, generateChangeList, verifyIsolatedDb } from './lib/plan-apply.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const opts = {};
  for (let i = 1; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
      opts[key] = val;
      if (val !== true) i++;
    }
  }
  return { cmd, opts };
}

async function cmdDiscover(config, opts) {
  console.log('=== 发现素材 ===\n');

  const runId = opts['run-id'] || generateRunId();
  const runDir = createRunDir(resolvePath(config, config.outputDir), runId);
  console.log(`Run ID: ${runId}`);
  console.log(`Run Dir: ${runDir}\n`);

  const records = discoverAll(config);
  console.log(`发现记录: ${records.length}`);

  // 按来源统计
  const bySource = {};
  for (const r of records) {
    bySource[r.source_file] = (bySource[r.source_file] || 0) + 1;
  }
  console.log('\n按来源:');
  for (const [src, count] of Object.entries(bySource)) {
    console.log(`  ${src}: ${count}`);
  }

  // 保存 discovery
  const discoveryPath = path.join(runDir, 'discovery.json');
  fs.writeFileSync(discoveryPath, JSON.stringify({ run_id: runId, records }, null, 2));
  console.log(`\n✅ 保存到: ${discoveryPath}`);

  return { runDir, records };
}

async function cmdCollect(config, opts) {
  console.log('=== 采集素材 ===\n');

  // --run 可能是 run-id 或完整路径
  let runDir;
  if (opts['run']) {
    if (path.isAbsolute(opts['run']) || fs.existsSync(opts['run'])) {
      runDir = opts['run'];
    } else {
      runDir = resolvePath(config, config.outputDir, opts['run']);
    }
  } else {
    runDir = resolvePath(config, config.outputDir, opts['run-id'] || generateRunId());
  }
  
  const manifestPath = path.join(runDir, 'manifest.json');
  const discoveryPath = path.join(runDir, 'discovery.json');

  if (!fs.existsSync(discoveryPath)) {
    console.log('未找到 discovery，先执行 discover...');
    // 创建 run 目录
    ensureDir(runDir);
    await cmdDiscover(config, { ...opts, 'run-id': path.basename(runDir), run: runDir });
  }

  const manifest = new Manifest(runDir).load();
  manifest.runId = opts['run-id'] || generateRunId();
  console.log(`已有记录: ${manifest.records.length}`);

  // 加载 discovery 获取待下载列表
  const discovery = JSON.parse(fs.readFileSync(discoveryPath, 'utf8'));
  console.log(`发现记录: ${discovery.records.length}`);

  const dm = new DownloadManager(config.download);
  const assetsDir = path.join(runDir, 'downloads');
  ensureDir(assetsDir);

  // 派生图目录
  const derivativesDir = path.join(runDir, 'derivatives');
  ensureDir(derivativesDir);

  let downloaded = 0;
  let failed = 0;
  let skipped = 0;
  let deduped = 0;
  let derived = 0;

  let processed = 0;
  const total = discovery.records.length;

  for (const record of discovery.records) {
    processed++;
    // 每 10 条保存一次 manifest（增量保存）
    if (processed % 10 === 0) {
      manifest.save();
      console.log(`  进度: ${processed}/${total} (成功: ${downloaded}, 失败: ${failed}, 去重: ${deduped})`);
    }

    // 跳过已下载（需验证文件存在且 hash 匹配）
    const existing = manifest.findRecord(record.entity_type, record.entity_id, record.field);
    if (existing && existing.status === 'downloaded') {
      // 验证文件存在
      if (!fs.existsSync(existing.local_path)) {
        console.log(`  ⚠️ 文件缺失，重新下载: ${existing.local_path}`);
        manifest.addRecord({ ...existing, status: 'failed', error_class: 'file_missing_on_resume' });
        // 继续重新下载
      } else {
        // 验证 hash
        const currentHash = sha256(existing.local_path);
        if (currentHash !== existing.content_sha256) {
          console.log(`  ⚠️ hash 不符，重新下载: ${existing.local_path}`);
          manifest.addRecord({ ...existing, status: 'failed', error_class: 'hash_mismatch_on_resume', old_hash: existing.content_sha256, new_hash: currentHash });
          // 继续重新下载
        } else {
          // 验证图片完整性
          const validation = await validateImage(existing.local_path);
          if (!validation.valid) {
            console.log(`  ⚠️ 图片损坏，重新下载: ${existing.local_path} - ${validation.error}`);
            manifest.addRecord({ ...existing, status: 'failed', error_class: 'corrupted_on_resume', validation_error: validation.error });
            // 继续重新下载
          } else {
            skipped++;
            continue;
          }
        }
      }
    }

    // 跳过无效 URL
    if (!record.original_url || record.original_url.indexOf('http') !== 0) {
      manifest.addRecord({
        ...record,
        status: 'invalid_url',
        error_class: 'invalid_url',
        attempts: (existing?.attempts || 0) + 1,
        fetched_at: new Date().toISOString(),
      });
      failed++;
      continue;
    }

    // 文件名：entity_type-entity_id-field-hash.ext
    const urlHash = crypto.createHash('md5').update(record.original_url).digest('hex').substring(0, 8);
    const ext = path.extname(new URL(record.original_url).pathname) || '.jpg';
    const filename = `${record.entity_type}-${record.entity_id}-${record.field}-${urlHash}${ext}`;
    const destPath = path.join(assetsDir, filename);

    console.log(`  [${processed}/${total}] 下载: ${record.original_url.substring(0, 60)}...`);

    const result = await dm.download(record.original_url, destPath);

    const manifestRecord = {
      ...record,
      local_path: destPath,
      attempts: (existing?.attempts || 0) + 1,
      fetched_at: new Date().toISOString(),
    };

    if (result.success) {
      // 检测真实格式
      const detected = detectFormat(destPath);
      const magic = validateMagic(destPath, detected || '');
      const ctCheck = validateContentType(result.contentType, detected);

      if (!magic.valid) {
        manifestRecord.status = 'invalid_type';
        manifestRecord.error_class = 'magic_mismatch';
        manifestRecord.detected_format = detected;
        fs.unlinkSync(destPath);
        failed++;
      } else if (!ctCheck.valid) {
        manifestRecord.status = 'invalid_type';
        manifestRecord.error_class = 'content_type_mismatch';
        manifestRecord.content_type = result.contentType;
        manifestRecord.detected_format = detected;
        fs.unlinkSync(destPath);
        failed++;
      } else {
        // 计算 SHA256
        const hash = sha256(destPath);
        manifestRecord.content_sha256 = hash;
        manifestRecord.detected_format = detected;
        manifestRecord.content_length = result.contentLength;
        manifestRecord.content_type = result.contentType;

        // 内容去重检查
        const duplicate = manifest.findByContentHash(hash);
        if (duplicate && duplicate.local_path !== destPath) {
          manifestRecord.status = 'deduped';
          manifestRecord.deduped_from = duplicate.local_path;
          manifestRecord.content_sha256 = hash;
          deduped++;
          // 删除重复文件
          fs.unlinkSync(destPath);
          manifestRecord.local_path = duplicate.local_path;
        } else {
          manifestRecord.status = 'downloaded';
          downloaded++;
        }

        // 生成派生图（仅对成功下载且非重复的）
        if (manifestRecord.status === 'downloaded' && config.derivative) {
          try {
            // R6-P1-03: 先转换为webp并发布到assets/images
            if (detected !== 'image/svg+xml') {
              const imagesDir = path.resolve(config.projectRoot, 'assets/images');
              const webpResult = await convertToWebp(destPath, imagesDir, {
                quality: config.derivative.quality || 85,
              });
              
              if (webpResult.status === 'published' || webpResult.status === 'existing') {
                manifestRecord.published_path = webpResult.path;
                manifestRecord.published_hash = webpResult.hash;
                console.log(`    📦 已发布: ${webpResult.path}`);
              } else if (webpResult.status === 'conflict') {
                console.warn(`    ⚠️ 发布冲突: ${webpResult.path}`);
              } else {
                console.warn(`    ⚠️ 发布失败: ${webpResult.error}`);
              }
            }
            
            // SVG 安全栅格化
            if (detected === 'image/svg+xml') {
              const rasterPath = path.join(derivativesDir, `${path.basename(destPath, path.extname(destPath))}.png`);
              const rasterResult = await rasterizeSvg(destPath, rasterPath, 800);
              if (rasterResult.success) {
                manifestRecord.derivatives = [{ type: 'rasterized', path: rasterPath }];
                derived++;
              }
            } else {
              const derivatives = await generateDerivatives(destPath, derivativesDir, config.derivative);
              manifestRecord.derivatives = derivatives;
              derived += derivatives.length;
            }
          } catch (e) {
            console.warn(`⚠️ Failed to generate derivatives: ${e.message}`);
          }
        }
      }
    } else {
      manifestRecord.status = result.error === 'forbidden' ? 'forbidden' :
                               result.error === 'not_found' ? 'not_found' :
                               result.error === 'rate_limited' ? 'rate_limited' :
                               result.error === 'html_response' ? 'html_response' :
                               result.error === 'redirect' ? 'redirect' : 'failed';
      manifestRecord.error_class = result.error;
      manifestRecord.http_status = result.httpStatus;
      if (result.contentType) manifestRecord.content_type = result.contentType;
      failed++;
    }

    manifest.addRecord(manifestRecord);
  }

  manifest.save();

  const stats = manifest.getStats();
  console.log(`\n=== 采集结果 ===`);
  console.log(`下载成功: ${downloaded}`);
  console.log(`内容去重: ${deduped}`);
  console.log(`跳过（已存在）: ${skipped}`);
  console.log(`失败: ${failed}`);
  console.log(`派生图: ${derived}`);
  console.log(`唯一内容: ${stats.unique_content}`);
  console.log(`Manifest: ${manifestPath}`);
}

async function cmdVerify(config, opts) {
  console.log('=== 验证素材 ===\n');

  // --run 可能是 run-id 或完整路径
  let runDir;
  if (opts['run']) {
    if (path.isAbsolute(opts['run']) || fs.existsSync(opts['run'])) {
      runDir = opts['run'];
    } else {
      runDir = resolvePath(config, config.outputDir, opts['run']);
    }
  } else {
    console.error('请指定 --run <run-id>');
    process.exit(1);
  }

  const manifest = new Manifest(runDir).load();
  const stats = manifest.getStats();
  console.log('统计:', stats);

  let verified = 0;
  let invalid = 0;
  let fixed = 0;
  const invalidRecords = [];

  for (const record of manifest.getByStatus('downloaded')) {
    if (!fs.existsSync(record.local_path)) {
      console.log(`  ❌ 文件缺失: ${record.local_path}`);
      invalid++;
      invalidRecords.push({ ...record, verify_error: 'file_missing' });
      continue;
    }

    const currentHash = sha256(record.local_path);
    if (currentHash !== record.content_sha256) {
      console.log(`  ❌ hash 不符: ${record.local_path}`);
      invalid++;
      invalidRecords.push({ ...record, verify_error: 'hash_mismatch', expected_hash: record.content_sha256, actual_hash: currentHash });
      continue;
    }

    // 验证图片完整性
    const validation = await validateImage(record.local_path);
    if (!validation.valid) {
      console.log(`  ❌ 图片损坏: ${record.local_path} - ${validation.error}`);
      invalid++;
      invalidRecords.push({ ...record, verify_error: 'corrupted', validation_error: validation.error });
      continue;
    }

    verified++;
  }

  console.log(`\n验证通过: ${verified}`);
  console.log(`验证失败: ${invalid}`);
  console.log(`已修复: ${fixed}`);

  // 保存验证报告
  const reportPath = path.join(runDir, 'verify-report.json');
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    verified,
    invalid,
    fixed,
    invalid_records: invalidRecords,
  }, null, 2));
  console.log(`验证报告: ${reportPath}`);

  return { verified, invalid, fixed, invalidRecords };
}

async function cmdPlanApply(config, opts) {
  console.log('=== 生成映射计划 ===\n');

  // --run 可能是 run-id 或完整路径
  let runDir;
  if (opts['run']) {
    if (path.isAbsolute(opts['run']) || fs.existsSync(opts['run'])) {
      runDir = opts['run'];
    } else {
      runDir = resolvePath(config, config.outputDir, opts['run']);
    }
  } else {
    console.error('请指定 --run <run-id>');
    process.exit(1);
  }

  const sourceGoodsPath = resolvePath(config, config.sources.source_goods);
  const plan = generatePlan(runDir, sourceGoodsPath);
  console.log(`映射计划: ${plan.length} 条`);

  const planPath = savePlan(runDir, plan);
  console.log(`保存到: ${planPath}`);

  // 失败报告
  const failureReport = generateFailureReport(runDir);
  console.log(`\n失败记录: ${failureReport.total}`);
  for (const [err, count] of Object.entries(failureReport.byError)) {
    console.log(`  ${err}: ${count}`);
  }

  // Dry-run模式：预览计划详情
  if (opts['dry-run']) {
    console.log('\n=== [DRY-RUN] 计划预览 ===');
    console.log(`总映射条目: ${plan.length}`);
    
    // 按来源统计
    const bySource = {};
    for (const item of plan) {
      const src = item.source_url ? new URL(item.source_url).hostname : 'unknown';
      bySource[src] = (bySource[src] || 0) + 1;
    }
    console.log('\n按来源主机:');
    for (const [host, count] of Object.entries(bySource).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${host}: ${count}`);
    }

    // 按实体类型统计
    const byEntity = {};
    for (const item of plan) {
      byEntity[item.entity_type] = (byEntity[item.entity_type] || 0) + 1;
    }
    console.log('\n按实体类型:');
    for (const [type, count] of Object.entries(byEntity)) {
      console.log(`  ${type}: ${count}`);
    }

    // 文件存在性检查
    let fileExists = 0;
    let fileMissing = 0;
    for (const item of plan) {
      if (item.local_path && fs.existsSync(item.local_path)) {
        fileExists++;
      } else {
        fileMissing++;
      }
    }
    console.log(`\n文件存在性:`);
    console.log(`  存在: ${fileExists}`);
    console.log(`  缺失: ${fileMissing}`);

    console.log('\n[DRY-RUN] 未执行任何数据库操作');
  }
}

async function cmdApply(config, opts) {
  console.log('=== 安全应用映射 ===\n');

  // --run 可能是 run-id 或完整路径
  let runDir;
  if (opts['run']) {
    if (path.isAbsolute(opts['run']) || fs.existsSync(opts['run'])) {
      runDir = opts['run'];
    } else {
      runDir = resolvePath(config, config.outputDir, opts['run']);
    }
  } else {
    console.error('请指定 --run <run-id>');
    process.exit(1);
  }

  // 使用 API 目录的 better-sqlite3
  const apiDir = path.resolve(__dirname, '../api');
  const require = createRequire(pathToFileURL(path.join(apiDir, 'index.js')));
  const Database = require('better-sqlite3');
  const dbPath = opts['db'] || resolvePath(config, 'database/v6max.db');
  const db = new Database(dbPath, { readonly: false });

  const planPath = path.join(runDir, 'plan.json');
  if (!fs.existsSync(planPath)) {
    console.log('未找到 plan.json，先生成计划...');
    await cmdPlanApply(config, opts);
  }

  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8')).plan;
  console.log(`应用 ${plan.length} 条映射...`);

  // 备份数据库
  if (!opts['dry-run']) {
    const backupDir = path.join(runDir, 'backups');
    const backupPath = backupDatabase(dbPath, backupDir);
    console.log(`数据库备份: ${backupPath}`);
  }

  // 应用计划
  const stats = applyPlan(db, plan, { dryRun: opts['dry-run'] });
  console.log(`\n应用结果:`);
  console.log(`  更新: ${stats.updated}`);
  console.log(`  跳过: ${stats.skipped}`);
  console.log(`  失败: ${stats.failed}`);

  // 生成变更清单
  const changeListPath = generateChangeList(stats, runDir);
  console.log(`  变更清单: ${changeListPath}`);

  // 隔离验证
  if (!opts['dry-run'] && stats.updated > 0) {
    console.log('\n=== 隔离库验证 ===');
    const verifyResults = verifyIsolatedDb(dbPath, plan);
    console.log(`  验证通过: ${verifyResults.verified}/${verifyResults.total}`);
    console.log(`  不匹配: ${verifyResults.mismatched}`);
    console.log(`  缺失: ${verifyResults.missing}`);

    if (verifyResults.mismatched > 0 || verifyResults.missing > 0) {
      console.error('❌ 隔离验证失败！');
      process.exit(1);
    }
  }

  db.close();
}

async function cmdUpdateImageMap(config, opts) {
  console.log('=== 更新image_map ===\n');
  
  let runDir;
  if (opts['run']) {
    if (path.isAbsolute(opts['run']) || fs.existsSync(opts['run'])) {
      runDir = opts['run'];
    } else {
      runDir = resolvePath(config, config.outputDir, opts['run']);
    }
  } else {
    console.error('请指定 --run <run-id>');
    process.exit(1);
  }
  
  const manifestPath = path.join(runDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error(`manifest.json不存在: ${manifestPath}`);
    process.exit(1);
  }
  
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const imageMapPath = path.resolve(config.projectRoot, 'assets/data/image_map.json');
  
  let imageMap = {};
  if (fs.existsSync(imageMapPath)) {
    imageMap = JSON.parse(fs.readFileSync(imageMapPath, 'utf8'));
    console.log(`现有image_map条目: ${Object.keys(imageMap).length}`);
  }
  
  let updated = 0;
  let skipped = 0;
  let missing = 0;
  
  for (const record of manifest.records) {
    if (record.status === 'downloaded' && record.published_path) {
      const relPath = path.relative(config.projectRoot, record.published_path).replace(/\\/g, '/');
      if (!imageMap[record.original_url]) {
        imageMap[record.original_url] = relPath;
        updated++;
      } else {
        skipped++;
      }
    } else if (record.status === 'downloaded' && !record.published_path) {
      missing++;
    }
  }
  
  console.log(`更新: ${updated}`);
  console.log(`跳过: ${skipped}`);
  console.log(`未发布: ${missing}`);
  
  if (!opts['dry-run'] && updated > 0) {
    fs.writeFileSync(imageMapPath, JSON.stringify(imageMap, null, 2));
    console.log(`\n✅ image_map已更新: ${imageMapPath}`);
    console.log(`   总条目: ${Object.keys(imageMap).length}`);
  } else if (opts['dry-run']) {
    console.log(`\n[DRY-RUN] image_map将更新 ${updated} 条`);
  }
}

async function main() {
  // 全局超时保护（30 分钟）
  const globalTimeout = setTimeout(() => {
    console.error('❌ 全局超时（30分钟），强制退出');
    process.exit(1);
  }, 30 * 60 * 1000);

  const { cmd, opts } = parseArgs();
  const config = loadConfig(opts.config);

  switch (cmd) {
    case 'discover':
      await cmdDiscover(config, opts);
      break;
    case 'collect':
      await cmdCollect(config, opts);
      break;
    case 'verify':
      await cmdVerify(config, opts);
      break;
    case 'plan-apply':
      await cmdPlanApply(config, opts);
      break;
    case 'apply':
      await cmdApply(config, opts);
      break;
    case 'update-image-map':
      await cmdUpdateImageMap(config, opts);
      break;
    default:
      console.log('用法: node cli.js <discover|collect|verify|plan-apply|apply|update-image-map> [options]');
      process.exit(1);
  }

  clearTimeout(globalTimeout);
}

main().catch(e => {
  console.error('错误:', e.message);
  process.exit(1);
});
