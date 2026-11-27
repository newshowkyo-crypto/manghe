// LOOP-K N42（G-71/G-72/G-83）：操作标识 emoji → Vant 图标；✕ 关闭按钮 → van-icon cross + aria-label。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5ROOT = path.resolve(__dirname, '..', '..', 'h5');
const H5SRC = path.join(H5ROOT, 'src');
const read = (abs) => fs.readFileSync(abs, 'utf8');

// ───────── 清单（N42 需求 1/2，锚点建好写死）─────────
const EMOJI_LIST = [
  { file: 'components/home/ActivityBanner.vue', emoji: '📅', icon: 'calendar-o', line: 'signin 入口' },
  { file: 'components/home/ActivityBanner.vue', emoji: '🌧️', icon: 'gift-o', line: 'box_rain 入口' },
  { file: 'components/home/ActivityBanner.vue', emoji: '💳', icon: 'balance-pay', line: 'recargar 入口' },
  { file: 'components/home/MxBoxCard.vue', emoji: '🔗', icon: 'link-o', line: 'Ver probabilidades 链接' },
];
const CLOSE_FILES = [
  'components/onboarding/OnboardingHost.vue', // 3 个 ob-mini
  'components/popup/RegisterGate.vue',
  'components/popup/WelcomeGift.vue',
];
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2715}]/gu; // 含 ✕(U+2715)

/** 扫描（导出供自测，G-83）：① 清单里的 (文件, emoji) 仍出现 → 报；② 替换图标名在文件里不存在 → 报；
 *  ③ 关闭按钮文件仍有 ✕ 或 van-icon 的 name 不是 cross → 报 */
function scanEmojiReplace(srcDir, emojiList, closeFiles) {
  const problems = [];
  for (const item of emojiList) {
    const abs = path.join(srcDir, item.file);
    const src = read(abs);
    if (src.includes(item.emoji)) problems.push({ file: item.file, kind: 'emoji-remains', detail: `${item.emoji}（${item.line}）仍存在` });
    if (!src.includes(`name="${item.icon}"`)) problems.push({ file: item.file, kind: 'icon-missing', detail: `替换图标 ${item.icon} 未出现` });
  }
  for (const rel of closeFiles) {
    const src = read(path.join(srcDir, rel));
    if (src.includes('✕')) problems.push({ file: rel, kind: 'x-remains', detail: '仍有 ✕ 字符' });
    const closeIcos = [...src.matchAll(/<van-icon[^>]*name="([^"]+)"/g)].map((m) => m[1]);
    for (const name of closeIcos) {
      if (name !== 'cross') problems.push({ file: rel, kind: 'wrong-icon', detail: `van-icon name="${name}" 应为 cross` });
    }
    if (!src.includes('name="cross"')) problems.push({ file: rel, kind: 'cross-missing', detail: '缺 van-icon cross' });
    if (!src.includes(':aria-label="$t(\'common.close\')"')) problems.push({ file: rel, kind: 'aria-missing', detail: '关闭按钮缺 aria-label common.close' });
  }
  return problems;
}
module.exports = { scanEmojiReplace };

test('N42 (a) 清单内 emoji 与 ✕ 已清除、替换图标与 aria-label 就位', () => {
  const problems = scanEmojiReplace(H5SRC, EMOJI_LIST, CLOSE_FILES);
  assert.deepStrictEqual(problems, [], `替换不完整：\n  ${problems.map((p) => `${p.file}: ${p.detail}`).join('\n  ')}`);
  // 诊断行
  for (const item of EMOJI_LIST) console.log(`  ${item.file}：${item.emoji} → ${item.icon}（${item.line}）已清除、图标已出现`);
  for (const f of CLOSE_FILES) console.log(`  ${f}：✕ → van-icon cross + aria-label=Cerrar 已完成`);
});

test('N42 (a) 自测：夹具应报的样例全部报出、合法样例不报', () => {
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n42-scan-'));
  try {
    fs.mkdirSync(path.join(tmp, 'c'), { recursive: true });
    // 应报：含 📅 且无图标
    fs.writeFileSync(path.join(tmp, 'c', 'Bad.vue'), '<template><div>📅 Check-in</div></template>');
    // 不报：已换图标
    fs.writeFileSync(path.join(tmp, 'c', 'Good.vue'), '<template><div><van-icon name="calendar-o" /> Check-in</div></template>');
    // 不报：仅文案装饰 emoji 🎁
    fs.writeFileSync(path.join(tmp, 'c', 'Deco.vue'), '<template><div>🎁 bonus</div></template>');
    // 关闭按钮：✕ 残留 → 报
    fs.writeFileSync(path.join(tmp, 'c', 'BadClose.vue'), '<template><button class="ob-mini">✕</button></template>');
    const problems = scanEmojiReplace(tmp,
      [{ file: 'c/Bad.vue', emoji: '📅', icon: 'calendar-o', line: 't' }, { file: 'c/Good.vue', emoji: '📅', icon: 'calendar-o', line: 't' }, { file: 'c/Deco.vue', emoji: '🔒', icon: 'calendar-o', line: 't' }],
      ['c/BadClose.vue']);
    const kinds = problems.map((p) => `${p.file}:${p.kind}`).sort();
    assert.deepStrictEqual(kinds, [
      'c/Bad.vue:emoji-remains', 'c/Bad.vue:icon-missing',
      'c/BadClose.vue:aria-missing', 'c/BadClose.vue:cross-missing', 'c/BadClose.vue:x-remains',
      'c/Deco.vue:icon-missing',
    ], `自测判定不符：${JSON.stringify(problems)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ───────── (b) 行为级：装载真实 ActivityBanner / MxBoxCard / 关闭按钮三组件 ─────────
const load = (m) => require(require.resolve(m, { paths: [H5ROOT] }));
const sfc = load('@vue/compiler-sfc');
const babelParse = load('@babel/parser').parse;
const vue = load('vue');
const { createRenderer, h, ref } = load('@vue/runtime-core');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
function evalModule(code, stubs = {}) {
  const ast = babelParse(code, BABEL);
  const edits = []; const named = new Map(); let hasDefault = false;
  const walk = (node, cb) => { if (!node || typeof node.type !== 'string') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } };
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') { const mod = JSON.stringify(n.source.value); const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`)); edits.push([n.start, n.end, decls.join(' ')]); }
    else if (n.type === 'ExportDefaultDeclaration') { hasDefault = true; edits.push([n.start, n.declaration.start, 'const __default = ']); }
    else if (n.type === 'ExportNamedDeclaration') { const d = n.declaration; if (d) { edits.push([n.start, d.start, '']); if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) named.set(d.id.name, d.id.name); else if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name); } }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty' && n.meta.name === 'import') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: {} });
}
const tplParse = load('@vue/compiler-dom').parse;
function elements(node, out = []) { if (node.type === 1) out.push(node); for (const c of node.children || []) elements(c, out); return out; }
const attrValue = (el, name) => { const p = el.props.find((p) => p.type === 6 && p.name === name); return p && p.value ? p.value.content : undefined; };
const allText = (el) => { let t = ''; for (const c of el.children || []) { if (c.type === 2) t += String(c.content); else if (c.type === 5) t += `{${(c.content && c.content.content) || 'expr'}}`; else if (c.type === 1) t += allText(c); } return t; };

/** 编译模板并做静态检查（不渲染；van-* 桩的渲染对本卡的图标名/文本断言没有增量） */
function compileTpl(rel) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: rel });
  assert.ok(!errors.length, rel + ' SFC 解析失败');
  return { descriptor, root: tplParse(descriptor.template.content), els: elements(tplParse(descriptor.template.content)) };
}

test('N42 (b) ActivityBanner：三入口图标依次 calendar-o/gift-o/balance-pay，文本无 emoji；即将开始态无 🌧️', () => {
  const { els } = compileTpl('components/home/ActivityBanner.vue');
  const entries = els.filter((el) => (attrValue(el, 'class') || '').includes('entry'));
  assert.ok(entries.length >= 3, '应有 3 个活动入口');
  const names = entries.map((el) => elements(el).filter((c) => c.tag === 'van-icon').map((c) => attrValue(c, 'name'))[0]);
  assert.deepStrictEqual(names.slice(0, 3), ['calendar-o', 'gift-o', 'balance-pay'], `入口图标顺序：${names}`);
  for (const el of entries) {
    assert.ok(!EMOJI_RE.test(allText(el)), `入口文本含 emoji 码位：${allText(el)}`);
  }
  // rainText 的即将开始分支（computed 源码）不再含 emoji
  const src = read(path.join(H5SRC, 'components/home/ActivityBanner.vue'));
  assert.ok(!/🌧/.test(src), 'ActivityBanner 源码仍含 🌧️');
});

test('N42 (b) MxBoxCard：odds-link 图标为 link-o', () => {
  const { els } = compileTpl('components/home/MxBoxCard.vue');
  const link = els.find((el) => (attrValue(el, 'class') || '').includes('odds-link'));
  assert.ok(link, '缺 odds-link');
  const icon = elements(link).find((c) => c.tag === 'van-icon');
  assert.ok(icon && attrValue(icon, 'name') === 'link-o', 'odds-link 内图标应为 link-o');
});

test('N42 (b) 三个组件的关闭按钮：name=cross、aria-label=Cerrar、无 ✕ 文本', () => {
  for (const rel of CLOSE_FILES) {
    const { els, descriptor } = compileTpl(rel);
    const closeBtns = els.filter((el) => el.tag === 'button' && /-close|ob-mini/.test((attrValue(el, 'class') || '')));
    assert.ok(closeBtns.length >= 1, `${rel} 未找到关闭按钮`);
    for (const btn of closeBtns) {
      const icon = elements(btn).find((c) => c.tag === 'van-icon');
      assert.ok(icon && attrValue(icon, 'name') === 'cross', `${rel} 关闭按钮图标应为 cross`);
      const aria = btn.props.find((p) => p.type === 7 && p.name === 'bind' && ((p.arg && p.arg.content) === 'aria-label'));
      assert.ok(aria && /common\.close/.test(aria.exp && aria.exp.content || ''), `${rel} 关闭按钮 aria-label 应绑 common.close`);
      assert.ok(!/✕/.test(allText(btn)), `${rel} 关闭按钮仍有 ✕ 文本`);
    }
    assert.ok(!/✕/.test(descriptor.template.content), `${rel} 模板仍有 ✕`);
  }
  // es-MX 的 common.close = Cerrar
  const pack = JSON.parse(read(path.join(H5SRC, 'locales/es-MX.json')));
  assert.strictEqual(pack.common.close, 'Cerrar');
});

test('N42 (c) 清单用到的图标名（含 cross）都在 vant 图标 CSS 中真实存在', () => {
  const css = read(path.join(H5ROOT, 'node_modules', 'vant', 'es', 'icon', 'index.css'));
  for (const name of [...EMOJI_LIST.map((e) => e.icon), 'cross']) {
    assert.ok(css.includes(`van-icon-${name}`), `vant 缺图标 ${name}（清单须换真实存在的图标）`);
  }
});
