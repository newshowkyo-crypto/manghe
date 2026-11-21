const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5 F 批：335 文件基线登记
 * 
 * 登记原版证据文件，区分已有证据和待采集项
 */

const fs = require('fs');
const path = require('path');

const H5_PROBE_DIR = path.resolve(__dirname, '../../probe/out/h5');
const PROBE_ADMIN_DIR = 'E:/逆向/github/v6max-probe/admin_pages';
const PROBE_CHUNKS_DIR = 'E:/逆向/github/v6max-probe/chunks';

console.log('=== R5 F 批：335 文件基线登记 ===\n');

// 1. H5 页面证据
const h5Pages = fs.readdirSync(H5_PROBE_DIR).filter(f => {
  return fs.statSync(path.join(H5_PROBE_DIR, f)).isDirectory();
});

let h5Files = 0;
let h5Dom = 0;
let h5Net = 0;
let h5Shot = 0;
let h5Viewport = 0;
let h5Tokens = 0;

for (const page of h5Pages) {
  const pageDir = path.join(H5_PROBE_DIR, page);
  const files = fs.readdirSync(pageDir);
  h5Files += files.length;
  if (files.includes('dom.json')) h5Dom++;
  if (files.includes('net.json')) h5Net++;
  if (files.includes('shot.png')) h5Shot++;
  if (files.includes('viewport.png')) h5Viewport++;
  if (files.includes('tokens.json')) h5Tokens++;
}

console.log('H5 页面证据:');
console.log(`  页面: ${h5Pages.length}`);
console.log(`  总文件: ${h5Files}`);
console.log(`  dom.json: ${h5Dom}`);
console.log(`  net.json: ${h5Net}`);
console.log(`  shot.png: ${h5Shot}`);
console.log(`  viewport.png: ${h5Viewport}`);
console.log(`  tokens.json: ${h5Tokens}`);

// 2. 后台页面证据
let adminFiles = 0;
if (fs.existsSync(PROBE_ADMIN_DIR)) {
  const adminFiles = fs.readdirSync(PROBE_ADMIN_DIR).filter(f => f.endsWith('.html'));
  console.log(`\n后台页面证据: ${adminFiles.length} HTML 文件`);
} else {
  console.log(`\n后台页面证据: 目录不存在`);
}

// 3. Chunks 证据
let chunkFiles = 0;
if (fs.existsSync(PROBE_CHUNKS_DIR)) {
  chunkFiles = fs.readdirSync(PROBE_CHUNKS_DIR).length;
  console.log(`Chunks 证据: ${chunkFiles} 文件`);
} else {
  console.log(`Chunks 证据: 目录不存在`);
}

// 4. 总结
console.log('\n--- 总结 ---');
console.log(`H5 页面: ${h5Pages.length}`);
console.log(`H5 文件: ${h5Files}`);
console.log(`后台 HTML: ${fs.existsSync(PROBE_ADMIN_DIR) ? fs.readdirSync(PROBE_ADMIN_DIR).filter(f => f.endsWith('.html')).length : 0}`);
console.log(`Chunks: ${chunkFiles}`);
console.log(`总文件: ${h5Files + (fs.existsSync(PROBE_ADMIN_DIR) ? fs.readdirSync(PROBE_ADMIN_DIR).filter(f => f.endsWith('.html')).length : 0) + chunkFiles}`);

// 5. 保存报告
const report = {
  generated_at: new Date().toISOString(),
  h5: {
    pages: h5Pages.length,
    files: h5Files,
    dom: h5Dom,
    net: h5Net,
    shot: h5Shot,
    viewport: h5Viewport,
    tokens: h5Tokens,
  },
  admin: {
    files: fs.existsSync(PROBE_ADMIN_DIR) ? fs.readdirSync(PROBE_ADMIN_DIR).filter(f => f.endsWith('.html')).length : 0,
  },
  chunks: {
    files: chunkFiles,
  },
};

const reportPath = require('node:path').join(r13ScriptEvidenceDir,'verify-r5-f-batch-baseline.json');
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
console.log(`\n报告: ${reportPath}`);
