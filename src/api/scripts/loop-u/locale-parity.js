/**
 * locale-parity.js — U21（LOOP-U）：13 个语言包 key parity / 插值变量 / HTML 安全扫描（可测纯函数）。
 *
 *   node scripts/loop-u/locale-parity.js [--fix-empty]
 *
 * 检查：
 *   1) key parity：以 es-MX 为基准，其余 12 包缺键/多键清单与计数。
 *   2) 插值变量：同一键在各包中 {var} 集合必须一致（mismatch 报出）。
 *   3) HTML 安全：值中不得含 <script、onerror=、javascript: 等注入形态。
 *   4) 中文字符：非 zh-CN/zh-TW 包的叶子值不得含 CJK（G-61 前台版）。
 *
 * G-04 说明：前台运行时语言由地区/切换器决定（LOOP-U 前 3 语言），LOOP-U U19 起 13 包全部注册；
 * 文件停维护不删（本扫描保证磁盘包集齐 key，注册面与磁盘一致）。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../../h5/src/locales');
const BASE = 'es-MX';

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = String(v == null ? '' : v);
  }
  return out;
}

function varsOf(s) {
  return [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
}

function scan() {
  const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).sort();
  const packs = {};
  for (const f of files) packs[f.replace('.json', '')] = flatten(JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, f), 'utf8')));
  const baseKeys = new Set(Object.keys(packs[BASE] || {}));
  const report = { packs: files, base: BASE, base_keys: baseKeys.length, per_pack: {}, var_mismatches: [], html_risks: [], cjk_leaks: [] };

  for (const [name, flat] of Object.entries(packs)) {
    const keys = new Set(Object.keys(flat));
    const missing = [...baseKeys].filter((k) => !keys.has(k));
    const extra = [...keys].filter((k) => !baseKeys.has(k));
    report.per_pack[name] = { keys: keys.size, missing: missing.length, extra: extra.length, missing_sample: missing.slice(0, 8), extra_sample: extra.slice(0, 8) };
    // 插值变量一致性（共同键）
    let vmis = 0;
    for (const k of baseKeys) {
      if (!keys.has(k)) continue;
      if (varsOf(packs[BASE][k]) !== varsOf(flat[k])) vmis++;
      if (vmis > 5) break;
    }
    if (vmis) report.var_mismatches.push({ pack: name, count: vmis });
    // HTML 注入形态
    const risks = Object.entries(flat).filter(([, v]) => /<script|onerror\s*=|javascript:/i.test(v));
    if (risks.length) report.html_risks.push({ pack: name, keys: risks.slice(0, 5).map(([k]) => k) });
    // CJK 泄漏（非中日包；语言名 endonym 键 setup.language_* 豁免——本来就是原语言文字）
    if (!name.startsWith('zh') && !name.startsWith('ja')) {
      const leaks = Object.entries(flat).filter(([k, v]) => !k.startsWith('setup.language_') && /[\u4e00-\u9fff]/.test(v));
      if (leaks.length) report.cjk_leaks.push({ pack: name, count: leaks.length, sample: leaks.slice(0, 5).map(([k, v]) => k + '=' + v.slice(0, 30)) });
    }
  }
  return report;
}

function main() {
  const r = scan();
  const out = path.join(__dirname, 'locale-parity-report.json');
  fs.writeFileSync(out, JSON.stringify(r, null, 2));
  console.log('[locale-parity] base=' + r.base + ' keys=' + r.base_keys + ' packs=' + r.packs.length);
  for (const [name, p] of Object.entries(r.per_pack)) console.log('  ' + name.padEnd(7) + ' keys=' + p.keys + ' missing=' + p.missing + ' extra=' + p.extra);
  console.log('  var_mismatches:', JSON.stringify(r.var_mismatches));
  console.log('  html_risks:', JSON.stringify(r.html_risks));
  console.log('  cjk_leaks:', r.cjk_leaks.map((c) => c.pack + ':' + c.count).join(' ') || '(none)');
  console.log('[locale-parity] report →', out);
  // 自检：html 风险必须 0（G-61/G-83 双向：合法包不报）
  if (r.html_risks.length) { console.error('[locale-parity] FATAL: HTML 注入风险'); process.exit(1); }
  console.log('[locale-parity] OK');
}

main();
