// i18n 缺 key 扫描（任务卡 C04）：以 es-MX 为基准，跨 locale 一致性 + 代码引用存在性
// 用法：node scripts/scan-missing-keys.js；exit 1 当有缺。本脚本不碰库（N52 移除库路径设置）。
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

// 豁免清单与 tests/money-mirror.test.js / h5-locale-trim.test.js 的 ALLOWED 同一付（mx_brand.* 墨西哥专属、userInfo 点号键历史遗留）
const MISSING_ALLOWED = new Set(['mx_brand.caja_misteriosa', 'mx_brand.premios_reales', 'mx_brand.saldo_no_retirable', 'mx_brand.canjeable_por_saldo', 'mx_brand.probabilidades_transparentes', 'mx_brand.abrir_caja', 'mx_brand.recargar', 'mx_brand.retirar_spei'].concat(['not_set', 'uid', 'invite_code', 'register_time', 'action_triggered', 'save_success', 'phone_invalid', 'code_sent', 'code_required', 'bind_success'].map((k) => 'userInfo.userInfo.' + k)));
// 代码引用误报过滤：vant 组件事件参数（click/click-left 等）与插值 key 不是 i18n key
const FALSE_POSITIVE = /^(click|click-left|submit|change|confirm|cancel|输入|提示)$|^[^a-zA-Z]/;

/**
 * 扫描核心（可测导出）：传入语言包目录与 H5 源码目录。
 * @returns {{ baseCount:number, issues:string[], codeUsed:number, codeMissing:string[], realCodeMissing:string[] }}
 */
function scan(locDir, h5SrcDir) {
  const base = JSON.parse(fs.readFileSync(path.join(locDir, 'es-MX.json'), 'utf-8'));
  const baseKeys = new Set(flatKeys(base));
  const issues = [];
  for (const lang of ['en-US', 'es-419']) { // N20（G-04）：检查范围恰为三包（基准 es-MX + 这两包）
    const p = path.join(locDir, lang + '.json');
    if (!fs.existsSync(p)) continue;
    const j = JSON.parse(fs.readFileSync(p, 'utf-8'));
    const keys = new Set(flatKeys(j));
    const missing = [...baseKeys].filter((k) => !keys.has(k) && !MISSING_ALLOWED.has(k));
    if (missing.length) issues.push(`${lang} 缺 ${missing.length} key: ${missing.slice(0, 5).join(', ')}…`);
  }
  // 代码 $t()/t() 引用存在性（es-MX 基准）
  const used = new Set();
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      const st = fs.statSync(p);
      if (st.isDirectory()) {
        if (['node_modules', 'dist', '.git'].includes(f)) continue;
        walk(p);
        continue;
      }
      if (/\.vue$|\.js$/.test(f) && !p.includes('locales')) {
        const src = fs.readFileSync(p, 'utf-8');
        const re = /(?<![a-zA-Z_$\-.])[\$]?t\(['"`]([a-zA-Z][\w.]*)['"`]\)/g;
        let m;
        while ((m = re.exec(src))) used.add(m[1]);
      }
    }
  };
  walk(h5SrcDir);
  const codeMissing = [...used].filter((k) => !baseKeys.has(k) && k.includes('.'));
  const realCodeMissing = codeMissing.filter((k) => !FALSE_POSITIVE.test(k));
  return { baseCount: baseKeys.size, issues, codeUsed: used.size, codeMissing, realCodeMissing };
}

function main() {
  const r = scan(LOC_DIR, H5_SRC);
  console.log(`[scan-keys] 基准 es-MX: ${r.baseCount} keys`);
  for (const i of r.issues) console.log('  ' + i);
  console.log(`[scan-keys] 代码引用 ${r.codeUsed} 个，误报过滤后缺 key: ${r.realCodeMissing.length}`);
  for (const k of r.codeMissing.slice(0, 20)) console.log('  缺: ' + k);
  const report = [`# missing-keys ${new Date().toISOString()}`, `# base es-MX keys: ${r.baseCount}`, ...r.issues.map((i) => '# ' + i), '', ...r.codeMissing.map((k) => 'MISSING ' + k)];
  // R19：证据落点 SCAN_KEYS_OUT 可覆盖（默认 docs 契约不变）
  fs.writeFileSync(process.env.SCAN_KEYS_OUT || path.join(REPO, 'docs/reports/LOOP-C/missing-keys.txt'), report.join('\n'));
  // N53：包间不一致（issues 非空）与代码引用缺键，任一存在即 FAIL + 退出码 1
  if (r.issues.length || r.realCodeMissing.length) {
    console.error('[scan-keys] FAIL: ' + (r.issues.length ? r.issues[0] : '存在缺 key'));
    process.exit(1);
  }
  console.log('[scan-keys] OK（三语一致 + 代码引用全存在）');
}

if (require.main === module) main();
module.exports = { scan, flatKeys };
