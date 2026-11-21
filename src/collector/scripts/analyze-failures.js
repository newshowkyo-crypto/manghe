import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.resolve(__dirname, '../../../assets/runs/r5-e-batch/manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const failures = manifest.records.filter(r => r.status !== 'downloaded' && r.status !== 'deduped');
const byError = {};
const byHost = {};

for (const r of failures) {
  const error = r.error_class || r.status;
  byError[error] = (byError[error] || 0) + 1;
  
  try {
    const url = new URL(r.original_url);
    byHost[url.hostname] = (byHost[url.hostname] || 0) + 1;
  } catch (e) {
    byHost['invalid'] = (byHost['invalid'] || 0) + 1;
  }
}

console.log('=== 失败记录分析 ===\n');
console.log('按错误类型:');
for (const [err, count] of Object.entries(byError).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${err}: ${count}`);
}

console.log('\n按主机:');
for (const [host, count] of Object.entries(byHost).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${host}: ${count}`);
}

console.log('\n=== host_not_allowed 详细 ===');
const hostNotAllowed = failures.filter(r => r.error_class === 'host_not_allowed');
const hosts = new Set();
for (const r of hostNotAllowed) {
  try {
    hosts.add(new URL(r.original_url).hostname);
  } catch (e) {}
}
console.log('被阻止的主机:', [...hosts]);

console.log('\n=== 样本 ===');
for (const r of hostNotAllowed.slice(0, 5)) {
  console.log(`  ${r.original_url?.substring(0, 80)}...`);
}
