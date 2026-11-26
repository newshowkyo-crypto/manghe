#!/usr/bin/env node
// L01：h5 前端「script 调用 utils 导出但未导入」静态扫描（F02 缺陷回归网）
// 背景：F02 给 9 个 .vue 加了 fmtMinor 千分位调用，但 9 处都没补 import，
//       MX 盒子详情页一进就 ReferenceError 白屏。本脚本防止同类回归。
// 用法：node scripts/h5-ref-check.js   （exit 0 = 干净；exit 1 = 有可疑引用）
// 豁免（不算可疑）：
//   1. import { x } from '...' 正常导入
//   2. const { x } = await import('...') 动态解构导入（router/index.js 懒加载 i18n）
//   3. 本文件内定义（function / method 简写 / const / 对象字面量值）
//   4. 模板全局注入（main.js globalProperties：mxMoney / $formatCurrency）
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../h5/src');
// main.js app.config.globalProperties 注册的全局（模板可用、script 不可用）
const GLOBALS = new Set(['mxMoney', '$formatCurrency']);

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// 从一个 utils 模块提取命名导出 → { name: 相对导入路径 }
function extractExports(root, file) {
  const names = new Map();
  const rel = './' + path.relative(root, file).replace(/\\/g, '/');
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/g)) {
    names.set(m[1], rel);
  }
  for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const raw of m[1].split(',')) {
      const n = raw.split(/\s+as\s+/).pop().trim();
      if (n) names.set(n, rel);
    }
  }
  return names;
}

// 剥注释，避免注释里的示例调用触发误报
// ⚠ 必须先剥单行注释、再剥块注释：行注释里常含 URL 路径如 `/api/pay/mx/*`，
//   若先剥块注释，该 `/*` 会一路吞到下一个 `*/`（PayMx.vue 实测吞掉整个 import 区）
function stripComments(code) {
  return code
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
}

function scanFile(file, utilNames) {
  const problems = [];
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  let tpl = '';
  let script = '';
  let isSetup = false;
  if (file.endsWith('.vue')) {
    const src = fs.readFileSync(file, 'utf8');
    tpl = (src.match(/<template[^>]*>([\s\S]*?)<\/template>/) || ['', ''])[1];
    const scriptM = src.match(/<script[^>]*>([\s\S]*?)<\/script>/);
    if (!scriptM) return problems;
    isSetup = /<script[^>]*\bsetup\b/.test(scriptM[0]);
    script = scriptM[1];
  } else {
    script = fs.readFileSync(file, 'utf8');
  }
  tpl = stripComments(tpl);
  script = stripComments(script);

  for (const [name, mod] of utilNames) {
    const callRe = new RegExp('(?<![\\w$.])' + escapeRe(name) + '\\s*\\(', 'g');
    const scriptCalls = [...script.matchAll(callRe)].length;
    const tplCalls = [...tpl.matchAll(callRe)].length;
    if (!scriptCalls && !tplCalls) continue;

    // 具名导入；import 后允许带一个默认导入名或命名空间（`import api, { x } from` / `import * as ns, { x } from`），
    // 否则混合写法会被误报成「未导入」（Login.vue 的 `import api, { userFacingMsg }` 实测）
    const imported = new RegExp(
      'import\\s*(?:[A-Za-z_$][\\w$]*\\s*,\\s*|\\*\\s*as\\s+[A-Za-z_$][\\w$]*\\s*,\\s*)?\\{[^}]*\\b' + escapeRe(name) + '\\b[^}]*\\}[^\\n]*from\\s*[\'"]'
    ).test(script);
    // 动态解构导入：const { a, b } = await import('...')
    let dynImported = false;
    for (const m of script.matchAll(/(?:const|let|var)\s*\{([^}]+)\}\s*=\s*(?:await\s+)?import\s*\(/g)) {
      for (const raw of m[1].split(',')) {
        const n = raw.split(/\s+as\s+/)[0].trim();
        if (n === name) dynImported = true;
      }
    }
    const defined =
      new RegExp('^\\s*(?:async\\s+)?function\\s+' + escapeRe(name) + '\\b', 'm').test(script) ||
      new RegExp('^\\s*(?:const|let|var)\\s+' + escapeRe(name) + '\\b', 'm').test(script) ||
      // 方法简写：fmt(cents) { ... }
      new RegExp('^\\s*(?:async\\s+)?' + escapeRe(name) + '\\s*\\([^)]*\\)\\s*\\{', 'm').test(script) ||
      // 对象字面量值：{ fmtMinor: (c) => ... } / { fmtMinor: function (...) {} }
      new RegExp('[\\s({,]\\s*' + escapeRe(name) + '\\s*:\\s*(?:async\\s*)?(?:function|\\()', 'm').test(script) ||
      // 方法值标识符简写：methods: { fmtMinor, }（N33：从 import 直接挂 methods；模板经 Options methods 解析）
      new RegExp('^\\s*' + escapeRe(name) + '\\s*,\\s*$', 'm').test(script) ||
      new RegExp('[{,]\\s*' + escapeRe(name) + '\\s*,\\s*[}]', 'm').test(script);

    if (scriptCalls && !imported && !dynImported && !defined) {
      problems.push(rel + ': script 调用 ' + name + '() 未导入（预期 from \'' + mod + '\'）');
    }
    if (tplCalls && !(isSetup && (imported || dynImported)) && !defined && !GLOBALS.has(name)) {
      problems.push(rel + ': template 调用 ' + name + '() 无方法/导入/全局注入支撑');
    }
  }
  return problems;
}

function check(srcDir) {
  const root = srcDir || ROOT;
  const utilsDir = path.join(root, 'utils');
  if (!fs.existsSync(utilsDir)) return { problems: ['utils 目录不存在: ' + utilsDir], utilNames: [] };
  const utilNames = new Map();
  for (const f of fs.readdirSync(utilsDir)) {
    if (!f.endsWith('.js')) continue;
    for (const [n, mod] of extractExports(root, path.join(utilsDir, f))) {
      if (!utilNames.has(n)) utilNames.set(n, mod);
    }
  }
  const problems = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'utils' && dir === root) continue; // utils 自身不扫
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.vue') || e.name.endsWith('.js')) problems.push(...scanFile(p, utilNames));
    }
  };
  walk(root);
  return { problems, utilNames: [...utilNames.keys()] };
}

function main() {
  const { problems } = check();
  if (problems.length) {
    console.error('h5-ref-check: 发现 ' + problems.length + ' 处可疑引用');
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
  }
  console.log('h5-ref-check: 0 可疑引用（script/template 对 utils 导出的调用均有导入或定义支撑）');
}

if (require.main === module) main();
module.exports = { check };
