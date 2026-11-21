import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const run1Path = path.resolve(__dirname, '../../../assets/runs/r5-e-batch/manifest.json');
const run2Path = path.resolve(__dirname, '../../../assets/runs/r5-e-batch-v2/manifest.json');

const manifest1 = JSON.parse(fs.readFileSync(run1Path, 'utf8'));
const manifest2 = JSON.parse(fs.readFileSync(run2Path, 'utf8'));

console.log('=== 双运行对比 ===\n');

console.log('Run 1:', manifest1.run_id);
console.log('Run 2:', manifest2.run_id);

console.log('\n--- 统计对比 ---');
const stats1 = manifest1.stats;
const stats2 = manifest2.stats;

const keys = ['total', 'downloaded', 'deduped', 'unique_content'];
for (const key of keys) {
  const v1 = stats1[key];
  const v2 = stats2[key];
  const match = v1 === v2 ? '✅' : '❌';
  console.log(`  ${match} ${key}: ${v1} vs ${v2}`);
}

console.log('\n--- 内容哈希一致性 ---');
const hash1 = new Map(manifest1.records.filter(r => r.content_sha256).map(r => [r.content_sha256, r]));
const hash2 = new Map(manifest2.records.filter(r => r.content_sha256).map(r => [r.content_sha256, r]));

const commonHashes = [...hash1.keys()].filter(h => hash2.has(h));
const onlyIn1 = [...hash1.keys()].filter(h => !hash2.has(h));
const onlyIn2 = [...hash2.keys()].filter(h => !hash1.has(h));

console.log(`  共同哈希: ${commonHashes.length}`);
console.log(`  仅 Run1: ${onlyIn1.length}`);
console.log(`  仅 Run2: ${onlyIn2.length}`);

if (onlyIn1.length > 0) {
  console.log('\n  仅 Run1 的样本:');
  for (const h of onlyIn1.slice(0, 3)) {
    const r = hash1.get(h);
    console.log(`    ${r.original_url?.substring(0, 60)}... (${r.status})`);
  }
}

if (onlyIn2.length > 0) {
  console.log('\n  仅 Run2 的样本:');
  for (const h of onlyIn2.slice(0, 3)) {
    const r = hash2.get(h);
    console.log(`    ${r.original_url?.substring(0, 60)}... (${r.status})`);
  }
}

console.log('\n--- 稳定性评估 ---');
const stability = commonHashes.length / Math.max(hash1.size, hash2.size);
console.log(`  稳定性: ${(stability * 100).toFixed(1)}%`);
console.log(`  结论: ${stability >= 0.95 ? '✅ 稳定' : stability >= 0.8 ? '⚠️ 基本稳定' : '❌ 不稳定'}`);

console.log('\n--- 增量下载 ---');
const newDownloads = manifest2.records.filter(r => r.status === 'downloaded' && !hash1.has(r.content_sha256));
console.log(`  Run2 新增下载: ${newDownloads.length}`);

console.log('\n--- 重复检测 ---');
const urlCounts = {};
for (const r of manifest2.records) {
  if (r.status === 'downloaded') {
    urlCounts[r.original_url] = (urlCounts[r.original_url] || 0) + 1;
  }
}
const duplicates = Object.entries(urlCounts).filter(([_, count]) => count > 1);
console.log(`  重复 URL: ${duplicates.length}`);
if (duplicates.length > 0) {
  for (const [url, count] of duplicates.slice(0, 3)) {
    console.log(`    ${count}x ${url?.substring(0, 60)}...`);
  }
}

console.log('\n--- 损坏恢复 ---');
const corrupted = manifest2.records.filter(r => r.error_class === 'corrupted_on_resume' || r.error_class === 'hash_mismatch_on_resume' || r.error_class === 'file_missing_on_resume');
console.log(`  损坏记录: ${corrupted.length}`);
