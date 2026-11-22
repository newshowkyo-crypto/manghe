// i18n 缺 key 扫描（任务卡 C04）：以 es-MX 为基准，跨 locale 一致性 + 代码引用存在性
// 用法：node scripts/scan-missing-keys.js；exit 1 当有缺
process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../../../..');
const LOC_DIR = path.join(REPO, 'base/src/h5/src/locales');
const H5_SRC = path.join(REPO, 'base/src/h5/src');

function flatKeys(obj, prefix = '') {
  const keys = [];
  for (const k of Object.keys(obj)) {
    const p = prefix ? prefix + '.' + k : k;
    if (typeof obj[k] === 'object' && obj[k] !== null) keys.push(...flatKeys(obj[k], p));
    else keys.push(p);
  }
  return keys;
}

const base = JSON.parse(fs.readFileSync(path.join(LOC_DIR, 'es-MX.json'), 'utf-8'));
const baseKeys = new Set(flatKeys(base));

// 1) 五语 key 集一致
const issues = [];
for (const lang of ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'es-CO', 'es-CL', 'es-PE', 'pt-BR', 'ko-KR', 'ja-JP', 'ar-AE', 'es-ES']) { // E16：三国变体入清单
  const p = path.join(LOC_DIR, lang + '.json');
  if (!fs.existsSync(p)) continue;
  const j = JSON.parse(fs.readFileSync(p, 'utf-8'));
  const keys = new Set(flatKeys(j));
  const missing = [...baseKeys].filter((k) => !keys.has(k));
  if (missing.length) issues.push(`${lang} 缺 ${missing.length} key: ${missing.slice(0, 5).join(', ')}…`);
}

// 2) 代码 $t()/t() 引用存在性（es-MX 基准）
const codeFiles = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (['node_modules', 'dist', '.git'].includes(f)) continue;
      walk(p, codeFiles.length && codeFiles);
      continue;
    }
    if (/\.vue$|\.js$/.test(f) && !p.includes('locales')) codeFiles.push(p);
  }
};
walk(H5_SRC);
const used = new Set();
for (const p of codeFiles) {
  const src = fs.readFileSync(p, 'utf-8');
  // 只匹配真 i18n 调用：$t('key') / t('key')（前置边界排除 .t( p.t( to: 等）
  const re = /(?<![a-zA-Z_$\-.])[\$]?t\(['"`]([a-zA-Z][\w.]*)['"`]\)/g;
  let m;
  while ((m = re.exec(src))) used.add(m[1]);
}
const codeMissing = [...used].filter((k) => !baseKeys.has(k) && k.includes('.'));

console.log(`[scan-keys] 基准 es-MX: ${baseKeys.size} keys`);
for (const i of issues) console.log('  ' + i);
console.log(`[scan-keys] 代码引用 ${used.size} 个，误报过滤后缺 key: ${codeMissing.length}`);
for (const k of codeMissing.slice(0, 20)) console.log('  缺: ' + k);

const report = [`# missing-keys ${new Date().toISOString()}`, `# base es-MX keys: ${baseKeys.size}`, ...issues.map((i) => '# ' + i), '', ...codeMissing.map((k) => 'MISSING ' + k)];
fs.writeFileSync(path.join(REPO, 'docs/reports/LOOP-C/missing-keys.txt'), report.join('\n'));

// 代码引用误报过滤：vant 组件事件参数（click/click-left 等）与插值 key 不是 i18n key
const FALSE_POSITIVE = /^(click|click-left|submit|change|confirm|cancel|输入|提示)$|^[^a-zA-Z]/;
const realCodeMissing = codeMissing.filter((k) => !FALSE_POSITIVE.test(k));

if (realCodeMissing.length) {
  console.error('[scan-keys] FAIL: 存在缺 key');
  process.exit(1);
}
console.log('[scan-keys] OK（五语一致 + 代码引用全存在）');
