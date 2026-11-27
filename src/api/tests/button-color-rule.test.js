// LOOP-K N41（G-70/G-73/G-83）：type="danger" 留红清单守卫 + 主操作按钮行为级断言。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5SRC = path.resolve(__dirname, '..', '..', 'h5', 'src');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const settle = () => new Promise((r) => setImmediate(r));

// ───────── 留红清单（N41 需求 2；执行时已被移除的条目不计）─────────
// 每条：文件（相对 H5/src）+ 留红理由。清单之外出现 type="danger" 即失败（G-83）。
const KEEP_RED = [
  { file: 'views/Address.vue', reason: '删除地址（不可逆删除）' },
  { file: 'views/battle-royale/BrRoom.vue', reason: 'ELIMINADO 状态标签（危险警示）' },
  { file: 'views/my/SelfExclusion.vue', reason: '自助排除确认（限权/不可逆操作，v1.10 明示留红）' },
  // 以下条目在锚点清单里、执行时已被前面的卡移除——若文件重新出现且带 danger 会按清单外报出
];

/** 扫描 H5/src 全部 .vue 的 <template> 段（去 HTML 注释）里的字面量 type="danger"（导出供自测，G-83） */
function scanDanger(srcDir) {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!/\.vue$/i.test(e.name)) continue;
      const src = read(abs).replace(/<!--[\s\S]*?-->/g, '');
      const tpl = src.match(/<template>[\s\S]*<\/template>/i);
      if (!tpl) continue;
      const rel = path.relative(srcDir, abs).replace(/\\/g, '/');
      const lines = tpl[0].split('\n');
      lines.forEach((line, i) => {
        if (/type\s*=\s*["']danger["']/.test(line)) {
          const tagm = /<([A-Za-z][A-Za-z0-9-]*)/.exec(line);
          hits.push({ file: rel, line: i + 1, tag: tagm ? tagm[1] : '?', snippet: line.trim().slice(0, 90) });
        }
      });
    }
  };
  walk(srcDir);
  return hits;
}
module.exports = { scanDanger, KEEP_RED };

test('N41 (a) 全站 type="danger" 与留红清单逐一对应（清单外出现即失败）', () => {
  const hits = scanDanger(H5SRC);
  const byFile = {};
  for (const h of hits) (byFile[h.file] = byFile[h.file] || []).push(h);
  const expectedFiles = KEEP_RED.map((k) => k.file);
  const extra = hits.filter((h) => !expectedFiles.includes(h.file));
  assert.deepStrictEqual(extra, [], `清单之外的 type="danger"：\n  ${extra.map((h) => `${h.file}:${h.line} <${h.tag}> ${h.snippet}`).join('\n  ')}`);
  // 诊断行：每处留红输出理由
  for (const [file, list] of Object.entries(byFile)) {
    const reason = (KEEP_RED.find((k) => k.file === file) || {}).reason || '不在清单';
    for (const h of list) console.log(`  留红（${reason}）${file}:${h.line} <${h.tag}>`);
  }
  assert.ok(hits.length >= 3, '留红清单的三处应真实存在（Address 删除 / BrRoom ELIMINADO / SelfExclusion 排除确认）');
});

// ───────── (b) 行为级：装载真实组件并渲染，断言主操作按钮的 type ─────────
const load = (m) => require(require.resolve(m, { paths: [path.resolve(H5SRC, '..')] }));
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

/** 编译模板取 render；返回挂载后的组件。van-* 记录型桩（type 属性可查） */
async function mountRel(rel, extraStubs = {}) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: rel });
  assert.ok(!errors.length, rel + ' SFC 解析失败');
  const compiled = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  const comp = evalModule(compiled ? compiled.content : descriptor.script.content, {
    vue: { ref, computed: vue.computed, watch: vue.watch, onMounted: () => {}, onUnmounted: () => {} },
    'vue-router': { useRoute: () => ({ params: { id: '8001' }, query: {} }), useRouter: () => ({ push() {}, back() {} }) },
    vant: { showToast: () => {}, showDialog: () => {} },
    'vue-i18n': { useI18n: () => ({ t: (k) => k }) },
    '../utils/api': { default: { get: async () => ({ code: 200, data: null }), post: async () => ({ code: 200, data: null }) }, userFacingMsg: (m) => m },
    '../stores/user': { useUserStore: () => ({ isLoggedIn: true, nickname: 'x' }) },
    '../utils/money': { fmtMinor: (c) => String(c) },
    '../utils/labels': { levelLabel: () => '' },
    '../utils/debounce': { debounce: (fn) => fn },
    ...extraStubs,
  }).default;
  const tpl = sfc.compileTemplate({ source: descriptor.template.content, filename: rel, id: 'qa', compilerOptions: compiled ? { bindingMetadata: compiled.bindings } : {} });
  comp.render = evalModule(tpl.code, { 'vue': vue }).render;
  const inner = ref(null);
  const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
  const app = noopRenderer.createApp({ render: () => h(comp, { ref: inner }) });
  app.config.globalProperties.$t = (k) => k;
  app.config.globalProperties.$router = { push() {}, back() {} };
  app.config.globalProperties.mxMoney = (v) => String(v);
  app.config.globalProperties.$formatCurrency = (v) => String(v);
  app.config.warnHandler = () => {};
  app.mount({});
  await settle();
  return inner.value;
}
/** 模板 AST 里 van-button 的静态 attrs（挂载桩不透传 props，这里直接从编译模板读） */
const buttonAttrs = (rel) => {
  const source = read(path.join(H5SRC, rel));
  const { descriptor } = sfc.parse(source, { filename: rel });
  const root = tplParse(descriptor.template.content);
  return elements(root).filter((el) => el.tag === 'van-button').map((el) => {
    const props = {};
    for (const p of el.props) if (p.type === 6) props[p.name] = p.value ? p.value.content : true;
    return props;
  });
};

test('N41 (b) 登录/盒子详情/充值/开盒结果：主操作按钮 type=primary 非 danger；SetUp 退出登录中性描边；Address 删除留红', () => {
  for (const rel of ['views/Login.vue', 'views/BoxDetail.vue', 'views/pay/PayMx.vue', 'views/fair/FairOpen.vue']) {
    const btns = buttonAttrs(rel);
    const primaries = btns.filter((b) => b.type === 'primary');
    assert.ok(primaries.length >= 1, `${rel} 应有主操作按钮`);
    assert.deepStrictEqual(btns.filter((b) => b.type === 'danger'), [], `${rel} 不应再有 type="danger"`);
  }
  // SetUp：退出登录按钮不带 type 且带 plain
  const setUp = buttonAttrs('views/my/SetUp.vue');
  const logout = setUp.find((b) => b.plain !== undefined && b.type === undefined);
  assert.ok(logout, 'SetUp.vue 退出登录应为 plain 无 type（中性描边）');
  assert.deepStrictEqual(setUp.filter((b) => b.type === 'danger'), [], 'SetUp.vue 不应再有 danger');
  // Address：删除按钮保留 danger
  const addr = buttonAttrs('views/Address.vue');
  assert.ok(addr.some((b) => b.type === 'danger'), 'Address.vue 删除按钮应保留 type="danger"');
});

test('N41 (b) 非 Vant 主操作按钮（5 条 CTA）背景为 var(--brand-primary) + color var(--c-on-light)', () => {
  const cases = [
    ['components/onboarding/OnboardingHost.vue', '.ob-btn'],
    ['components/onboarding/OnboardingHost.vue', '.ob-charge'],
    ['components/popup/RegisterGate.vue', '.rg-cta'],
    ['components/popup/ExitRetain.vue', '.er-cta'],
    ['components/popup/WelcomeGift.vue', '.wg-cta'],
  ];
  for (const [rel, sel] of cases) {
    const css = sfc.parse(read(path.join(H5SRC, rel)), { filename: rel }).descriptor.styles.map((x) => x.content).join('\n');
    const m = new RegExp(sel.replace(/[.*+?${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(css.replace(/\/\*[\s\S]*?\*\//g, ''));
    assert.ok(m, `${rel} 缺 ${sel} 规则`);
    assert.ok(m[1].includes('var(--brand-primary)'), `${rel} ${sel} 背景应为 var(--brand-primary)`);
    assert.ok(m[1].includes('var(--c-on-light)'), `${rel} ${sel} 文字应为 var(--c-on-light)`);
  }
});

test('N41 (c) 选中态覆盖与选中符号深棕（vant-theme.css）', () => {
  const css = read(path.join(H5SRC, 'styles/vant-theme.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rootVars = css.match(/:root\s*\{[\s\S]*?\n\}/)[0];
  for (const v of ['--van-tabs-bottom-bar-color: var(--brand-primary)', '--van-switch-on-background: var(--brand-primary)', '--van-checkbox-checked-icon-color: var(--brand-primary)', '--van-radio-checked-icon-color: var(--brand-primary)', '--van-tabbar-item-active-color: var(--brand-primary-text)']) {
    assert.ok(rootVars.includes(v), `:root 缺选中态覆盖 ${v}`);
  }
  assert.ok(/\.van-button--plain\.van-button--primary\s*\{\s*color:\s*var\(--brand-primary-text\);?\s*\}/.test(css), '缺 plain 主按钮文字规则');
  assert.ok(/\.van-checkbox__icon--checked \.van-icon\s*\{\s*color:\s*var\(--c-on-light\);?\s*\}/.test(css), '缺复选选中符号深棕规则');
  assert.ok(/\.van-radio__icon--checked \.van-icon\s*\{\s*color:\s*var\(--c-on-light\);?\s*\}/.test(css), '缺单选选中符号深棕规则');
  // --van-primary-color 保持蓝（链接与信息，G-70）
  const rootBlock = css.match(/:root\s*\{[\s\S]*?\n\}/)[0];
  assert.ok(/--van-primary-color:\s*var\(--van-blue\)/.test(rootBlock), '--van-primary-color 应保持蓝');
});

// ───────── 自测夹具（G-83）：故意写错的样例必须报出 ─────────
test('N41 (a) 自测：夹具应报的样例全部报出', () => {
  const fs2 = require('fs');
  const os = require('os');
  const tmp = fs2.mkdtempSync(path.join(os.tmpdir(), 'n41-scan-'));
  try {
    fs2.mkdirSync(path.join(tmp, 'views'), { recursive: true });
    // 清单外 van-button danger → 报
    fs2.writeFileSync(path.join(tmp, 'views', 'Bad.vue'), '<template><van-button type="danger">X</van-button></template>');
    // 清单外 van-tag danger → 报
    fs2.writeFileSync(path.join(tmp, 'views', 'BadTag.vue'), '<template><van-tag type="danger">Y</van-tag></template>');
    // 注释里的 danger → 不报
    fs2.writeFileSync(path.join(tmp, 'views', 'Note.vue'), '<template><!-- type="danger" in comment --><van-button type="primary">Z</van-button></template>');
    const hits = scanDanger(tmp);
    const files = hits.map((h) => path.basename(h.file)).sort();
    assert.deepStrictEqual(files, ['Bad.vue', 'BadTag.vue'], `应报清单外两处、不报注释：${JSON.stringify(hits)}`);
  } finally {
    fs2.rmSync(tmp, { recursive: true, force: true });
  }
});
