// 全站中文残留扫描（任务卡 J21 / M7 / 红线 13：es-MX 玩家端零中文残留）
// 口径（D-J21-01 决策）：
//   阻断项 = h5（玩家端）非注释代码行（排除 zh-*.json 与 i18n.js 端义词——设计如此）；
//   遗留单列 = admin（运营内部工具，es 化为 LOOP-B 待办）+ api 业务报错文案（逐条推进）；
// 输出：docs/reports/chinese-scan.txt；h5 阻断项 > 0 → 退出码 1
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..'); // E:/海外盲盒/（脚本位于 base/src/api/scripts）
const CJK = /[\u4e00-\u9fff\u3400-\u4dbf]/g;

function walk(dir, out, exts) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (['node_modules', 'dist', '.git', 'uploads'].includes(f)) continue;
      walk(p, out, exts);
      continue;
    }
    if (exts.some((e) => f.endsWith(e))) out.push(p);
  }
  return out;
}

// 剥注释：行注释（全行与尾随）、块注释与 HTML 注释；URL 中的 // 保留（前非冒号才剥）
function stripComments(src) {
  return src
    .replace(/\r\n/g, '\n') // CRLF 归一化（Windows 仓）
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((l) => l.replace(/^(\s*)(\/\/.*)$/, '$1').replace(/([^:])\/\/.*$/, '$1'))
    .join('\n');
}

// 豁免：i18n.js 端义词（简体中文/日本語…为设计意图）；region-adapter.js 为 zh 语境地区数据（同 zh locale 性质）
const ENDONYM_ALLOW = ['base/src/h5/src/utils/i18n.js', 'base/src/h5/src/utils/region-adapter.js'];

function scanFiles(files) {
  const hits = [];
  for (const p of files) {
    const rel = path.relative(REPO_ROOT, p).replace(/\\/g, '/');
    const src = stripComments(fs.readFileSync(p, 'utf-8'));
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      CJK.lastIndex = 0;
      if (!CJK.test(line)) return;
      if (ENDONYM_ALLOW.includes(rel)) return;
      hits.push({ file: rel, line: i + 1, text: line.trim().slice(0, 120) });
    });
  }
  return hits;
}

const h5 = scanFiles(walk(path.join(REPO_ROOT, 'base/src/h5/src'), [], ['.vue', '.js']).filter((p) => !p.includes('locales/zh-')));
const admin = scanFiles(walk(path.join(REPO_ROOT, 'base/src/admin/src'), [], ['.vue', '.js']).filter((p) => !p.includes('locales/zh-')));
const api = scanFiles(
  walk(path.join(REPO_ROOT, 'base/src/api/routes'), [], ['.js'])
    .concat(walk(path.join(REPO_ROOT, 'base/src/api/lib'), [], ['.js']))
);

const lines = [];
lines.push(`# Chinese scan · ${new Date().toISOString()}`);
lines.push('# 阻断口径：h5 玩家端非注释代码；遗留单列：admin（内部工具→LOOP-B）、api（报错文案逐条推进）');
lines.push(`# h5 blocking residue: ${h5.length}`);
lines.push(`# admin legacy: ${admin.length}`);
lines.push(`# api legacy: ${api.length}`);
lines.push('');
lines.push('## H5（阻断项）');
for (const h of h5) lines.push(`${h.file}:${h.line}: ${h.text}`);
lines.push('');
lines.push('## ADMIN（遗留→LOOP-B）');
for (const h of admin) lines.push(`${h.file}:${h.line}: ${h.text}`);
lines.push('');
lines.push('## API（遗留→逐条推进）');
for (const h of api) lines.push(`${h.file}:${h.line}: ${h.text}`);

const outPath = path.join(REPO_ROOT, 'docs/reports/chinese-scan.txt');
fs.writeFileSync(outPath, lines.join('\n'));
console.log(`[scan-chinese] h5阻断=${h5.length} admin遗留=${admin.length} api遗留=${api.length} → docs/reports/chinese-scan.txt`);
if (h5.length > 0) {
  console.error('[scan-chinese] FAIL: h5 玩家端存在中文残留（见报告阻断项）');
  process.exit(1);
}
console.log('[scan-chinese] OK（h5 玩家端零中文残留；admin/api 遗留已单列）');
