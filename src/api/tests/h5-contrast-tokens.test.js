// F1 / C1：对比度令牌与 Vant 主题覆盖（WCAG AA ≥ 4.5:1，浅色 / 暗色双主题）
// 做法：解析 tokens.css / vant-theme.css 的自定义属性（:root 与 [data-theme='dark'] 两个主题块，支持 var() 间接引用），
//       自行实现 WCAG 相对亮度与对比度，对每个令牌实算「作文字压底色」「白字压其上」并断言——契约给的比值只作旁证，不写成期望值。
// 契约：任务书 C1 + 架构师裁决第 4 条（a 不覆盖 --van-gray-5 / b 浅色 Vant 变量 / c 暗色主题 / d 实底令牌 / e 实底按钮 / f 两条补丁规则 / g tokens.css）。
// 边界：只读被测文件，不改任何实现。各 .vue 内的散点替换（scoped style / 模板内联色）不在本文件覆盖范围。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const STYLES = path.resolve(__dirname, '../../h5/src/styles');
const MAIN_JS = path.resolve(__dirname, '../../h5/src/main.js');
const readOrFail = (file) => {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { throw new Error('读不到 ' + file + '（' + e.code + '）'); }
};
const tokensCss = readOrFail(path.join(STYLES, 'tokens.css'));
const vantCss = readOrFail(path.join(STYLES, 'vant-theme.css'));

// ───────── WCAG 相对亮度与对比度（WCAG 2.x 定义，8 位色）─────────
function toRgb(color) {
  const c = String(color).trim();
  let m;
  if ((m = /^#([0-9a-fA-F]{3})$/.exec(c))) return m[1].split('').map((x) => parseInt(x + x, 16));
  if ((m = /^#([0-9a-fA-F]{6})$/.exec(c))) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  if ((m = /^#([0-9a-fA-F]{8})$/.exec(c))) { // #RRGGBBAA：只有完全不透明才能直接算
    if (m[1].slice(6).toLowerCase() !== 'ff') throw new Error('带透明度的色值不能直接算对比度：' + color);
    return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  }
  if ((m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c))) {
    if (m[4] !== undefined && Number(m[4]) < 1) throw new Error('带透明度的色值不能直接算对比度：' + color);
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  throw new Error('无法解析颜色：' + color);
}
function luminance([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(fg, bg) {
  const a = luminance(toRgb(fg)), b = luminance(toRgb(bg));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const meetsAA = (fg, bg) => contrast(fg, bg) >= 4.5;

// ───────── 极简 CSS 解析：[{ selector, decls, at }] ─────────
// 去注释；at 记录所在的条件块（如 @media (prefers-color-scheme: dark)），顶层规则 at 为空数组。
// @font-face / @keyframes 的内层块不产出规则。
function parseRules(css) {
  const parts = css.replace(/\/\*[\s\S]*?\*\//g, '').split(/([{}])/);
  const rules = [], stack = [];
  for (let i = 0; i < parts.length; i++) {
    const tok = parts[i], next = parts[i + 1];
    if (tok === '{') continue;
    if (tok === '}') { stack.pop(); continue; }
    if (next === '{') { stack.push({ prelude: tok.trim(), at: /^@/.test(tok.trim()) }); continue; } // 块前奏
    if (next === '}' && stack.length && !stack[stack.length - 1].at) { // 普通规则的声明体
      const decls = {};
      for (const part of tok.split(';')) { const c = part.indexOf(':'); if (c > 0) decls[part.slice(0, c).trim()] = part.slice(c + 1).trim(); }
      rules.push({ selector: stack[stack.length - 1].prelude, decls, at: stack.slice(0, -1).filter((f) => f.at).map((f) => f.prelude) });
    }
  }
  return rules;
}
const selectors = (rule) => rule.selector.split(',').map((s) => s.trim());
const isRoot = (sel) => /^(:root|html|:root:root|html:root)$/.test(sel);
const isDarkRoot = (sel) => /^(:root|html)?\[data-theme=['"]dark['"]\]$/.test(sel);
/** 某主题块里的自定义属性：pick 判定选择器；@media 等条件块里的声明不算（它们另有专门断言） */
function themeVars(css, pick) {
  const vars = {};
  for (const r of parseRules(css)) {
    if (r.at.length || !selectors(r).some(pick)) continue;
    for (const [k, v] of Object.entries(r.decls)) if (k.startsWith('--')) vars[k] = v;
  }
  return vars;
}
const declared = (css, names) => parseRules(css).filter((r) => names.some((n) => n in r.decls)).map((r) => `${r.selector}{${names.filter((n) => n in r.decls).join(',')}}`);
/** 生成 var() 解析器：按 maps 顺序查令牌（前面的主题覆盖后面的），支持 var(--x, fallback) */
function makeResolver(...maps) {
  const resolve = (value, depth = 0) => {
    const v = String(value).trim();
    const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]*?))?\)$/.exec(v);
    if (!m) return v;
    if (depth > 8) throw new Error('var() 引用过深：' + value);
    for (const map of maps) if (m[1] in map) return resolve(map[m[1]], depth + 1);
    if (m[2] !== undefined && m[2] !== '') return resolve(m[2], depth + 1);
    throw new Error('未定义的 CSS 变量 ' + m[1] + '（来自 ' + value + '）');
  };
  return resolve;
}
const sameColor = (declaredValue, expected) => {
  const a = toRgb(declaredValue), b = toRgb(expected);
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
};
/** 声明值的规范化：去空白、统一小写与单引号——用来比对「必须写成 var(--x)」这类引用形式 */
const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, '').replace(/"/g, "'").toLowerCase();

// ───────── 契约 C1（任务书 + 裁决第 4 条）─────────
const WHITE = '#FFFFFF';
const LIGHT_BGS = { '白底': '#FFFFFF', '页面底': '#EAEEFF', '卡片底': '#F7F8FA' };
const DARK_BGS = { '暗色卡片': '#16213E', '暗色页面': '#1A1A2E', '暗色muted': '#23253A' }; // 裁决 4c 指定的三种暗底
const TOKENS_LIGHT = { // tokens.css :root（4g）
  '--brand-primary': '#FFA933', // 保持不变（背景/装饰色）
  '--brand-primary-text': '#b23b0a',
  '--text-placeholder': '#646566',
  '--success': '#0f7a33',
  '--danger': '#c81e1e',
  '--warning': '#b23b0a',
  '--info': '#0b5ed7',
};
const TOKENS_DARK = { // tokens.css [data-theme='dark']（4c）
  '--brand-primary-text': '#FFA933', '--success': '#4ade80', '--danger': '#f87171', '--warning': '#fbbf24', '--info': '#60a5fa', '--text-placeholder': '#A8ABB5',
};
const SOLID = { // 实底令牌：两套主题同值（4d）
  '--c-solid-primary': '#0b5ed7', '--c-solid-success': '#0f7a33', '--c-solid-danger': '#c81e1e', '--c-solid-warning': '#b23b0a', '--c-on-light': '#4a2c00',
};
const VANT_LIGHT = { // vant-theme.css :root（4b）。不含 --van-gray-5（4a：它是组件库边框色的来源，不覆盖）
  '--van-blue': '#0b5ed7', '--van-primary-color': '#0b5ed7',
  '--van-green': '#0f7a33', '--van-success-color': '#0f7a33',
  '--van-red': '#c81e1e', '--van-danger-color': '#c81e1e',
  '--van-orange': '#b23b0a', '--van-warning-color': '#b23b0a', '--van-orange-dark': '#9a3408',
  '--van-text-color-2': '#646566', '--van-text-color-3': '#646566', '--van-empty-description-color': '#646566', '--van-field-placeholder-text-color': '#646566',
};
const VANT_DARK = { // vant-theme.css [data-theme='dark']（4c）
  '--van-blue': '#60a5fa', '--van-primary-color': '#60a5fa',
  '--van-green': '#4ade80', '--van-success-color': '#4ade80',
  '--van-red': '#f87171', '--van-danger-color': '#f87171',
  '--van-orange': '#fbbf24', '--van-warning-color': '#fbbf24', '--van-orange-dark': '#fbbf24',
  '--van-text-color-2': '#A8ABB5', '--van-text-color-3': '#A8ABB5', '--van-empty-description-color': '#A8ABB5', '--van-field-placeholder-text-color': '#A8ABB5',
};
const BUTTONS = [['success', '--c-solid-success'], ['danger', '--c-solid-danger'], ['warning', '--c-solid-warning']]; // 实底按钮：类型 → 浅色底引用的实底令牌（4e）；primary 已改品牌橙（N41/G-70），见 BUTTONS_PRIMARY
const BUTTONS_PRIMARY = { background: 'var(--brand-primary)', color: 'var(--c-on-light)' }; // 浅色主按钮：橙实底 + 深棕字（N41）
const BUTTONS_DARK = [['primary', 'var(--brand-primary)', 'var(--c-on-light)'], ['success', '#4ade80', '#06210f'], ['danger', '#f87171', '#3b0a0a'], ['warning', '#fbbf24', '#3a2a00']]; // 暗色：亮底 + 深字（4e）
const TEXT_TOKENS = ['--brand-primary-text', '--text-placeholder', '--success', '--danger', '--warning', '--info']; // 作文字的语义色

/** 色对表 [说明, 前景, 底色说明, 底色, 阈值] → 逐个实算后不达标的项 */
function belowThreshold(pairs) {
  return pairs.filter(([, fg, , bg, min]) => contrast(fg, bg) < min).map(([label, fg, bgLabel, bg, min]) => `${label}：${fg} 压${bgLabel}（${bg}）= ${contrast(fg, bg).toFixed(2)} < ${min}`);
}

test('对比度公式自检：复现 WCAG 文档公开样例（校验度量工具本身）', () => {
  assert.strictEqual(contrast('#FFFFFF', '#000000').toFixed(2), '21.00', '黑白应为 21:1');
  assert.strictEqual(contrast('#767676', '#FFFFFF').toFixed(2), '4.54', '#767676 压白底 = 4.54:1');
  assert.strictEqual(contrast('#FF0000', '#FFFFFF').toFixed(3), '3.998', '纯红压白底 = 3.998:1');
  assert.strictEqual(meetsAA('#777777', '#FFFFFF'), false, '#777777 压白底 = 4.48:1，应判不达标（阈值不得写松）');
  // 解析器自检：嵌套块归到 @media 名下，普通规则不在条件块里
  const rules = parseRules('@media (prefers-color-scheme: dark) { :root:not([data-theme=\'light\']) { --a: 1px; } }\n.x { color: red } /* 注释里的 { 不会干扰 */');
  assert.deepStrictEqual(rules.map((r) => [r.selector, r.at]), [[':root:not([data-theme=\'light\'])', ['@media (prefers-color-scheme: dark)']], ['.x', []]]);
});

test('C1(g) tokens.css :root：语义色六令牌、--brand-primary 与实底令牌为冻结值', () => {
  const vars = themeVars(tokensCss, isRoot);
  const bad = [];
  for (const [name, expected] of Object.entries({ ...TOKENS_LIGHT, ...SOLID })) {
    if (!(name in vars)) { bad.push(`${name} 未在 :root 定义`); continue; }
    try { if (!sameColor(vars[name], expected)) bad.push(`${name} 现为 ${vars[name]}，应为 ${expected}`); } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  assert.deepStrictEqual(bad, [], 'tokens.css :root 令牌与契约不符：\n  ' + bad.join('\n  '));
});

test('C1 浅色主题：tokens.css 六个语义令牌作文字压白底 / 页面底 / 卡片底，实算 ≥ 4.5', (t) => {
  const resolve = makeResolver(themeVars(vantCss, isRoot), themeVars(tokensCss, isRoot));
  const failures = [], lines = [];
  let pairs = 0;
  for (const name of TEXT_TOKENS) {
    const color = resolve(themeVars(tokensCss, isRoot)[name]);
    const row = [name.padEnd(22), color.padEnd(8)];
    for (const [bgName, bg] of Object.entries(LIGHT_BGS)) {
      const r = contrast(color, bg);
      pairs++;
      row.push(`${bgName}=${r.toFixed(2)}`);
      if (r < 4.5) failures.push(`${name}（${color}）作文字压${bgName} = ${r.toFixed(2)} < 4.5`);
    }
    lines.push(row.join('  '));
  }
  t.diagnostic(`实算 ${pairs} 组：\n` + lines.join('\n'));
  assert.deepStrictEqual(failures, [], '以下色对未达 WCAG AA 4.5:1：\n  ' + failures.join('\n  '));
});

test('C1(a)(b) vant-theme.css :root：13 个 Vant 变量解析后为冻结值，且不覆盖 --van-gray-5', () => {
  const vars = themeVars(vantCss, isRoot);
  const resolve = makeResolver(vars, themeVars(tokensCss, isRoot));
  const bad = [];
  for (const [name, expected] of Object.entries(VANT_LIGHT)) {
    if (!(name in vars)) { bad.push(`${name} 未在 :root 规则中声明`); continue; }
    try { if (!sameColor(resolve(vars[name]), expected)) bad.push(`${name} 解析为 ${resolve(vars[name])}，应为 ${expected}`); } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  assert.deepStrictEqual(bad, [], 'vant-theme.css :root 覆盖与契约不符：\n  ' + bad.join('\n  '));
  // 4a：--van-gray-5 是组件库边框色的来源，改深会让全站边框变重——按「声明」判定（文件注释里提到它不算）
  assert.deepStrictEqual(declared(vantCss, ['--van-gray-5']), [], 'vant-theme.css 不得声明 --van-gray-5');
});

test('C1(b) 浅色主题：vant-theme.css :root 的 13 个变量，作文字压三种浅底 + 白字压其上，实算 ≥ 4.5', (t) => {
  const vars = themeVars(vantCss, isRoot);
  const resolve = makeResolver(vars, themeVars(tokensCss, isRoot));
  const failures = [], lines = [];
  let pairs = 0;
  for (const name of Object.keys(VANT_LIGHT)) {
    const color = resolve(vars[name]);
    const row = [name.padEnd(36), color.padEnd(8)];
    for (const [bgName, bg] of Object.entries(LIGHT_BGS)) {
      const r = contrast(color, bg);
      pairs++;
      row.push(`${bgName}=${r.toFixed(2)}`);
      if (r < 4.5) failures.push(`${name}（${color}）作文字压${bgName} = ${r.toFixed(2)} < 4.5`);
    }
    const onTop = contrast(WHITE, color);
    pairs++;
    row.push(`白字压上=${onTop.toFixed(2)}`);
    if (onTop < 4.5) failures.push(`${name}（${color}）承白字 = ${onTop.toFixed(2)} < 4.5`);
    lines.push(row.join('  '));
  }
  t.diagnostic(`实算 ${pairs} 组：\n` + lines.join('\n'));
  assert.deepStrictEqual(failures, [], '以下色对未达 WCAG AA 4.5:1：\n  ' + failures.join('\n  '));
});

test('C1(c) 暗色主题 tokens.css：六个语义令牌取亮色值，作文字压三种暗底，实算 ≥ 4.5', (t) => {
  const dark = themeVars(tokensCss, isDarkRoot);
  const bad = [];
  for (const [name, expected] of Object.entries(TOKENS_DARK)) {
    if (!(name in dark)) { bad.push(`${name} 未在 [data-theme='dark'] 块声明（暗色下会沿用浅色深值）`); continue; }
    try { if (!sameColor(dark[name], expected)) bad.push(`${name} 现为 ${dark[name]}，应为 ${expected}`); } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  const failures = [], lines = [];
  let pairs = 0;
  for (const [name, expected] of Object.entries(TOKENS_DARK)) {
    if (!(name in dark)) continue;
    const color = makeResolver(dark)(dark[name]);
    const row = [name.padEnd(22), color.padEnd(8)];
    for (const [bgName, bg] of Object.entries(DARK_BGS)) {
      const r = contrast(color, bg);
      pairs++;
      row.push(`${bgName}=${r.toFixed(2)}`);
      if (r < 4.5) failures.push(`${name}（${color}）作文字压${bgName} = ${r.toFixed(2)} < 4.5`);
    }
    lines.push(row.join('  '));
  }
  t.diagnostic(`实算 ${pairs} 组：\n` + lines.join('\n'));
  assert.deepStrictEqual(bad, [], 'tokens.css 暗色块令牌与契约不符：\n  ' + bad.join('\n  '));
  assert.deepStrictEqual(failures, [], '以下色对未达 WCAG AA 4.5:1：\n  ' + failures.join('\n  '));
});

test('C1(c) 暗色主题 vant-theme.css：13 个 Vant 变量取亮色值，作文字压三种暗底，实算 ≥ 4.5', (t) => {
  const dark = themeVars(vantCss, isDarkRoot);
  const resolve = makeResolver(dark, themeVars(tokensCss, isDarkRoot), themeVars(vantCss, isRoot), themeVars(tokensCss, isRoot)); // 暗色块没覆盖的令牌回落到浅色定义
  const bad = [];
  for (const [name, expected] of Object.entries(VANT_DARK)) {
    if (!(name in dark)) { bad.push(`${name} 未在 [data-theme='dark'] 块声明（暗色下会沿用浅色深值）`); continue; }
    try { if (!sameColor(resolve(dark[name]), expected)) bad.push(`${name} 解析为 ${resolve(dark[name])}，应为 ${expected}`); } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  const failures = [], lines = [];
  let pairs = 0;
  for (const [name, expected] of Object.entries(VANT_DARK)) {
    if (!(name in dark)) continue;
    const color = resolve(dark[name]);
    const row = [name.padEnd(36), color.padEnd(8)];
    for (const [bgName, bg] of Object.entries(DARK_BGS)) {
      const r = contrast(color, bg);
      pairs++;
      row.push(`${bgName}=${r.toFixed(2)}`);
      if (r < 4.5) failures.push(`${name}（${color}）作文字压${bgName} = ${r.toFixed(2)} < 4.5`);
    }
    lines.push(row.join('  '));
  }
  t.diagnostic(`实算 ${pairs} 组：\n` + lines.join('\n'));
  assert.deepStrictEqual(bad, [], 'vant-theme.css 暗色块令牌与契约不符：\n  ' + bad.join('\n  '));
  assert.deepStrictEqual(failures, [], '以下色对未达 WCAG AA 4.5:1：\n  ' + failures.join('\n  '));
});

test('C1(d) 实底令牌：白字压实底 ≥ 4.5、--c-on-light 压 --brand-primary ≥ 4.5，且暗色块不覆盖它们', (t) => {
  const light = themeVars(tokensCss, isRoot);
  const resolve = makeResolver(light);
  const pairs = [];
  for (const name of ['--c-solid-primary', '--c-solid-success', '--c-solid-danger', '--c-solid-warning']) pairs.push([name, resolve(light[name]), '承白字', WHITE, 4.5]);
  pairs.push(['--c-on-light', resolve(light['--c-on-light']), '压 --brand-primary', resolve(light['--brand-primary']), 4.5]);
  t.diagnostic(pairs.map(([n, c, bgName, bg]) => `${n}（${c}）${bgName} = ${contrast(c, bg).toFixed(2)}`).join('\n'));
  const below = belowThreshold(pairs);
  assert.deepStrictEqual(below, [], '实底色对未达 WCAG AA 4.5:1：\n  ' + below.join('\n  '));
  // 两套主题同值：任何文件的暗色块都不得重新声明实底令牌
  const overridden = [['tokens.css', tokensCss], ['vant-theme.css', vantCss]].flatMap(([f, css]) => parseRules(css).filter((r) => !r.at.length && selectors(r).some(isDarkRoot) && Object.keys(SOLID).some((n) => n in r.decls)).map((r) => `${f}: ${r.selector} 重新声明了 ${Object.keys(SOLID).filter((n) => n in r.decls).join(',')}`));
  assert.deepStrictEqual(overridden, [], '暗色块覆盖了实底令牌（契约要求两套主题同值）：\n  ' + overridden.join('\n  '));
});

test('C1(e) 实底按钮：浅色引用实底令牌 + 白字；暗色亮底深字 ≥ 4.5，亮底压暗底轮廓 ≥ 3', (t) => {
  const lightVant = themeVars(vantCss, isRoot), darkVant = themeVars(vantCss, isDarkRoot);
  const resolveLight = makeResolver(lightVant, themeVars(tokensCss, isRoot));
  const resolveDark = makeResolver(darkVant, themeVars(tokensCss, isDarkRoot), lightVant, themeVars(tokensCss, isRoot));
  const bad = [], lines = [], pairs = [];
  for (const [type, token] of BUTTONS) { // 浅色：底与边框都引用实底令牌，文字用组件库默认白
    for (const prop of ['background', 'border-color']) {
      const name = `--van-button-${type}-${prop}`;
      if (!(name in lightVant)) { bad.push(`:root 缺 ${name}`); continue; }
      if (norm(lightVant[name]) !== `var(${token})`) bad.push(`:root ${name} 现为 ${lightVant[name]}，应为 var(${token})`);
    }
    if (`--van-button-${type}-color` in lightVant) bad.push(`:root 不应改写 --van-button-${type}-color（文字应为组件库默认白），现为 ${lightVant[`--van-button-${type}-color`]}`);
    if (token in themeVars(tokensCss, isRoot)) pairs.push([`${type} 白字压实底`, resolveLight(`var(${token})`), '承白字', WHITE, 4.5]);
  }
  { // N41/G-70：浅色主按钮 = 品牌橙实底 + 深棕字；plain 主按钮文字用深橙变体
    for (const prop of ['background', 'border-color']) {
      const name = `--van-button-primary-${prop}`;
      if (!(name in lightVant)) { bad.push(`:root 缺 ${name}`); continue; }
      if (norm(lightVant[name]) !== BUTTONS_PRIMARY.background) bad.push(`:root ${name} 现为 ${lightVant[name]}，应为 ${BUTTONS_PRIMARY.background}（G-70 主按钮橙实底）`);
    }
    if (norm(lightVant['--van-button-primary-color']) !== BUTTONS_PRIMARY.color) bad.push(`:root --van-button-primary-color 现为 ${lightVant['--van-button-primary-color']}，应为 ${BUTTONS_PRIMARY.color}（G-70 橙底深字）`);
    const orangeBg = resolveLight(BUTTONS_PRIMARY.background), onLight = resolveLight(BUTTONS_PRIMARY.color);
    pairs.push(['主按钮深棕字压橙底', onLight, '品牌橙底', orangeBg, 4.5]);
    // N41 度量自检：白字压品牌橙必须不达标（≈1.91:1）——证明 plain 规则与选中符号深棕都是必需的
    assert.ok(contrast(WHITE, orangeBg) < 4.5, `白字压品牌橙应为 ${contrast(WHITE, orangeBg).toFixed(2)} < 4.5（度量自检失效）`);
  }
  for (const [type, bgDecl, colorDecl] of BUTTONS_DARK) { // 暗色：亮底 + 深字
    const bgName = `--van-button-${type}-background`, colorName = `--van-button-${type}-color`;
    if (!(bgName in darkVant) || !(colorName in darkVant)) { bad.push(`[data-theme='dark'] 缺 ${[bgName, colorName].filter((n) => !(n in darkVant)).join('、')}`); continue; }
    const bg = resolveDark(darkVant[bgName]), color = resolveDark(darkVant[colorName]);
    // 契约写明的形式优先；写成等价引用（如 var(--van-green) 解析后同为 #4ade80）也算达标
    if (norm(darkVant[bgName]) !== norm(bgDecl) && !sameColor(bg, resolveDark(bgDecl))) bad.push(`暗色 ${bgName} 现为 ${darkVant[bgName]}，应为 ${bgDecl}`);
    if (norm(darkVant[colorName]) !== norm(colorDecl) && !sameColor(color, resolveDark(colorDecl))) bad.push(`暗色 ${colorName} 现为 ${darkVant[colorName]}，应为 ${colorDecl}`);
    lines.push(`${type}: 字 ${color} 压底 ${bg} = ${contrast(color, bg).toFixed(2)}`);
    pairs.push([`暗色 ${type} 按钮字色`, color, '按钮底色', bg, 4.5]);
    for (const [name, darkBg] of Object.entries(DARK_BGS)) pairs.push([`暗色 ${type} 按钮亮底`, bg, name, darkBg, 3]);
  }
  t.diagnostic(lines.join('\n'));
  assert.deepStrictEqual(bad, [], '实底按钮变量与契约不符：\n  ' + bad.join('\n  '));
  const below = belowThreshold(pairs);
  assert.deepStrictEqual(below, [], '以下色对未达标（文字 ≥ 4.5，非文字轮廓 ≥ 3）：\n  ' + below.join('\n  '));
});

test('C1(f) vant-theme.css 两条补丁规则：暗色主按钮深字、系统深色偏好下的占位符色', () => {
  const rules = parseRules(vantCss);
  const button = rules.filter((r) => !r.at.length && selectors(r).some((s) => norm(s) === "[data-theme='dark'].van-button--primary"));
  assert.ok(button.length >= 1, '缺规则 [data-theme=\'dark\'] .van-button--primary（theme.css 把暗色主按钮文字写死成白色，亮橙底上仅 1.91:1）');
  assert.ok(button.some((r) => norm(r.decls.color) === 'var(--c-on-light)'), `[data-theme='dark'] .van-button--primary 的 color 应为 var(--c-on-light)，现为 ${JSON.stringify(button.map((r) => r.decls.color))}`);
  const media = rules.filter((r) => r.at.some((a) => norm(a) === '@media(prefers-color-scheme:dark)') && selectors(r).some((s) => norm(s) === ":root:not([data-theme='light'])"));
  assert.ok(media.length >= 1, '缺规则 @media (prefers-color-scheme: dark) { :root:not([data-theme=\'light\']) { … } }（theme.css 末尾的同类规则会把占位符色覆盖成 #666666）');
  const placeholder = media.map((r) => r.decls['--text-placeholder']).filter(Boolean);
  assert.ok(placeholder.length >= 1 && placeholder.every((v) => sameColor(v, '#A8ABB5')), `系统深色偏好下 --text-placeholder 应为 #A8ABB5，现为 ${JSON.stringify(placeholder)}`);
});

test('C1 main.js：vant-theme.css 排在 vant/lib/index.css 与 theme.css 之后', () => {
  const order = [...fs.readFileSync(MAIN_JS, 'utf8').matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  const at = (re) => order.findIndex((s) => re.test(s));
  const vantIdx = at(/(^|\/)vant\/lib\/index\.css$/), themeIdx = at(/(^|\/)theme\.css$/), overrideIdx = at(/vant-theme\.css$/);
  assert.ok(vantIdx >= 0, 'main.js 未见 import \'vant/lib/index.css\'（判定基准丢失）：' + order.join(' | '));
  assert.ok(themeIdx >= 0, 'main.js 未见引入 styles/theme.css（判定基准丢失）：' + order.join(' | '));
  assert.ok(overrideIdx >= 0, 'main.js 未见引入 vant-theme.css：' + order.join(' | '));
  // theme.css 里有暗色适配规则与「系统深色偏好」段，vant-theme.css 的覆盖靠加载顺序取胜
  assert.ok(overrideIdx > vantIdx && overrideIdx > themeIdx, `vant-theme.css 必须晚于 vant/lib/index.css 与 theme.css（现 vant=#${vantIdx}，theme=#${themeIdx}，vant-theme=#${overrideIdx}）`);
});

test('C1(g) tokens.css 文字色：浅色规则不再用品牌橙原值，.text-brand / .price 用 --brand-primary-text', () => {
  const rules = parseRules(tokensCss).filter((r) => !r.at.length && !selectors(r).some(isDarkRoot));
  const bad = rules.filter((r) => r.decls.color && /^(#ffa933|#ff8f1f)$|var\(\s*--brand-primary\s*\)$/i.test(r.decls.color)).map((r) => `${r.selector} { color: ${r.decls.color} }`);
  assert.deepStrictEqual(bad, [], '品牌橙被用作文字色（白底仅 1.91:1）：\n  ' + bad.join('\n  '));
  for (const cls of ['.text-brand', '.price']) {
    const rule = rules.filter((r) => selectors(r).includes(cls)).pop();
    assert.ok(rule, `tokens.css 未找到规则 ${cls}`);
    assert.strictEqual(norm(rule.decls.color), 'var(--brand-primary-text)', `${cls} 的 color 应为 var(--brand-primary-text)，现为 ${rule.decls.color}`);
  }
});

// ═══════════ 阶段 C 追加：vant-theme.css 后续新增的三条规则 ═══════════
// Vant 自身的基础变量取自 main.js 引入的那份样式（node_modules/vant/lib/index.css 的 :root,:host）：
// 标签页 / 单元格 / 复选框 / 标签的文字与底色都是逐级引用它们的——这里读真实定义来解析，不手抄接线关系。
const VANT_BASE = readOrFail(path.resolve(__dirname, '../../h5/node_modules/vant/lib/index.css'));
const vantBase = () => themeVars(VANT_BASE, isRoot);

test('阶段 C 追加｜vant-theme.css :root 的 --van-tag-default-color：默认标签底色改深（#646566），实底与描边两种默认标签的文字对比度都 ≥ 4.5', (t) => {
  const vars = themeVars(vantCss, isRoot);
  assert.ok('--van-tag-default-color' in vars, 'vant-theme.css 的 :root 未声明 --van-tag-default-color');
  assert.ok(sameColor(vars['--van-tag-default-color'], '#646566'), `--van-tag-default-color 现为 ${vars['--van-tag-default-color']}，应为 #646566`);
  const resolve = makeResolver(vars, themeVars(tokensCss, isRoot), vantBase());
  // Vant 的接线：实底标签 .van-tag--default { background: var(--van-tag-default-color) }，文字 color: var(--van-tag-text-color)；
  //             描边标签 .van-tag--default.van-tag--plain { color: var(--van-tag-default-color) } + .van-tag--plain { background: var(--van-tag-plain-background) }
  for (const rule of ['.van-tag--default{background:var(--van-tag-default-color)}', '.van-tag--default.van-tag--plain{color:var(--van-tag-default-color)}', '.van-tag--plain{background:var(--van-tag-plain-background)']) assert.ok(VANT_BASE.includes(rule), 'Vant 基础样式里的接线变了（找不到 ' + rule + '…），本断言的接线关系需要复核');
  const solid = [['实底默认标签：白字压标签底', resolve('var(--van-tag-text-color)'), '标签底色', resolve('var(--van-tag-default-color)'), 4.5]];
  const plain = [['描边默认标签：标签色文字压描边底', resolve('var(--van-tag-default-color)'), '描边底', resolve('var(--van-tag-plain-background)'), 4.5]];
  for (const pairs of [solid, plain]) {
    t.diagnostic(pairs.map(([n, c, bgName, bg]) => `${n}：${c} 压${bgName}（${bg}）= ${contrast(c, bg).toFixed(2)}`).join('\n'));
    const below = belowThreshold(pairs);
    assert.deepStrictEqual(below, [], '默认标签文字对比度未达 4.5:1：\n  ' + below.join('\n  '));
  }
  // 组件库默认底色 --van-gray-6 配白字不达标：度量自检（证明上面两条确实拦得住回退）
  const vantDefault = makeResolver(vantBase(), themeVars(tokensCss, isRoot));
  assert.ok(contrast(resolve('var(--van-tag-text-color)'), vantDefault('var(--van-gray-6)')) < 4.5, '度量自检：组件库默认标签底 #969799 配白字应 < 4.5');
  assert.ok(contrast(vantDefault('var(--van-gray-6)'), vantDefault('var(--van-tag-plain-background)')) < 4.5, '度量自检：组件库默认标签色作描边文字压白底应 < 4.5');
});

test("阶段 C 追加｜vant-theme.css 暗色块：--van-text-color / --van-gray-7 / --van-background / --van-background-2 取暗色值，标签页与「组件库白色面」上的文字压底 ≥ 4.5", (t) => {
  const lightVant = themeVars(vantCss, isRoot), darkVant = themeVars(vantCss, isDarkRoot);
  const lightTokens = themeVars(tokensCss, isRoot), darkTokens = themeVars(tokensCss, isDarkRoot);
  const base = vantBase();
  const resolveDark = makeResolver(darkVant, darkTokens, lightVant, lightTokens, base);
  const resolveLight = makeResolver(lightVant, lightTokens, base); // 浅色（也是暗色块缺这些覆盖时的回退形态）
  // 取值冻结：主文字 #E8E9ED、灰 7 档 #A8ABB5；两个背景面都取暗色卡片底
  const FROZEN = { '--van-text-color': '#E8E9ED', '--van-gray-7': '#A8ABB5' };
  const bad = [];
  for (const [name, expected] of Object.entries(FROZEN)) {
    if (!(name in darkVant)) { bad.push(`${name} 未在 [data-theme='dark'] 块声明`); continue; }
    try { if (!sameColor(darkVant[name], expected)) bad.push(`${name} 现为 ${darkVant[name]}，应为 ${expected}`); } catch (e) { bad.push(`${name}: ${e.message}`); }
  }
  for (const name of ['--van-background', '--van-background-2']) {
    if (!(name in darkVant)) { bad.push(`${name} 未在 [data-theme='dark'] 块声明`); continue; }
    if (norm(darkVant[name]) !== 'var(--bg-card-solid)') bad.push(`${name} 现为 ${darkVant[name]}，应为 var(--bg-card-solid)`);
  }
  assert.deepStrictEqual(bad, [], '暗色块四个变量与契约不符：\n  ' + bad.join('\n  '));
  const surfaces = ['--van-background', '--van-background-2'];
  const surfacesDark = surfaces.map((n) => resolveDark(`var(${n})`));
  // 两个背景面在暗色下确实变暗（不再是组件库默认的 #f7f8fa / #fff）
  for (const name of surfaces) assert.ok(!sameColor(resolveDark(`var(${name})`), resolveLight(`var(${name})`)), `${name} 暗色下应不同于浅色取值`);
  // Vant 的接线（读真实定义）：以下「文字色变量」在基础样式里逐级引用到上面被覆盖的变量
  const WIRED = ['--van-tab-active-text-color', '--van-tab-text-color', '--van-cell-text-color', '--van-cell-group-title-color', '--van-field-label-color', '--van-checkbox-label-color'];
  for (const name of WIRED.concat(surfaces, ['--van-tabs-nav-background', '--van-cell-background'])) assert.ok(name in base, 'Vant 基础样式里没有变量 ' + name + '（组件库升级改了变量名，本断言需要复核）');
  for (const [text, via] of [['--van-tab-active-text-color', '--van-text-color'], ['--van-tab-text-color', '--van-gray-7'], ['--van-cell-text-color', '--van-text-color'], ['--van-field-label-color', '--van-text-color'], ['--van-checkbox-label-color', '--van-text-color']]) assert.strictEqual(norm(base[text]), `var(${via})`, `Vant 接线变了：${text} 现为 ${base[text]}`);
  const textColors = WIRED.concat(['--van-text-color', '--van-text-color-2', '--van-text-color-3', '--text-primary', '--text-secondary', '--text-placeholder']);
  const pairs = [], lines = [];
  for (const name of textColors) {
    const color = resolveDark(`var(${name})`);
    const row = [name.padEnd(28), color.padEnd(8)];
    surfaces.forEach((surface, i) => {
      const r = contrast(color, surfacesDark[i]);
      pairs.push([name, color, surface, surfacesDark[i], 4.5]);
      row.push(`${surface.replace('--van-', '')}=${r.toFixed(2)}`);
    });
    lines.push(row.join('  '));
  }
  t.diagnostic(`实算 ${pairs.length} 组（暗色底 ${[...new Set(surfacesDark)].join(' / ')}）：\n` + lines.join('\n'));
  const below = belowThreshold(pairs);
  assert.deepStrictEqual(below, [], '暗色下组件库文字压「白色面」未达 4.5:1：\n  ' + below.join('\n  '));
  // 度量自检：不覆盖 --van-text-color 时（组件库默认 #323233）压暗面不达标——证明这条覆盖是必需的
  const defaultText = resolveLight('var(--van-text-color)');
  assert.ok(contrast(defaultText, surfacesDark[1]) < 4.5, `度量自检：组件库默认主文字 ${defaultText} 压暗面应 < 4.5`);
});

test("阶段 C 追加｜vant-theme.css 暗色描边按钮：[data-theme='dark'] .van-button 的 --van-button-plain-background = var(--bg-card-solid)，四类描边按钮的亮字压描边底 ≥ 4.5", (t) => {
  const rule = parseRules(vantCss).find((r) => !r.at.length && norm(r.selector) === "[data-theme='dark'].van-button");
  assert.ok(rule, "缺规则 [data-theme='dark'] .van-button { … }");
  assert.strictEqual(norm(rule.decls['--van-button-plain-background']), 'var(--bg-card-solid)', `[data-theme='dark'] .van-button 里的 --van-button-plain-background 现为 ${rule.decls['--van-button-plain-background']}`);
  // 该变量只在暗色选择器下覆盖：浅色主题仍用组件库默认的白底
  assert.deepStrictEqual(declared(vantCss, ['--van-button-plain-background']).filter((d) => !/\[data-theme='dark'\]/.test(d)), [], '--van-button-plain-background 只应在 [data-theme=\'dark\'] 下覆盖');
  // Vant 的接线（读真实定义）：描边底 = --van-button-plain-background；描边按钮文字 = 该类型的 --van-button-<type>-background
  const base = vantBase();
  assert.ok(VANT_BASE.includes('.van-button--plain{background:var(--van-button-plain-background)}'), 'Vant 基础样式里的接线变了（.van-button--plain 的底色），本断言需要复核');
  const resolveDark = makeResolver(themeVars(vantCss, isDarkRoot), themeVars(tokensCss, isDarkRoot), themeVars(vantCss, isRoot), themeVars(tokensCss, isRoot), base);
  // 该覆盖写在 .van-button 作用域里（不在暗色根块上）：描边底取这条规则声明的值来解析
  const bg = resolveDark(rule.decls['--van-button-plain-background']);
  assert.ok(sameColor(bg, resolveDark('var(--bg-card-solid)')), `描边底应解析为暗色卡片底，实际 ${bg}`);
  const pairs = [], lines = [];
  for (const type of ['primary', 'success', 'danger', 'warning']) {
    assert.ok(VANT_BASE.includes(`.van-button--plain.van-button--${type}{color:var(--van-button-${type}-background)}`), `Vant 基础样式里的接线变了（.van-button--plain.van-button--${type} 的文字色），本断言需要复核`);
    const text = resolveDark(`var(--van-button-${type}-background)`);
    const ratio = contrast(text, bg);
    lines.push(`${type} 描边按钮：${text} 压 ${bg} = ${ratio.toFixed(2)}`);
    pairs.push([`${type} 描边按钮文字`, text, '描边底', bg, 4.5]);
    // 度量自检：同一个亮字压组件库默认的白底不达标（这正是把描边底换成暗卡片色的原因）
    assert.ok(contrast(text, resolveDark('var(--van-white)')) < 4.5, `度量自检：${type} 的亮字 ${text} 压白底应 < 4.5`);
  }
  t.diagnostic(lines.join('\n'));
  const below = belowThreshold(pairs);
  assert.deepStrictEqual(below, [], '暗色描边按钮文字对比度未达 4.5:1：\n  ' + below.join('\n  '));
});
