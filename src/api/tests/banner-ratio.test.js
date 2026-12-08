// LOOP-K N38（G-74/G-07）：轮播比例配置、默认横幅与占位图生成物、橱窗封面样式、/admin/banners ratio、asset-mapper 横幅段删除。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const BASE = path.resolve(__dirname, '..', '..', '..');
const H5ROOT = path.join(BASE, 'src', 'h5');
const H5SRC = path.join(H5ROOT, 'src');
const API = path.resolve(__dirname, '..');
const read = (abs) => fs.readFileSync(abs, 'utf8');

// ───────── (a) 生成物 ─────────
const BANNER_LINES = [
  'Cajas misteriosas con premios reales',
  'Probabilidades públicas y verificables',
  'Retiro por SPEI a tu CLABE',
];
test('N38 (a) 生成物：--out 与仓库内四个文件逐字节相同；横幅 1280x720、文案定死、无禁词', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n38-out-'));
  try {
    const { execFileSync } = require('child_process');
    execFileSync(process.execPath, [path.join(API, 'scripts', 'gen-icons.js'), '--out', out], { stdio: 'pipe' });
    const rels = [
      'h5/public/assets/mx/banner/banner-1.svg',
      'h5/public/assets/mx/banner/banner-2.svg',
      'h5/public/assets/mx/banner/banner-3.svg',
      'h5/public/assets/mx/placeholder.svg',
    ];
    for (const rel of rels) {
      const a = fs.readFileSync(path.join(out, rel));
      const b = fs.readFileSync(path.join(H5ROOT, 'public', rel.replace(/^h5\/public\//, '')));
      assert.ok(a.equals(b), `生成物与仓库内不一致：${rel}`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
  const CJK = /[\u3400-\u9fff]/;
  const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  BANNER_LINES.forEach((line, i) => {
    const svg = read(path.join(H5ROOT, 'public', `assets/mx/banner/banner-${i + 1}.svg`));
    const m = /width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    assert.ok(m, `banner-${i + 1} 缺 width/height/viewBox`);
    const [, w, h] = m;
    assert.strictEqual(Number(w) / Number(h), 16 / 9, `banner-${i + 1} 比例不是 16:9`);
    assert.strictEqual(svg.includes(`>${line}<`), true, `banner-${i + 1} 文案不是定死三句之一：${line}`);
    assert.ok(!CJK.test(svg), `banner-${i + 1} 含 CJK`);
    assert.ok(!/v6max/i.test(svg), `banner-${i + 1} 含 V6MAX`);
    assert.ok(!EMOJI.test(svg), `banner-${i + 1} 含 emoji 码位`);
    for (const banned of ['JUGAR', 'GRATIS', 'sábado']) assert.ok(!svg.includes(banned), `banner-${i + 1} 含旧文案禁词 ${banned}`);
  });
  const ph = read(path.join(H5ROOT, 'public', 'assets/mx/placeholder.svg'));
  const pm = /width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)"/.exec(ph);
  assert.ok(pm && pm[1] === pm[2] && pm[1] === '512', '占位图应为 512x512');
});

// ───────── (b) 行为：装载真实 Home.vue ─────────
const load = (m) => require(require.resolve(m, { paths: [H5ROOT] }));
const sfc = load('@vue/compiler-sfc');
const babelParse = load('@babel/parser').parse;
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
const settle = () => new Promise((r) => setImmediate(r));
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
function storageFake(initial) { const map = new Map(Object.entries(initial || {})); return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem() {}, removeItem() {} }; }

async function mountHome({ systemResponse, systemThrows = false, calls }) {
  const vue = load('vue');
  const { createRenderer, h, ref } = load('@vue/runtime-core');
  const source = read(path.join(H5SRC, 'views/Home.vue'));
  const { descriptor, errors } = sfc.parse(source, { filename: 'Home.vue' });
  assert.ok(!errors.length, 'Home.vue SFC 解析失败');
  const mountedFns = [];
  const callsLocal = calls;
  const compiled = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  const savedLS0 = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storageFake({}), configurable: true });
  const comp = evalModule(compiled ? compiled.content : descriptor.script.content, {
    vue: { ref, computed: vue.computed, watch: vue.watch, onMounted: (fn) => mountedFns.push(fn), onUnmounted: () => {} },
    '../components/common/LanguagePicker.vue': { default: { render: () => null } }, // X09：语言入口桩
    '../utils/api': {
      default: {
        get: async (url) => {
          callsLocal.push(url);
          if (systemThrows && url === '/config/system') throw new Error('network');
          if (url === '/config/system') return { code: 200, data: systemResponse || {} };
          if (url === '/config/banners') return { code: 200, data: { banners: [] } };
          if (url === '/fair/list') return { code: 200, data: { boxes: [] } };
          return { code: 200, data: {} };
        },
      },
    },
    '../components/home/MxBoxCard.vue': { default: { name: 'MxBoxCard', render: () => null } },
    '../components/home/ActivityBanner.vue': { default: { name: 'ActivityBanner', render: () => null } },
    '../components/home/DailyFreeTimer.vue': { default: { name: 'DailyFreeTimer', render: () => null } },
    '../components/home/TopWinners.vue': { default: { name: 'TopWinners', render: () => null } },
    'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ query: {} }) },
  }).default;
  // compileTemplate 出 render（<script setup> 的顶层绑定要靠 bindingMetadata 生成 $setup.x 访问）；
  // 模板代码带 import 语句——evalModule 的 stub 表按模块名取（'vue'）
  const tpl = sfc.compileTemplate({ source: descriptor.template.content, filename: 'Home.vue', id: 'qa', compilerOptions: compiled ? { bindingMetadata: compiled.bindings } : {} });
  assert.deepStrictEqual(tpl.errors || [], [], 'Home.vue 模板编译失败');
  comp.render = evalModule(tpl.code, { 'vue': load('vue') }).render;
  // van-* 桩（记录型，不渲染）与全局 $t
  const NATIVE = new Set(('a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hr html i iframe img input ins kbd label legend li link main map mark menu meta nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp script section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr').split(' '));
  const tplParsed = sfc.parse(descriptor.template.content, { filename: 'tpl.vue' });
  const tags = new Set();
  (function walkTemplate(code) {
    for (const m of code.matchAll(/_component_([A-Za-z0-9_-]+)/g)) tags.add(m[1].replace(/_/g, '-'));
    for (const m of code.matchAll(/_createElementVNode\("([a-z0-9-]+)"/g)) if (!NATIVE.has(m[1])) tags.add(m[1]);
  })(tpl.code);
  void tplParsed;
  const inner = ref(null);
  const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
  try {
    const app = noopRenderer.createApp({ render: () => h(comp, { ref: inner }) });
    for (const tag of tags) app.component(tag, { name: 'Stub_' + tag, inheritAttrs: false, render: () => null });
    app.config.globalProperties.$t = (k) => k;
    app.config.warnHandler = () => {};
    app.mount({});
    for (const fn of mountedFns) { try { await fn(); } catch { /* 各自静默 */ } }
    await settle(); await settle();
    // <script setup> 的顶层绑定经实例的 setupState 暴露（ref 自动解包成字符串值）
    const exposed = inner.value && inner.value.$ && inner.value.$.setupState;
    return { bannerRatio: exposed ? String(exposed.bannerRatio) : undefined };
  } finally {
    if (savedLS0) Object.defineProperty(globalThis, 'localStorage', savedLS0); else delete globalThis.localStorage;
  }
}

test('N38 (b) banner_ratio=4/3 → aspect-ratio 4 / 3；非法/缺键/抛错 → 16 / 9；/config/banners 照常请求', async () => {
  for (const [systemResponse, expected, label] of [
    [{ banner_ratio: '4 / 3' }, '4 / 3', '合法 4/3'],
    [{ banner_ratio: 'abc' }, '16 / 9', '非法字符串'],
    [{ banner_ratio: 16 }, '16 / 9', '数字'],
    [{ banner_ratio: '' }, '16 / 9', '空串'],
    [{}, '16 / 9', '缺键'],
  ]) {
    const calls = [];
    const vm = await mountHome({ systemResponse, calls });
    assert.strictEqual(vm && vm.bannerRatio, expected, `case ${label}: 得到 ${vm && vm.bannerRatio}`);
    assert.ok(calls.includes('/config/banners'), `${label}: /config/banners 未请求`);
    assert.ok(calls.includes('/config/system'), `${label}: /config/system 未请求`);
  }
  const calls = [];
  const vm = await mountHome({ systemThrows: true, calls });
  assert.strictEqual(vm && vm.bannerRatio, '16 / 9', '抛错应回落 16 / 9');
});

// ───────── (c) 样式 ─────────
function parseRules(css) {
  const parts = css.replace(/\/\*[\s\S]*?\*\//g, '').split(/([{}])/);
  const rules = [], stack = [];
  for (let i = 0; i < parts.length; i++) {
    const tok = parts[i], next = parts[i + 1];
    if (tok === '{') continue;
    if (tok === '}') { stack.pop(); continue; }
    if (next === '{') { stack.push({ prelude: tok.trim(), at: /^@/.test(tok.trim()) }); continue; }
    if (next === '}' && stack.length && !stack[stack.length - 1].at) {
      const decls = {};
      for (const part of tok.split(';')) { const c = part.indexOf(':'); if (c > 0) decls[part.slice(0, c).trim()] = part.slice(c + 1).trim(); }
      rules.push({ selector: stack[stack.length - 1].prelude, decls });
    }
  }
  return rules;
}
const declsFor = (css, sel) => parseRules(css).filter((r) => r.selector.split(',').map((s) => s.trim()).includes(sel)).reduce((acc, r) => Object.assign(acc, r.decls), {});

test('N38 (c) 样式：.banner 无 height；.banner-img cover；橱窗封面 aspect-ratio:1 + cover 无 height', () => {
  const homeCss = sfc.parse(read(path.join(H5SRC, 'views/Home.vue')), { filename: 'Home.vue' }).descriptor.styles.map((x) => x.content).join('\n');
  assert.deepStrictEqual(declsFor(homeCss, '.banner').height, undefined, '.banner 不应再写死 height');
  assert.strictEqual(declsFor(homeCss, '.banner-img')['object-fit'], 'cover', '.banner-img 应 object-fit: cover');
  const shopCss = sfc.parse(read(path.join(H5SRC, 'views/Shop.vue')), { filename: 'Shop.vue' }).descriptor.styles.map((x) => x.content).join('\n');
  const d = declsFor(shopCss, '.goods-img');
  assert.strictEqual(d['aspect-ratio'], '1', '橱窗封面应 aspect-ratio: 1');
  assert.strictEqual(d['object-fit'], 'cover', '橱窗封面应 object-fit: cover');
  assert.deepStrictEqual(d.height, undefined, '橱窗封面不应写死 height');
});

// ───────── (d) 接口：GET /admin/banners 的 ratio ─────────
test('N38 (d) GET /admin/banners：ratio 随 sys_config 返回、非法回落、无表不抛错', () => {
  process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'banner-ratio-n38.db');
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }
  const Database = require('better-sqlite3');
  const mx = require('../routes/admin-mx');
  const layer = mx.stack.find((l) => l.route && l.route.path === '/banners' && l.route.methods.get);
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  const call = (db) => {
    let out = null;
    const req = { headers: {}, query: {} };
    const res = { json: (b) => { out = b; } };
    if (db) {
      const orig = require('../lib/db').getDB;
      require('../lib/db').getDB = () => db;
      try { handle(req, res); } finally { require('../lib/db').getDB = orig; }
    } else {
      handle(req, res);
    }
    return out;
  };
  // 夹具库：只有 track_settings，没有 sys_config → 不抛错、回落 16 / 9
  const db0 = new Database(process.env.MX_DB_PATH);
  db0.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  let out = call(db0);
  assert.strictEqual(out.data.ratio, '16 / 9', '无 sys_config 表应回落 16 / 9');
  // 建表 + 各种值
  db0.exec(`CREATE TABLE sys_config (key TEXT PRIMARY KEY, value TEXT)`);
  const setKey = (v) => { db0.prepare('DELETE FROM sys_config').run(); if (v !== null) db0.prepare('INSERT INTO sys_config (key, value) VALUES (?, ?)').run('banner_ratio', v); };
  setKey(null); out = call(db0);
  assert.strictEqual(out.data.ratio, '16 / 9', '无键应回落');
  setKey('4 / 3'); out = call(db0);
  assert.strictEqual(out.data.ratio, '4 / 3', '合法值应原样返回');
  setKey('abc'); out = call(db0);
  assert.strictEqual(out.data.ratio, '16 / 9', '非法值应回落');
  db0.close();
});

// ───────── (e) 静态：asset-mapper 无 banner 残留 ─────────
test('N38 (e) asset-mapper.js 源码不含 banner（生成段与专用接线已删）', () => {
  const src = read(path.join(API, 'scripts', 'asset-mapper.js'));
  assert.ok(!/banner/i.test(src), 'asset-mapper.js 仍含 banner 引用');
});
