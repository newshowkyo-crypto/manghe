// 阶段 C 追加修复（十项）回归网：对真实代码做行为级断言
// 做法：
//   · 模块（utils/api.js、stores/user.js、router/index.js）与 Options API 组件的脚本：用 @babel/parser 定位 import / export / import.meta，
//     换成桩后求值原源码（取法同 h5-locale-spanish.test.js 的 loadLabels）——被测函数体一字不改；
//   · Options API 组件：export default 对象经 @vue/runtime-core 的 createRenderer（空节点操作）真实挂载，mounted / watch / beforeUnmount 照常执行；
//   · <script setup> 组件：官方 compileScript 编译后求值，调用 setup() 取顶层绑定；
//   · 模板：官方 compileTemplate 编译出 render，经 vue/server-renderer 渲染成 HTML；van-* 组件换成记录型桩（属性、插槽内容、事件处理函数）。
//   window / document / localStorage / sessionStorage / getComputedStyle / 定时器是记录型假件：按用例安装到 globalThis，用例结束即恢复。
// 边界：只读被测文件，不改任何实现；后端 routes/login.js、routes/auth.js 只当文本读取（取实际返回的 ERR_ 码与 msg 字面量）。
// 不覆盖（需真实浏览器）：浮条与购买栏的真实几何位置、点击穿透、toast 的真实展示、路由的真实跳转。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const H5SRC = path.join(H5, 'src');
const API_SRC = path.resolve(__dirname, '..');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const load = (m) => require(require.resolve(m, { paths: [H5] })); // 从 H5 的 node_modules 取官方编译器与运行时（API 包自身不依赖它们）
const sfc = load('@vue/compiler-sfc');
const tplParse = load('@vue/compiler-dom').parse;
const babelParse = load('@babel/parser').parse;
const vue = load('vue');
const { renderToString } = load('vue/server-renderer');
const { createRenderer, h, ref: vueRef, nextTick } = load('@vue/runtime-core');
const { AxiosHeaders } = load('axios'); // 与浏览器端同一个请求头类：拦截器的 hadToken 判定要兼容它的 get()
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };
const settle = () => new Promise((r) => setImmediate(r)); // 让已排队的 promise 链全部跑完

// ───────── 语言包取值 ─────────
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(read(path.join(H5SRC, 'locales', name + '.json')).replace(/^\uFEFF/, ''));
/** 真实语言包的 t()：记录每次调用的 (键, 参数)，按 {x} 占位符插值 */
function makeT(packName = 'es-MX') {
  const pack = loadPack(packName);
  const calls = [];
  const text = (key) => (typeof lookup(pack, key) === 'string' ? lookup(pack, key) : '<<missing:' + key + '>>');
  const t = (key, params) => { calls.push([key, params]); return params ? text(key).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : text(key); };
  return { t, text, calls, locale: packName };
}

// ───────── 模块求值：import / export / import.meta 换成桩，其余源码原样执行 ─────────
function walk(node, cb) {
  if (!node || typeof node.type !== 'string') return;
  cb(node);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb);
  }
}
/** stubs：模块说明符 → 命名空间对象（默认导出放在 default 上）。import.meta.env 换成 metaEnv。返回 { default, ...具名导出 } */
function evalModule(code, stubs = {}, metaEnv = {}) {
  const ast = babelParse(code, BABEL);
  const edits = [];
  const named = new Map();
  let hasDefault = false;
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') {
      if (!(n.source.value in stubs)) throw new Error('evalModule：未提供模块桩 ' + n.source.value);
      const mod = JSON.stringify(n.source.value);
      const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`));
      edits.push([n.start, n.end, decls.join(' ')]);
    } else if (n.type === 'ExportDefaultDeclaration') {
      hasDefault = true;
      const d = n.declaration;
      edits.push([n.start, d.start, d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration' ? '' : 'const __default = ']);
    } else if (n.type === 'ExportNamedDeclaration') {
      const d = n.declaration;
      if (d) {
        edits.push([n.start, d.start, '']);
        if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) named.set(d.id.name, d.id.name);
        else if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name);
      } else {
        edits.push([n.start, n.end, '']);
        for (const sp of n.specifiers) named.set(sp.exported.name || sp.exported.value, sp.local.name);
      }
    }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty' && n.meta.type === 'Identifier' && n.meta.name === 'import') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: metaEnv });
}

// ───────── SFC 装载 ─────────
/** 组件对象：Options API 取 export default；<script setup> 经官方 compileScript 编译后求值（并保留其 bindings 供模板编译用） */
function loadComponent(rel, stubs) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' SFC 解析失败：' + errors.map((e) => e.message).join('；'));
  const script = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  return { rel, source, descriptor, bindings: script && script.bindings, comp: evalModule(script ? script.content : descriptor.script.content, stubs).default };
}
/** 官方 compileTemplate 编译出 render。非内联模式下，<script setup> 的顶层绑定要靠 bindingMetadata 才会生成 $setup.x 访问 */
const compileRender = ({ rel, descriptor, bindings }) => {
  const r = sfc.compileTemplate({ source: descriptor.template.content, filename: rel, id: 'qa', compilerOptions: bindings ? { bindingMetadata: bindings } : {} });
  if (r.errors.length) throw new Error(rel + ' 模板编译失败：' + r.errors.map((e) => e.message || e).join('；'));
  return evalModule(r.code, { vue }).render;
};
function elements(node, out = []) { if (node.type === 1) out.push(node); for (const c of node.children || []) elements(c, out); return out; }
const staticClass = (el) => { const a = el.props.find((p) => p.type === 6 && p.name === 'class'); return a && a.value ? a.value.content.split(/\s+/) : []; };
const byClass = (loaded, cls) => elements(tplParse(loaded.descriptor.template.content)).filter((el) => staticClass(el).includes(cls));

// ───────── 记录型假浏览器环境 ─────────
function storageFake(initial) {
  const map = new Map(Object.entries(initial || {}));
  const ops = [];
  return {
    map, ops,
    getItem: (k) => { ops.push(['getItem', k]); return map.has(k) ? map.get(k) : null; },
    setItem: (k, v) => { ops.push(['setItem', k, String(v)]); map.set(k, String(v)); },
    removeItem: (k) => { ops.push(['removeItem', k]); map.delete(k); },
  };
}
function timersFake() {
  const all = [];
  const add = (kind) => (fn, ms) => { const rec = { id: all.length + 1, kind, fn, ms, cleared: false, done: false }; all.push(rec); return rec.id; };
  const clear = (id) => { const r = all.find((x) => x.id === id); if (r) r.cleared = true; }; // 浏览器里 clearTimeout / clearInterval 共用一张定时器表，可互换
  return {
    all, setTimeout: add('timeout'), setInterval: add('interval'), clearTimeout: clear, clearInterval: clear,
    live: (kind) => all.filter((r) => r.kind === kind && !r.cleared && !r.done),
    fire: (rec) => { if (rec.cleared || rec.done) return undefined; if (rec.kind === 'timeout') rec.done = true; return rec.fn(); }, // 已清除 / 已触发过的 timeout 不存在了，触发不了
  };
}
/** 用例结束时的清理，按登记的逆序执行（后挂的组件先卸载，再恢复假浏览器环境） */
const cleanups = new WeakMap();
function onTestEnd(t, fn) {
  let list = cleanups.get(t);
  if (!list) { list = []; cleanups.set(t, list); t.after(() => { for (const f of list.reverse()) f(); }); }
  list.push(fn);
}
/** 安装到 globalThis。token：localStorage 里的登录令牌；hash：当前 location.hash；清理登记在 onTestEnd（没有 t 时由调用方负责 restore） */
function installBrowser(t, { token = null, hash = '#/', width = 390, height = 844 } = {}) {
  const storage = storageFake(token ? { token } : {});
  const session = storageFake({});
  const timers = timersFake();
  const listeners = { add: [], remove: [] };
  const events = [];
  const win = {
    location: { hash, search: '' }, innerWidth: width, innerHeight: height,
    addEventListener: (type, fn) => listeners.add.push({ type, fn }),
    removeEventListener: (type, fn) => listeners.remove.push({ type, fn }),
    dispatchEvent: (ev) => { events.push(ev); return true; },
  };
  const dom = { nodes: [], queries: [] }; // querySelectorAll 的结果集：用例往 nodes 里放元素；元素 = { cs: { position }, getBoundingClientRect() }
  const fakes = {
    localStorage: storage, sessionStorage: session, window: win,
    document: { querySelectorAll: (sel) => { dom.queries.push(sel); return dom.nodes; } },
    getComputedStyle: (el) => (el.cs || {}),
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, setInterval: timers.setInterval, clearInterval: timers.clearInterval,
  };
  const saved = new Map();
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  let restored = false;
  const restore = () => { if (restored) return; restored = true; for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
  if (t) onTestEnd(t, restore);
  return { storage, session, timers, listeners, events, win, dom, restore };
}

// ───────── 接口假件 ─────────
/** handler(method, url, body) → 响应体；记录全部调用 */
function fakeApi(handler) {
  const calls = [];
  const call = async (method, url, body) => { calls.push({ method, url, body }); return handler ? handler(method, url, body) : { code: 200, data: null }; };
  return { calls, get: (url, cfg) => call('get', url, cfg), post: (url, body) => call('post', url, body) };
}
class HttpError extends Error { constructor(status, data) { super('Request failed with status code ' + status); this.response = { status, data }; } }
/** 按 axios 的管线驱动真实拦截器：请求拦截器 → network（假传输层，返回响应体或抛 HttpError）→ 响应拦截器。instance.hooks 是登记进来的拦截器，instance.calls 是请求记录 */
function axiosPipeline(network) {
  const hooks = {};
  const calls = [];
  const instance = {
    hooks, calls,
    interceptors: { request: { use: (fn) => (hooks.request = fn) }, response: { use: (ok, err) => Object.assign(hooks, { ok, err }) } },
    async request(cfg) {
      calls.push({ method: cfg.method, url: cfg.url, body: cfg.data });
      cfg = await hooks.request({ ...cfg, headers: new AxiosHeaders() });
      instance.lastConfig = cfg;
      try { return await hooks.ok({ status: 200, data: await network(cfg), config: cfg }); } catch (error) { if (!(error instanceof HttpError)) throw error; error.config = cfg; return hooks.err(error); }
    },
  };
  instance.get = (url, cfg) => instance.request({ method: 'get', url, params: cfg && cfg.params });
  instance.post = (url, data) => instance.request({ method: 'post', url, data });
  return instance;
}
/** 真实 utils/api.js：axios.create / vant.showToast / i18n 换成桩 */
function loadRealApi({ instance, toasts, i18n }) {
  const mod = evalModule(read(path.join(H5SRC, 'utils/api.js')), { axios: { default: { create: () => instance } }, vant: { showToast: (m) => toasts.push(m) }, './i18n': { i18n: { global: { t: i18n.t } }, getLocale: () => i18n.locale } });
  return { api: mod.default, userFacingMsg: mod.userFacingMsg };
}
/** 真实 stores/user.js：pinia 的 defineStore 换成「调用即按 options 建实例」（state / getter / action 的绑定方式与 pinia 相同） */
function loadRealStore({ api }) {
  const instantiate = (options) => {
    const store = options.state();
    for (const [name, getter] of Object.entries(options.getters || {})) Object.defineProperty(store, name, { get: () => getter(store), enumerable: true });
    for (const [name, action] of Object.entries(options.actions || {})) Object.defineProperty(store, name, { value: action.bind(store), enumerable: true, writable: true });
    return store;
  };
  const mod = evalModule(read(path.join(H5SRC, 'stores/user.js')), { pinia: { defineStore: (id, options) => Object.assign(() => instantiate(options), { id, options }) }, '../utils/api': { default: api }, '../utils/i18n': { setLocale() {} } });
  return mod.useUserStore;
}
const vueWithMounted = (mounted) => ({ ...vue, onMounted: (fn) => mounted.push(fn) });

// ───────── 组件挂载与渲染 ─────────
const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
/** 真实挂载 Options API 组件（不渲染模板）：返回 vm（组件公开实例）、warnings（Vue 警告与钩子 / 渲染里抛出的错误）、unmount */
function mountOptions(t, options) {
  const warnings = [];
  const inner = vueRef(null);
  const app = noopRenderer.createApp({ render: () => h({ ...options, render: () => null }, { ref: inner }) });
  app.config.warnHandler = (msg) => warnings.push('warn: ' + msg);
  app.config.errorHandler = (err, _instance, info) => warnings.push('error in ' + info + ': ' + (err && err.stack ? err.stack.split('\n').slice(0, 2).join(' | ') : String(err)));
  app.mount({});
  let unmounted = false;
  const unmount = () => { if (!unmounted) { unmounted = true; app.unmount(); } };
  onTestEnd(t, unmount);
  return { get vm() { return inner.value; }, warnings, unmount };
}
const NATIVE = new Set(('a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp script section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr').split(' '));
const BUILTIN = new Set(['transition', 'transition-group', 'keep-alive', 'teleport', 'suspense', 'component', 'router-view', 'router-link']);
/** 模板里用到的自定义组件标签（van-* 等），全部换成记录型桩 */
const customTags = (loaded) => [...new Set(elements(tplParse(loaded.descriptor.template.content)).map((el) => el.tag).filter((tag) => !NATIVE.has(tag) && !BUILTIN.has(tag.toLowerCase())))];
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** 服务端渲染成 HTML。handlers：桩组件收到的事件处理函数（可直接调用）；warnings：渲染期间的 Vue 警告 */
async function renderHtml(loaded, { t: translate, router, mxMoney, setup, data } = {}) {
  const handlers = [];
  const warnings = [];
  const stub = (tag) => ({ name: 'Stub_' + tag, inheritAttrs: false, setup(_, { attrs, slots }) {
    for (const [k, v] of Object.entries(attrs)) if (typeof v === 'function') handlers.push({ tag, event: k, fn: v });
    return () => h('x-' + tag, Object.fromEntries(Object.entries(attrs).filter(([, v]) => typeof v !== 'function' && v !== undefined)), slots.default ? slots.default() : []);
  } });
  const Comp = { ...loaded.comp, render: compileRender(loaded) };
  if (setup) Comp.setup = setup;
  if (data) Comp.data = () => ({ ...loaded.comp.data(), ...data });
  const app = vue.createSSRApp(Comp);
  app.config.warnHandler = (msg) => warnings.push(msg);
  app.config.globalProperties.$t = translate;
  app.config.globalProperties.$router = router || { push() {} };
  if (mxMoney) app.config.globalProperties.mxMoney = mxMoney;
  app.config.globalProperties.$formatCurrency = (v) => String(v); // 上游全局（currencyPlugin）；N01 起余额相关模板渲染需要
  for (const tag of customTags(loaded)) app.component(tag, stub(tag));
  try {
    return { html: await renderToString(app), warnings, handlers };
  } catch (error) {
    // 组件 setup 中途抛错时，Vue 的「正在做服务端渲染」开关不会被复位，后面用例的挂载会被连带弄坏——渲染一个空组件让它自己走完复位流程
    await renderToString(vue.createSSRApp({ render: () => null })).catch(() => {});
    throw error;
  }
}
/** HTML 里某个桩组件的开闭片段：<x-tag …>…</x-tag>（同名桩不嵌套） */
const stubTags = (html, tag) => [...html.matchAll(new RegExp(`<x-${tag}\\b([^>]*)>([\\s\\S]*?)</x-${tag}>`, 'g'))].map((m) => ({ attrs: m[1], inner: m[2] }));
const attr = (attrs, name) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs); return m ? decode(m[1]) : undefined; };

// ───────── 颜色与对比度（WCAG 2.x，8 位色）─────────
function toRgb(color) {
  const c = String(color).trim();
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(c);
  if (!m) throw new Error('无法静态解析为纯色：' + color);
  const x = m[1].length === 3 ? m[1].split('').map((y) => y + y).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
}
function luminance([r, g, b]) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
function contrast(fg, bg) { const a = luminance(toRgb(fg)), b = luminance(toRgb(bg)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
/** fg 以 alpha 混到不透明 bg 上之后的实际颜色 */
const blend = (fg, bg, alpha = 1) => hex(toRgb(fg).map((v, i) => Math.round(v * alpha + toRgb(bg)[i] * (1 - alpha))));
const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase();
/** SFC <style> 里的规则：选择器（按逗号拆开）→ 声明 */
function styleDecls(loaded, selector) {
  const css = loaded.descriptor.styles.map((x) => x.content).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const decls = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1].split(',').map((s) => s.trim()).includes(selector)) continue;
    for (const part of m[2].split(';')) { const i = part.indexOf(':'); if (i > 0) decls[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  }
  return decls;
}
/** 两段纯色线性渐变 → { angle, from, to } */
function twoStopGradient(value) {
  const g = /^linear-gradient\((\d+)deg\s*,\s*(#[0-9a-fA-F]{6})\s*,\s*(#[0-9a-fA-F]{6})\)$/.exec(norm(value));
  assert.ok(g, '应为「角度 + 两个纯色停靠点」的线性渐变，现为 ' + value);
  return { angle: Number(g[1]), from: g[2].toLowerCase(), to: g[3].toLowerCase() };
}
/** 渐变上 11 个等分点处的底色（两端按比例线性插值） */
const gradientSamples = (g) => Array.from({ length: 11 }, (_, i) => i / 10).map((k) => hex(toRgb(g.from).map((v, j) => Math.round(v * (1 - k) + toRgb(g.to)[j] * k))));

// ═══════════ 夹具自检 ═══════════
test('夹具自检：模块求值的四种 import / export 形态、记录型定时器、真实挂载与桩组件渲染都按预期工作', async (t) => {
  const b = installBrowser(t);
  const mod = evalModule("import def, { a as b } from 'm'\nimport * as ns from 'n'\nimport './side'\nexport const x = 1\nexport function f(v) { return def(v) + b + ns.k + import.meta.env.E + (typeof window !== 'undefined' ? 1 : 0) + (localStorage.getItem('k') === null ? 10 : 0) }\nexport default { f }\n", { m: { default: (v) => v * 2, a: 10 }, n: { k: 100 }, './side': {} }, { E: 1000 });
  assert.strictEqual(mod.x, 1);
  assert.strictEqual(mod.f(3), 6 + 10 + 100 + 1000 + 1 + 10, '默认 / 具名 / 命名空间导入、import.meta、全局假件都要生效：3×2 + 10 + 100 + 1000 + 1 + 10 = 1127');
  assert.strictEqual(mod.default.f, mod.f, 'export default { f }');
  // 定时器：不真正计时，全部记录；clear 可互换；timeout 触发一次后出表
  let n = 0;
  const iv = setInterval(() => { n++; }, 400);
  const to = setTimeout(() => { n += 100; }, 10000);
  const timers = b.timers;
  const rec = (id) => timers.all.find((r) => r.id === id);
  timers.fire(rec(iv)); timers.fire(rec(iv));
  assert.strictEqual(n, 2, 'interval 每触发一次执行一次');
  timers.fire(rec(to));
  assert.strictEqual(n, 102);
  timers.fire(rec(to));
  assert.strictEqual(n, 102, 'timeout 只执行一次');
  assert.deepStrictEqual(timers.live('timeout'), [], '已触发的 timeout 出表');
  clearTimeout(iv); // 用 clearTimeout 清 interval：浏览器语义下同样生效
  assert.deepStrictEqual(timers.live('interval'), [], 'clearTimeout 能清掉 interval');
  // 真实挂载：data / computed / watch / mounted / beforeUnmount 都执行
  let unmounted = false;
  const m = mountOptions(t, { data: () => ({ n: 0, seen: null }), computed: { double() { return this.n * 2; } }, watch: { n(v) { this.seen = v; } }, mounted() { this.n = 5; }, beforeUnmount() { unmounted = true; } });
  await nextTick();
  assert.strictEqual(m.vm.double, 10, 'mounted 把 n 改成 5，computed 读到 10');
  assert.strictEqual(m.vm.seen, 5, 'watch 在真实响应式下触发');
  assert.deepStrictEqual(m.warnings, []);
  m.unmount();
  assert.ok(unmounted, '卸载触发 beforeUnmount');
  // 桩组件渲染：属性、插槽内容进 HTML，内联表达式形式的事件处理函数被记录（裸方法名的 @click="go" 会在渲染期直接取实例上的方法，不在此例）
  const pushed = [];
  const out = await renderHtml({ rel: 'Self.vue', comp: {}, descriptor: { template: { content: '<div class="w"><van-demo title="T" :count="1 + 1" @click="$router.push(\'/x\')">inner {{ $t("k") }}</van-demo></div>' }, styles: [] } }, { t: (k) => '@' + k, router: { push: (p) => pushed.push(p) } });
  const demo = stubTags(out.html, 'van-demo');
  assert.strictEqual(demo.length, 1);
  assert.strictEqual(attr(demo[0].attrs, 'title'), 'T');
  assert.strictEqual(attr(demo[0].attrs, 'count'), '2');
  assert.ok(demo[0].inner.includes('inner @k'), '插槽内容：' + demo[0].inner);
  assert.deepStrictEqual(out.handlers.map((x) => x.tag + ':' + x.event), ['van-demo:onClick'], '事件处理函数应被记录：' + JSON.stringify(out.handlers));
  out.handlers[0].fn(); // 记录下来的处理函数可以直接调用
  assert.deepStrictEqual(pushed, ['/x']);
  assert.deepStrictEqual(out.warnings, []);
});

// ═══════════ 追加修复 1：FlashAlert.vue ═══════════
const FLASH = 'components/home/FlashAlert.vue';

test("追加修复 1｜FlashAlert 文案走 $t('home.flash_bar', { time: mmss })，源码不再硬编码英文", async () => {
  const i18n = makeT('es-MX');
  const loaded = loadComponent(FLASH, { '../../utils/api': { default: fakeApi() } });
  assert.ok(!/FLASH x2/.test(loaded.source), 'FlashAlert.vue 仍含硬编码英文 "FLASH x2"');
  const render = (state) => renderHtml(loaded, { t: i18n.t, data: { active: false, remain: 0, ...state } });
  // remain=65：分 = floor(65/60) = 1 → "01"；秒 = 65 % 60 = 5 → "05" → time = "01:05"
  i18n.calls.length = 0;
  const on = await render({ active: true, remain: 65 });
  assert.deepStrictEqual(i18n.calls, [['home.flash_bar', { time: '01:05' }]], '条身文案应恰好调用一次 $t：键 home.flash_bar、参数 time = mm:ss');
  assert.ok(on.html.includes(i18n.text('home.flash_bar').replace('{time}', '01:05')), '渲染结果应含语言包文案（已代入倒计时）：' + on.html);
  assert.ok(!/FLASH x2/.test(on.html), '渲染结果不得再出现硬编码英文');
  assert.deepStrictEqual(on.warnings, []);
  // remain=3661：分 = floor(3661/60) = 61、秒 = 3661 % 60 = 1 → "61:01"
  const long = await render({ active: true, remain: 3661 });
  assert.ok(long.html.includes('61:01'), long.html);
  // 既有显隐条件不变：未激活或剩余 0 时整条不渲染、也不取文案
  for (const state of [{ active: false, remain: 65 }, { active: true, remain: 0 }]) {
    i18n.calls.length = 0;
    const off = await render(state);
    assert.ok(!/class="flash-bar"/.test(off.html), JSON.stringify(state) + ' 不应渲染闪电条');
    assert.deepStrictEqual(i18n.calls, [], JSON.stringify(state) + ' 不应取文案');
  }
});

test('追加修复 1｜游客态 check() 直接返回、不请求 /campaign/flash/status；登录后下一次轮询恢复请求；卸载时清掉轮询', async (t) => {
  const b = installBrowser(t);
  const api = fakeApi(() => ({ code: 200, data: { active: true, remain_seconds: 65 } }));
  const { comp } = loadComponent(FLASH, { '../../utils/api': { default: api } });
  const m = mountOptions(t, comp);
  await settle();
  const urls = () => api.calls.map((c) => c.url);
  assert.deepStrictEqual(urls(), [], '游客挂载后不应请求闪电窗接口');
  assert.strictEqual(m.vm.active, false);
  const poll = b.timers.live('interval');
  assert.strictEqual(poll.length, 1, '挂载应登记 1 个轮询');
  assert.strictEqual(poll[0].ms, 30000, '轮询间隔 30 秒');
  b.timers.fire(poll[0]); await settle();
  assert.deepStrictEqual(urls(), [], '游客 30 秒后的那次轮询也不应发请求');
  assert.strictEqual(m.vm.active, false, '游客不应把条点亮');
  b.storage.setItem('token', 'tok');
  b.timers.fire(poll[0]); await settle();
  assert.deepStrictEqual(urls(), ['/campaign/flash/status'], '登录后的下一次轮询应恢复请求');
  assert.strictEqual(m.vm.active, true);
  assert.strictEqual(m.vm.remain, 65);
  assert.strictEqual(m.vm.mmss, '01:05');
  m.unmount();
  assert.deepStrictEqual(b.timers.live('interval'), [], '卸载后轮询应被清掉');
  assert.deepStrictEqual(m.warnings, []);
});

test('追加修复 1｜闪电条渐变改为 90deg #5b21b6 → #4c1d95，黄字压渐变全程 ≥ 4.5（旧亮端 #7c3aed 只有 4.32）', (t) => {
  const loaded = loadComponent(FLASH, { '../../utils/api': { default: fakeApi() } });
  const d = styleDecls(loaded, '.flash-bar');
  const g = twoStopGradient(d.background);
  assert.strictEqual(norm(d.background), 'linear-gradient(90deg,#5b21b6,#4c1d95)');
  const text = d.color;
  const ratios = gradientSamples(g).map((bg) => contrast(text, bg));
  const worst = Math.min(...ratios);
  t.diagnostic(`字色 ${text}：压 ${g.from} = ${ratios[0].toFixed(2)}，压 ${g.to} = ${ratios[10].toFixed(2)}，渐变全程最低 ${worst.toFixed(2)}`);
  assert.ok(contrast(text, '#7c3aed') < 4.5, '度量自检：旧亮端 #7c3aed 上黄字应 < 4.5（实测 ' + contrast(text, '#7c3aed').toFixed(2) + '），否则本断言拦不住回退');
  assert.ok(worst >= 4.5, `黄字 ${text} 压渐变全程最低 ${worst.toFixed(2)} < 4.5`);
});

// ═══════════ 追加修复 2：BrLobby.vue ═══════════
test('追加修复 2｜BrLobby .hero 渐变改为 160deg #5b21b6 → #312e81，hero 内三处文字压渐变全程 ≥ 4.5', (t) => {
  const loaded = loadComponent('views/battle-royale/BrLobby.vue', { '../../utils/api': { default: fakeApi() }, '../../utils/money': { fmtMinor: (c) => String(c) }, vant: { showToast() {} } });
  const hero = styleDecls(loaded, '.hero');
  const g = twoStopGradient(hero.background);
  assert.strictEqual(norm(hero.background), 'linear-gradient(160deg,#5b21b6,#312e81)');
  const pot = styleDecls(loaded, '.pot'), comm = styleDecls(loaded, '.comm'), quedan = styleDecls(loaded, '.quedan'), noRooms = styleDecls(loaded, '.no-rooms');
  assert.strictEqual(quedan.color, undefined, '.quedan 应继承 .hero 的文字色');
  assert.strictEqual(noRooms.color, undefined, '.no-rooms 应继承 .hero 的文字色');
  // 文字：.quedan / .no-rooms 继承 .hero 的白字；.pot 黄字；.comm 继承白字但 opacity .75 → 取与底色混合后的实际颜色
  const texts = [['.hero 白字（.quedan / .no-rooms 继承）', hero.color, 1], ['.pot', pot.color, 1], ['.comm（opacity .75）', comm.color || hero.color, comm.opacity === undefined ? 1 : Number(comm.opacity)]];
  const bad = [], lines = [];
  for (const [label, color, alpha] of texts) {
    const ratios = gradientSamples(g).map((bg) => contrast(blend(color, bg, alpha), bg));
    const worst = Math.min(...ratios);
    lines.push(`${label} ${color}${alpha < 1 ? ' @' + alpha : ''}：压 ${g.from} = ${ratios[0].toFixed(2)}，压 ${g.to} = ${ratios[10].toFixed(2)}，全程最低 ${worst.toFixed(2)}`);
    if (worst < 4.5) bad.push(`${label} 全程最低 ${worst.toFixed(2)} < 4.5`);
  }
  t.diagnostic(lines.join('\n'));
  assert.ok(contrast(pot.color, '#7c3aed') < 4.5, '度量自检：旧亮端 #7c3aed 上黄字应 < 4.5（实测 ' + contrast(pot.color, '#7c3aed').toFixed(2) + '）');
  assert.ok(contrast(blend(hero.color, '#7c3aed', 0.75), '#7c3aed') < 4.5, '度量自检：旧亮端上半透明 .comm 应 < 4.5（实测 ' + contrast(blend(hero.color, '#7c3aed', 0.75), '#7c3aed').toFixed(2) + '）');
  assert.deepStrictEqual(bad, [], 'hero 内文字对比度不达标：\n  ' + bad.join('\n  '));
});

// ═══════════ 追加修复 3：游客不发需登录请求 ═══════════
/** 真实挂载一个 Options API 组件（以给定登录态），返回请求记录与 vm */
async function mountGuarded(t, rel, { token, response }) {
  const b = installBrowser(t, { token });
  const api = fakeApi(() => response);
  const { comp } = loadComponent(rel, { '../../utils/api': { default: api }, vant: { showToast() {} } });
  const m = mountOptions(t, comp);
  await settle();
  return { b, api, m, urls: api.calls.map((c) => c.url) };
}

test('追加修复 3｜Home.vue：游客不请求 /campaign/leaderboard（公告条保持隐藏），登录后才请求；公开的 /config/banners 照常请求', async (t) => {
  for (const loggedIn of [false, true]) {
    const b = installBrowser(t, { token: loggedIn ? 'tok' : null });
    const mounted = [];
    const TOP = [{ who: 'Ana', prize: 'iPhone' }];
    const api = fakeApi((m, url) => (url === '/campaign/leaderboard' ? { code: 200, data: { top: TOP } } : { code: 200, data: { banners: [] } }));
    const { comp } = loadComponent('views/Home.vue', {
      vue: vueWithMounted(mounted), 'vue-router': { useRouter: () => ({ push() {} }) }, '../utils/api': { default: api },
      '../components/home/MxBoxCard.vue': { default: {} }, '../components/home/ActivityBanner.vue': { default: {} }, '../components/home/DailyFreeTimer.vue': { default: {} }, '../components/home/TopWinners.vue': { default: {} },
    });
    const state = loggedIn ? '登录后' : '游客';
    const bindings = comp.setup({}, { expose() {} });
    await settle();
    const urls = api.calls.map((c) => c.url);
    assert.ok(urls.includes('/config/banners'), state + '：公开的轮播图接口应照常请求，实际 ' + JSON.stringify(urls));
    assert.strictEqual(urls.includes('/campaign/leaderboard'), loggedIn, state + '：/campaign/leaderboard ' + (loggedIn ? '应请求' : '不应请求') + '，实际 ' + JSON.stringify(urls));
    assert.deepStrictEqual(bindings.noticeTop.value, loggedIn ? TOP : [], state + '：noticeTop 的值');
    assert.strictEqual(mounted.length, 1, 'onMounted 应登记 1 个加载函数');
    b.restore();
  }
});

const MOUNT_GUARDS = [ // 组件 → 需登录的接口 → 该接口的响应 → 读哪个状态 → 游客时的初值 → 登录后的值
  ['components/home/TopWinners.vue', '/campaign/leaderboard', { code: 200, data: { top: [{ who: 'Ana', prize: 'iPhone' }] } }, (vm) => vm.top, [], [{ who: 'Ana', prize: 'iPhone' }]],
  ['components/home/ActivityBanner.vue', '/campaign/paid_today', { code: 200, data: { paid_today_mx: 123456 } }, (vm) => vm.paidToday, 0, 123456],
  ['views/campaign/SigninLadder.vue', '/campaign/list', { code: 200, data: { campaigns: [{ key: 'signin_ladder', joined: true }] } }, (vm) => vm.done, false, true],
  ['views/battle-royale/BrTournament.vue', '/br/tournament', { code: 200, data: { next: 'sabado', window_active: true, champion: { member_id: 7 } } }, (vm) => vm.info, {}, { next: 'sabado', window_active: true, champion: { member_id: 7 } }],
  ['views/campaign/Leaderboard.vue', '/campaign/leaderboard', { code: 200, data: { top: [{ who: 'Ana', prize: 'iPhone' }] } }, (vm) => vm.top, [], [{ who: 'Ana', prize: 'iPhone' }]],
];
for (const [rel, endpoint, response, pick, initial, expected] of MOUNT_GUARDS) {
  test(`追加修复 3｜${path.basename(rel)}：游客挂载不请求 ${endpoint}；登录后挂载请求一次并写入状态`, async (t) => {
    const guest = await mountGuarded(t, rel, { token: null, response });
    assert.deepStrictEqual(guest.api.calls, [], '游客挂载不应发任何请求，实际 ' + JSON.stringify(guest.api.calls));
    assert.deepStrictEqual(pick(guest.m.vm), initial, '游客态状态应保持初始值');
    assert.deepStrictEqual(guest.m.warnings, []);
    guest.m.unmount();
    guest.b.restore();
    const user = await mountGuarded(t, rel, { token: 'tok', response });
    assert.deepStrictEqual(user.api.calls.map((c) => c.method + ' ' + c.url), ['get ' + endpoint], '登录后挂载应恰好请求一次 ' + endpoint);
    assert.deepStrictEqual(pick(user.m.vm), expected, '登录后应把接口数据写入状态');
    assert.deepStrictEqual(user.m.warnings, []);
  });
}

test('追加修复 3｜ActivityBanner：游客不请求 /campaign/paid_today，但活动入口照常显示、整点/半点高亮的计时照常登记', async (t) => {
  const g = await mountGuarded(t, 'components/home/ActivityBanner.vue', { token: null, response: { code: 200, data: null } });
  assert.deepStrictEqual(g.api.calls, []);
  assert.strictEqual(g.m.vm.visible, true, '活动入口对游客恒显');
  assert.strictEqual(g.m.vm.paidToday, 0, '游客不显示「今日已付」金额行');
  assert.deepStrictEqual(g.b.timers.live('interval').map((r) => r.ms), [15000], '游客也应登记 15 秒一次的 checkRain');
});

test('追加修复 3｜BoxDetail.vue：游客不请求 /member/wallet（经 userStore.isLoggedIn 判定），盒子公开数据照常请求；登录后才取钱包', async (t) => {
  for (const loggedIn of [false, true]) {
    const b = installBrowser(t, { token: loggedIn ? 'tok' : null });
    const api = fakeApi((m, url) => (url.startsWith('/fair/box/') ? { code: 200, data: { price_mx: 500000, ev_mx: 490000, server_seed_hash: 'h' } } : url === '/member/wallet' ? { code: 200, data: { balance: 2000, currency: 'MXN' } } : { code: 200, data: { name: 'Box' } }));
    const useUserStore = loadRealStore({ api });
    const mounted = [];
    const { comp } = loadComponent('views/BoxDetail.vue', {
      vue: vueWithMounted(mounted), 'vue-router': { useRoute: () => ({ params: { id: '8001' } }), useRouter: () => ({ push() {} }) }, vant: { showToast() {}, showDialog() {} },
      '../utils/api': { default: api }, '../stores/user': { useUserStore }, 'vue-i18n': { useI18n: () => ({ t: (k) => k }) }, '../utils/money': { fmtMinor: (c) => String(c) }, '../utils/labels': { levelLabel: (v) => v },
    });
    const state = loggedIn ? '登录后' : '游客';
    const bindings = comp.setup({}, { expose() {} });
    assert.strictEqual(bindings.userStore.isLoggedIn, loggedIn, state + '：真实 user store 应按 localStorage 里的 token 判定登录态');
    await settle();
    assert.deepStrictEqual(api.calls, [], 'setup 本身不发请求（加载都在 onMounted 里）');
    assert.strictEqual(mounted.length, 1);
    for (const fn of mounted) await fn(); // onMounted(async () => { await loadMx(); await loadBox() })
    await settle();
    const urls = api.calls.map((c) => c.url);
    assert.deepStrictEqual(urls, loggedIn ? ['/fair/box/8001', '/member/wallet', '/box/detail/8001'] : ['/fair/box/8001', '/box/detail/8001'], state + '：请求序列');
    assert.strictEqual(bindings.isMx.value, true, state + '：盒子公开数据照常加载');
    assert.deepStrictEqual(bindings.wallet.value, loggedIn ? { balance: 2000, currency: 'MXN' } : null, state + '：钱包');
    b.restore();
  }
});

test('追加修复 3｜Leaderboard 游客看到登录引导空态（common.login_to_view + login.title 按钮跳 /login），不再显示「Aún no hay ganadores hoy」', async (t) => {
  installBrowser(t); // data() 里的 loggedIn 取自 localStorage
  const i18n = makeT('es-MX');
  const pushed = [];
  const loaded = loadComponent('views/campaign/Leaderboard.vue', { '../../utils/api': { default: fakeApi() } });
  const FAKE_EMPTY = 'Aún no hay ganadores hoy';
  const ctx = { t: i18n.t, router: { push: (p) => pushed.push(p) }, mxMoney: (v) => 'MX$' + v };
  // 游客
  const guest = await renderHtml(loaded, { ...ctx, data: { loggedIn: false, top: [] } });
  const empty = stubTags(guest.html, 'van-empty');
  assert.strictEqual(empty.length, 1, '游客应只渲染一个空态：' + guest.html);
  assert.strictEqual(attr(empty[0].attrs, 'description'), i18n.text('common.login_to_view'));
  assert.ok(empty[0].inner.includes(i18n.text('login.title')), '空态里应有文案为 login.title 的登录按钮：' + empty[0].inner);
  assert.ok(!guest.html.includes(FAKE_EMPTY), '游客不应看到「' + FAKE_EMPTY + '」（榜单根本没请求过，这个空态与事实不符）');
  assert.deepStrictEqual(guest.warnings, []);
  const login = guest.handlers.find((x) => x.tag === 'van-button' && x.event === 'onClick');
  assert.ok(login, '未找到登录按钮的点击处理');
  login.fn(); // 登录按钮的点击处理 → $router.push('/login')
  assert.deepStrictEqual(pushed, ['/login']);
  // 登录后榜单为空：才是真正的空态，登录引导不再出现
  const userEmpty = await renderHtml(loaded, { ...ctx, data: { loggedIn: true, top: [] } });
  const real = stubTags(userEmpty.html, 'van-empty');
  assert.strictEqual(real.length, 1);
  assert.strictEqual(attr(real[0].attrs, 'description'), FAKE_EMPTY);
  assert.ok(!userEmpty.html.includes(i18n.text('common.login_to_view')), '登录后不应再出现登录引导');
  assert.strictEqual(userEmpty.handlers.filter((x) => x.tag === 'van-button').length, 0, '真正的空态里没有登录按钮');
  // 登录且有数据：榜单行照常渲染
  const ROWS = [{ who: 'Ana', prize: 'iPhone', amount_mx: 1500 }, { who: 'Luis', prize: 'Bici', amount_mx: 800 }];
  const rows = await renderHtml(loaded, { ...ctx, data: { loggedIn: true, top: ROWS } });
  assert.strictEqual(stubTags(rows.html, 'van-empty').length, 0);
  for (const frag of ['<span class="rank">#1</span>', '<span class="who">Ana</span>', '<span class="prize">iPhone</span>', '<b class="amt">MX$1500</b>', '<span class="rank">#2</span>', '<span class="who">Luis</span>', '<span class="prize">Bici</span>', '<b class="amt">MX$800</b>']) assert.ok(rows.html.includes(frag), '榜单行缺少 ' + frag + '：' + rows.html);
  assert.deepStrictEqual(rows.warnings, []);
});

// ═══════════ 追加修复 4：路由守卫 needAuth ═══════════
test('追加修复 4｜needAuth 追加的 7 个路由名：游客访问一律拦截（注册门事件 + 跳登录），有 token 放行；7 个名字都对应到各自的页面；公开页不受影响（LOOP-K N02 起 openBox 路由已删）', async (t) => {
  const b = installBrowser(t);
  const guards = [];
  let routes = null;
  evalModule(read(path.join(H5SRC, 'router/index.js')), {
    'vue-router': { createRouter: (opts) => { routes = opts.routes; return { beforeEach: (fn) => guards.push(fn) }; }, createWebHashHistory: () => ({}) },
    './legacy': evalModule(read(path.join(H5SRC, 'router/legacy.js'))),
  }, {});
  assert.ok(Array.isArray(routes) && routes.length > 50, 'createRouter 未收到路由表');
  const authGuard = guards.find((g) => g.toString().includes('mx:open-gate'));
  assert.ok(authGuard, '找不到「注册门」那个 beforeEach 守卫');
  // 路由名 → 完整路径（含子路由）
  const paths = new Map();
  (function walk(rs, base) { for (const r of rs) { const p = (base + '/' + r.path).replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/'; if (r.name) paths.set(r.name, p); if (r.children) walk(r.children, p); } })(routes, '');
  const run = (name, token) => {
    b.storage.map.delete('token');
    if (token) b.storage.setItem('token', token);
    b.events.length = 0;
    let nextArg = Symbol('未调用 next');
    authGuard({ name, path: paths.get(name) }, { path: '/' }, (x) => { nextArg = x; });
    return { next: nextArg, events: b.events.map((e) => e.type) };
  };
  const isRedirectToLogin = (x) => !!x && typeof x === 'object' && x.name === 'login';
  const ADDED = [['payMx', '/pay/mx'], ['cashout', '/cashout'], ['cashoutLog', '/cashout/log'], ['upgradeIndex', '/upgrade'], ['battleRoom', '/battle/:roomId'], ['brRoom', '/br/:roomId'], ['welfarePoolDetail', '/gameplay/welfarePool/detail/:id']]; // N02 删 openBox
  const bad = [];
  for (const [name, want] of ADDED) {
    if (paths.get(name) !== want) bad.push(`${name} 在路由表里对应 ${paths.get(name)}（应为 ${want}）`);
    const g = run(name, null), u = run(name, 'tok');
    if (!isRedirectToLogin(g.next)) bad.push(`${name}：游客访问应 next({ name: 'login' })，实际 ${String(g.next)}`);
    if (!(g.events.length === 1 && g.events[0] === 'mx:open-gate')) bad.push(`${name}：游客访问应派发一次 mx:open-gate，实际 ${JSON.stringify(g.events)}`);
    if (u.next !== undefined) bad.push(`${name}：有 token 应 next() 放行，实际 ${String(u.next)}`);
    if (u.events.length !== 0) bad.push(`${name}：有 token 不应派发注册门事件`);
  }
  assert.deepStrictEqual(bad, [], 'needAuth 追加项的行为不符：\n  ' + bad.join('\n  '));
  // 游客可达的公开页不受影响：next() 放行、不派发注册门事件
  const PUBLIC = ['login', 'home', 'shop', 'welfare', 'warehouse', 'my', 'boxDetail', 'brLobby', 'campaignSignin', 'campaignBoxRain', 'campaignLeaderboard', 'brTournament', 'about'];
  const blocked = PUBLIC.filter((name) => { const r = run(name, null); return r.next !== undefined || r.events.length !== 0; });
  assert.deepStrictEqual(blocked, [], '以下公开页对游客被误拦：' + blocked.join('、'));
  // 逐个路由名探测出受保护名单：本次追加的 7 个必须都在其中（名单里若有拼错的名字，这里会暴露）
  const protectedNames = [...paths.keys()].filter((name) => isRedirectToLogin(run(name, null).next));
  t.diagnostic(`路由表 ${paths.size} 个具名路由，其中需登录 ${protectedNames.length} 个；本次追加：${ADDED.map(([n]) => n).join(' / ')}`);
  for (const [name] of ADDED) assert.ok(protectedNames.includes(name), name + ' 不在受保护名单里');
});

// ═══════════ 追加修复 5：utils/api.js ═══════════
/** 走一遍完整管线（请求拦截器 → 假传输层 → 响应拦截器）发一个 POST。返回 { body | error, cfg, b, toasts, hash } */
async function withRequest({ token = null, hash = '#/', status = 200, body = null, toasts = [] }) {
  const b = installBrowser(null, { token, hash });
  try {
    const i18n = makeT('es-MX');
    const instance = axiosPipeline(async (cfg) => { if (status >= 400) throw new HttpError(status, body); return body; });
    const { api } = loadRealApi({ instance, toasts, i18n });
    let out;
    try { out = { body: await api.post('/t/x', { a: 1 }) }; } catch (error) { out = { error }; }
    return Object.assign(out, { cfg: out.error ? out.error.config : instance.lastConfig, b, toasts, hash: b.win.location.hash, i18n });
  } finally { b.restore(); }
}
const LOGIN_REQUIRED = 'Inicia sesión primero'; // es-MX common.login_required
const NETWORK_ERROR = 'Error de red. Intenta de nuevo más tarde'; // es-MX common.network_error

test('追加修复 5a｜游客态 401（请求未带 token）不再静默：非登录页弹 common.login_required 并把 hash 设为 #/login；仍 reject 且带 guest 标记', async () => {
  const toasts = [];
  const r = await withRequest({ token: null, hash: '#/', status: 401, body: { code: 401, msg: '未登录' }, toasts });
  assert.ok(r.error, '401 应 reject');
  assert.strictEqual(r.error.guest, true, 'guest 标记要保留（页面据此区分未登录与网络错误）');
  assert.strictEqual(r.cfg.headers.Authorization, undefined, '场景自检：游客请求确实没带 Authorization');
  assert.deepStrictEqual(toasts, [LOGIN_REQUIRED], '应弹一次「请先登录」');
  assert.strictEqual(r.hash, '#/login', '应做 hash 路由内跳转');
  assert.ok(!r.b.storage.ops.some(([op]) => op === 'removeItem'), '游客态没有 token 可清');
});

test('追加修复 5a｜登录页（hash 以 #/login 开头）上的游客态 401：不弹、不跳；仍 reject 且带 guest 标记', async () => {
  for (const hash of ['#/login', '#/login?ref_code=ABC']) {
    const toasts = [];
    const r = await withRequest({ token: null, hash, status: 401, body: { code: 401, msg: '未登录' }, toasts });
    assert.strictEqual(r.error && r.error.guest, true, hash + '：应 reject 且带 guest 标记');
    assert.deepStrictEqual(toasts, [], hash + '：登录页上不应弹提示');
    assert.strictEqual(r.hash, hash, hash + '：登录页上不应改 hash');
  }
});

test('追加修复 5a｜登录态失效 401（请求带了 token）行为不变：清 token；非登录页弹提示并跳 #/login，登录页不弹不跳；不带 guest 标记', async () => {
  for (const hash of ['#/welfare', '#/login']) {
    const onLogin = hash.startsWith('#/login');
    const toasts = [];
    const r = await withRequest({ token: 'stale', hash, status: 401, body: { code: 401, msg: '未登录' }, toasts });
    assert.ok(r.error, '401 应 reject');
    assert.strictEqual(r.cfg.headers.Authorization, 'Bearer stale', '场景自检：请求拦截器确实带上了 token');
    assert.strictEqual(r.error.guest, undefined, '带 token 的 401 不算游客态');
    assert.ok(r.b.storage.ops.some(([op, k]) => op === 'removeItem' && k === 'token'), '应清掉失效 token');
    assert.strictEqual(r.b.storage.getItem('token'), null);
    assert.deepStrictEqual(toasts, onLogin ? [] : [LOGIN_REQUIRED]);
    assert.strictEqual(r.hash, onLogin ? hash : '#/login');
  }
});

test('追加修复 5a｜hadToken 兼容请求头的两种形态：规范化成小写键的 AxiosHeaders（靠 get() 取）与普通对象（靠 .Authorization 取）', async (t) => {
  const b = installBrowser(t);
  const toasts = [];
  const instance = axiosPipeline(async () => null);
  loadRealApi({ instance, toasts, i18n: makeT('es-MX') }); // 把真实的响应拦截器登记进 instance.hooks
  const shape = async (headers) => {
    toasts.length = 0;
    b.win.location.hash = '#/';
    try { await instance.hooks.err({ response: { status: 401, data: null }, config: { headers } }); } catch (e) { return { guest: e.guest, toasts: [...toasts], hash: b.win.location.hash }; }
    return { rejected: false };
  };
  const lower = new AxiosHeaders();
  lower.set('authorization', 'Bearer tok'); // axios 规范化后的形态
  assert.strictEqual(lower.Authorization, undefined, '场景自检：小写键形态下 .Authorization 取不到');
  assert.strictEqual(lower.get('Authorization'), 'Bearer tok', '场景自检：get() 能取到');
  assert.deepStrictEqual(await shape(lower), { guest: undefined, toasts: [LOGIN_REQUIRED], hash: '#/login' }, '小写键 AxiosHeaders：应按「带了 token」处理');
  const plain = await shape({ Authorization: 'Bearer tok' });
  assert.deepStrictEqual([plain.guest, plain.toasts, plain.hash], [undefined, [LOGIN_REQUIRED], '#/login'], '普通对象带 Authorization：按「带了 token」处理');
  for (const none of [{}, new AxiosHeaders(), undefined]) {
    const r = await shape(none);
    assert.strictEqual(r.guest, true, '没有 Authorization 的请求头 ' + String(none) + ' 应按游客态处理');
    assert.deepStrictEqual(r.toasts, [LOGIN_REQUIRED]);
  }
});

test('追加修复 5a｜非 401 错误：只弹 userFacingMsg 处理后的文案，不改 hash、不清 token；成功时返回响应体并带 token 与界面语言', async () => {
  const toasts = [];
  const cn = await withRequest({ token: 'tok', status: 500, body: { code: 500, msg: '服务器内部错误' }, toasts });
  assert.ok(cn.error, 'HTTP 500 应 reject');
  assert.deepStrictEqual(toasts, [NETWORK_ERROR], '中文技术文案应换成界面语言的通用提示');
  assert.strictEqual(cn.hash, '#/');
  assert.strictEqual(cn.b.storage.getItem('token'), 'tok', '非 401 不清 token');
  const es = await withRequest({ token: 'tok', status: 500, body: { code: 500, msg: 'Saldo insuficiente' }, toasts: [] });
  assert.deepStrictEqual(es.toasts, ['Saldo insuficiente'], '非中文文案原样提示');
  const ok = await withRequest({ token: 'tok', status: 200, body: { code: 200, data: { x: 1 } }, toasts: [] });
  assert.deepStrictEqual(ok.body, { code: 200, data: { x: 1 } }, '成功时返回的是响应体');
  assert.strictEqual(ok.cfg.headers.Authorization, 'Bearer tok');
  assert.strictEqual(ok.cfg.params.lang, 'es-MX', '请求拦截器应带上界面语言');
});

test('追加修复 5b｜userFacingMsg（真实函数，表驱动）：空值 / 中文 / 整体是 ERR_ 技术码 → 兜底文案；「ERR_XXX: 说明」只留说明；其余原样', async (t) => {
  installBrowser(t);
  const i18n = makeT('es-MX');
  const { userFacingMsg } = loadRealApi({ instance: axiosPipeline(async () => null), toasts: [], i18n });
  const OP = i18n.text('common.operation_fail');
  const table = [
    ['undefined', undefined, NETWORK_ERROR], ['null', null, NETWORK_ERROR], ['空串', '', NETWORK_ERROR], ['纯空白', '   ', NETWORK_ERROR], ['非字符串', 400, NETWORK_ERROR],
    ['ERR_CODE_WRONG', 'ERR_CODE_WRONG', NETWORK_ERROR], ['ERR_SMS_DAILY_LIMIT', 'ERR_SMS_DAILY_LIMIT', NETWORK_ERROR], ['ERR_PARAMS', 'ERR_PARAMS', NETWORK_ERROR],
    ['中文技术文案', '服务器内部错误', NETWORK_ERROR], ['中文业务文案', '密码错误', NETWORK_ERROR],
    ['ERR_ 码 + 中文说明', 'ERR_CONCURRENT_RECYCLE: 物品 321 已被处理', NETWORK_ERROR],
    ['ERR_ 码 + 西语说明 → 只留说明', 'ERR_SMS_COOLDOWN: espere 60s', 'espere 60s'],
    ['ERR_ 码 + 说明前多余空白 → 只留说明', 'ERR_ALREADY_REDEEMED:   Item already processed', 'Item already processed'],
    ['说明里还有冒号 → 保留', 'ERR_CODE_WRONG: nota: con dos puntos', 'nota: con dos puntos'],
    ['西语文案原样', 'Debes confirmar que tienes 18+ años', 'Debes confirmar que tienes 18+ años'],
    ['英文文案原样', 'Error interno del servidor', 'Error interno del servidor'],
  ];
  const bad = [];
  for (const [label, input, expected] of table) {
    i18n.calls.length = 0;
    const out = userFacingMsg(input);
    if (out !== expected) bad.push(`${label}（${JSON.stringify(input)}）应为 ${JSON.stringify(expected)}，实际 ${JSON.stringify(out)}`);
    if (expected === NETWORK_ERROR && (i18n.calls.length !== 1 || i18n.calls[0][0] !== 'common.network_error')) bad.push(`${label}：兜底应恰好取一次 common.network_error，实际 ${JSON.stringify(i18n.calls)}`);
    if (expected !== NETWORK_ERROR && i18n.calls.length !== 0) bad.push(`${label}：原样返回时不应取兜底`);
  }
  assert.deepStrictEqual(bad, [], 'userFacingMsg 结果不符：\n  ' + bad.join('\n  '));
  i18n.calls.length = 0;
  assert.strictEqual(userFacingMsg('ERR_X', 'common.operation_fail'), OP, '第二个参数指定兜底键');
  assert.deepStrictEqual(i18n.calls, [['common.operation_fail', undefined]], '自定义兜底键应传给 t()');
  assert.ok(!/ERR_/.test(NETWORK_ERROR + OP), '自检：兜底文案本身不含技术码');
});

test('追加修复 5b｜后端登录 / 短信接口实际会返回的每一个 ERR_ 码与带说明的 msg，经 userFacingMsg 都不会把技术码露给用户', async (t) => {
  installBrowser(t);
  const i18n = makeT('es-MX');
  const { userFacingMsg } = loadRealApi({ instance: axiosPipeline(async () => null), toasts: [], i18n });
  const literals = new Set();
  for (const rel of ['routes/login.js', 'routes/auth.js']) {
    const src = read(path.join(API_SRC, rel));
    for (const m of src.matchAll(/ERR_[A-Z0-9_]+/g)) literals.add(m[0]); // 所有技术码
    for (const m of src.matchAll(/msg:\s*'([^']*ERR_[A-Z0-9_]+[^']*)'/g)) literals.add(m[1]); // 带说明的实际 msg
  }
  const codes = [...literals].filter((x) => /^ERR_[A-Z0-9_]+$/.test(x));
  const CONTRACT = ['ERR_CODE_WRONG', 'ERR_CODE_INVALID', 'ERR_CODE_EXPIRED', 'ERR_CODE_LOCKED', 'ERR_BAD_MOBILE', 'ERR_NOT_REGISTERED', 'ERR_ADULT_REQUIRED', 'ERR_SMS_COOLDOWN', 'ERR_SMS_DAILY_LIMIT'];
  assert.ok(CONTRACT.every((c) => codes.includes(c)), '后端源码里应能找到契约点名的 9 个码，实际 ' + codes.join(','));
  assert.ok(literals.size >= 13 && literals.has('ERR_SMS_COOLDOWN: espere 60s'), '提取自检：应取到带说明的 msg 字面量，实际 ' + JSON.stringify([...literals]));
  const bad = [];
  for (const raw of literals) {
    const out = userFacingMsg(raw);
    if (/ERR_/.test(out) || !out.trim()) bad.push(`${JSON.stringify(raw)} → ${JSON.stringify(out)}`);
  }
  for (const [raw, note] of [['ERR_SMS_COOLDOWN: espere 60s', 'espere 60s'], ['ERR_ADULT_REQUIRED: confirma ser mayor de 18 años', 'confirma ser mayor de 18 años'], ['ERR_NOT_REGISTERED: registra una cuenta primero', 'registra una cuenta primero']]) if (userFacingMsg(raw) !== note) bad.push(`${JSON.stringify(raw)} 应只留说明，实际 ${JSON.stringify(userFacingMsg(raw))}`);
  t.diagnostic(`后端字面量 ${literals.size} 条：${[...literals].join(' | ')}`);
  assert.deepStrictEqual(bad, [], '以下后端文案会把技术码露给用户：\n  ' + bad.join('\n  '));
});

// ═══════════ 追加修复 6：stores/user.js ═══════════
test('追加修复 6｜login / register 在 data 为空或没有 token 时抛出带数字 code 与后端 msg 的 Error（不再是 TypeError），且不写 token', async (t) => {
  const b = installBrowser(t);
  const cases = [ // 动作 → 后端响应 → 期望 code → 期望 message
    ['login', { code: 400, msg: '密码错误', data: null }, 400, '密码错误'],
    ['login', { code: 400, msg: '用户不存在' }, 400, '用户不存在'], // 没有 data 键
    ['login', { code: 403, msg: '账号已被禁用', data: null }, 403, '账号已被禁用'],
    ['login', { code: 200, msg: '登录成功', data: { user: { id: 1 } } }, 200, '登录成功'], // 200 但没有 token：不能当成登录成功
    ['login', { code: 400, data: null }, 400, ''], // 后端没给 msg
    ['register', { code: 400, msg: '手机号已注册' }, 400, '手机号已注册'],
    ['register', { code: 422, msg: 'ERR_CODE_WRONG', data: null }, 422, 'ERR_CODE_WRONG'],
  ];
  const bad = [];
  for (const [action, response, code, msg] of cases) {
    const api = fakeApi(() => response);
    const store = loadRealStore({ api })();
    let e = null;
    try { await store[action]('18800009999', 'pw'); } catch (x) { e = x; }
    const label = `${action}(${JSON.stringify(response)})`;
    if (!e) { bad.push(label + ' 应 reject，实际 resolve 了'); continue; }
    if (!(e instanceof Error)) bad.push(label + ' 抛的不是 Error：' + String(e));
    if (e instanceof TypeError) bad.push(label + ' 抛的是 TypeError（' + e.message + '）—— 旧行为');
    if (e.message !== msg) bad.push(`${label} message 应为 ${JSON.stringify(msg)}，实际 ${JSON.stringify(e.message)}`);
    if (typeof e.code !== 'number' || e.code !== code) bad.push(`${label} code 应为数字 ${code}，实际 ${String(e.code)}`);
    if (store.token !== '' || store.isLoggedIn !== false) bad.push(label + ' 失败后不应变成登录态');
  }
  assert.deepStrictEqual(bad, [], 'store 失败路径不符：\n  ' + bad.join('\n  '));
  assert.ok(!b.storage.ops.some(([op]) => op === 'setItem'), '全部失败用例都不应写 token');
});

test('追加修复 6｜login / register 成功路径不变：落 token、写 userInfo、isLoggedIn 为真', async (t) => {
  const b = installBrowser(t);
  const api = fakeApi((m, url, body) => ({ code: 200, msg: 'ok', data: { token: 'tok-' + url.split('/').pop(), user: { id: 9, mobile: body.mobile } } }));
  const store = loadRealStore({ api })();
  assert.strictEqual(store.isLoggedIn, false);
  const res = await store.login('18800009999', 'pw');
  assert.deepStrictEqual(api.calls[0], { method: 'post', url: '/auth/login', body: { mobile: '18800009999', password: 'pw' } });
  assert.deepStrictEqual(res.data, { token: 'tok-login', user: { id: 9, mobile: '18800009999' } }, 'resolve 原响应');
  assert.strictEqual(store.token, 'tok-login');
  assert.deepStrictEqual(store.userInfo, { id: 9, mobile: '18800009999' });
  assert.strictEqual(store.isLoggedIn, true);
  assert.strictEqual(b.storage.getItem('token'), 'tok-login', 'token 落到 localStorage');
  const res2 = await store.register('18800009998', 'pw2', 'INV1');
  assert.deepStrictEqual(api.calls[1].body, { mobile: '18800009998', password: 'pw2', invite_code: 'INV1' }, '注册把邀请码带给后端');
  assert.strictEqual(res2.data.token, 'tok-register');
  assert.strictEqual(store.token, 'tok-register');
  assert.strictEqual(store.isLoggedIn, true);
});

// ═══════════ 追加修复 7：Login.vue ═══════════
/** 真实 Login.vue + 真实 user store + 真实 utils/api.js（userFacingMsg 与拦截器）；axios 传输层、toast、路由、i18n 换成记录型桩 */
function loadLogin({ responses }) {
  const toasts = [];
  const pushed = [];
  const refresh = { calls: 0 };
  const i18n = makeT('es-MX');
  const instance = axiosPipeline(async (cfg) => { const r = responses(cfg); if (r instanceof HttpError) throw r; return r; });
  const { api, userFacingMsg } = loadRealApi({ instance, toasts, i18n });
  const useUserStore = loadRealStore({ api });
  const { comp } = loadComponent('views/Login.vue', { vue, 'vue-router': { useRouter: () => ({ push: (p) => pushed.push(p) }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, vant: { showToast: (m) => toasts.push(m) }, '../stores/user': { useUserStore }, '../utils/api': { default: api, userFacingMsg }, '../utils/currency-store': { refreshCurrency: async () => { refresh.calls++; } } });
  // compileScript 返回的绑定对象上 api 是只读 getter，不能往上叠字段：另起一个对象
  return { ...comp.setup({}, { expose() {} }), toasts, pushed, refresh, i18n, apiCalls: instance.calls };
}
const SMS_FAIL = (msg) => ({ code: 422, msg, data: null });

test('追加修复 7｜smsErrMsg 按后端 ERR_ 码映射（9 个码 → 契约键；带说明的码取冒号前；未收录的走通用提示），不返回技术码原文', async (t) => {
  installBrowser(t);
  const L = loadLogin({ responses: () => ({ code: 200, data: null }) });
  const KEY = { ERR_CODE_WRONG: 'login.code_wrong', ERR_CODE_INVALID: 'login.code_wrong', ERR_CODE_EXPIRED: 'login.code_expired', ERR_CODE_LOCKED: 'login.code_locked', ERR_BAD_MOBILE: 'login.invalid_phone', ERR_NOT_REGISTERED: 'login.not_registered', ERR_ADULT_REQUIRED: 'login.adult_confirm', ERR_SMS_COOLDOWN: 'login.sms_cooldown', ERR_SMS_DAILY_LIMIT: 'login.sms_daily_limit' };
  assert.deepStrictEqual(Object.keys(L.LOGIN_ERR).sort(), Object.keys(KEY).sort(), 'LOGIN_ERR 的键集应恰为契约点名的 9 个码');
  const bad = [];
  for (const [code, key] of Object.entries(KEY)) {
    L.i18n.calls.length = 0;
    const out = L.smsErrMsg(code);
    if (L.i18n.calls.length !== 1 || L.i18n.calls[0][0] !== key) bad.push(`${code} 应恰好取一次 ${key}，实际取 ${JSON.stringify(L.i18n.calls)}`);
    if (out !== L.i18n.text(key)) bad.push(`${code} 应返回 ${key} 的文案，实际 ${JSON.stringify(out)}`);
    if (/ERR_/.test(out) || !out.trim()) bad.push(`${code} 的结果里仍有技术码或为空：${JSON.stringify(out)}`);
  }
  for (const [raw, key] of [['ERR_SMS_COOLDOWN: espere 60s', 'login.sms_cooldown'], ['ERR_ADULT_REQUIRED: confirma ser mayor de 18 años', 'login.adult_confirm'], ['ERR_NOT_REGISTERED: registra una cuenta primero', 'login.not_registered']]) {
    L.i18n.calls.length = 0;
    const out = L.smsErrMsg(raw);
    if (L.i18n.calls.length !== 1 || L.i18n.calls[0][0] !== key || out !== L.i18n.text(key)) bad.push(`${JSON.stringify(raw)} 应按冒号前的码取 ${key}，实际 ${JSON.stringify(out)}`);
  }
  assert.deepStrictEqual(bad, [], 'smsErrMsg 映射不符：\n  ' + bad.join('\n  '));
  // 未收录的码 / 空值 → 通用提示；非技术码的文案原样
  const OP = L.i18n.text('common.operation_fail');
  L.i18n.calls.length = 0;
  assert.strictEqual(L.smsErrMsg('ERR_PARAMS'), OP, '未收录的 ERR_ 码走 common.operation_fail');
  assert.strictEqual(L.smsErrMsg(null), OP);
  assert.deepStrictEqual(L.i18n.calls.map((c) => c[0]), ['common.operation_fail', 'common.operation_fail']);
  L.i18n.calls.length = 0;
  assert.strictEqual(L.smsErrMsg('Cuenta deshabilitada'), 'Cuenta deshabilitada', '非技术码的西语文案原样提示');
  assert.strictEqual(L.smsErrMsg('Error interno del servidor'), 'Error interno del servidor');
  assert.strictEqual(L.smsErrMsg('密码错误'), OP, '中文文案换成通用提示');
  assert.deepStrictEqual(L.i18n.calls.map((c) => c[0]), ['common.operation_fail'], '原样提示时不取键');
});

test('追加修复 7｜发码失败提示经映射（不再直弹 r.msg）；成功进入 60 秒倒计时；手机号为空不发请求', async (t) => {
  const b = installBrowser(t);
  const cooldownMsg = 'ERR_SMS_COOLDOWN: espere 60s'; // 后端频控时实际返回的 msg（码 + 说明）
  const cool = loadLogin({ responses: () => ({ code: 429, msg: cooldownMsg, data: null }) });
  cool.smsMobile.value = '18800009999';
  await cool.sendCode();
  assert.deepStrictEqual(cool.apiCalls.map((c) => c.url), ['/login/send_sms']);
  assert.deepStrictEqual(cool.toasts, [cool.i18n.text('login.sms_cooldown')], '应弹 login.sms_cooldown 的文案，而不是 ' + JSON.stringify(cooldownMsg));
  assert.strictEqual(cool.cooldown.value, 0, '失败不进入倒计时');
  assert.deepStrictEqual(b.timers.live('interval'), [], '失败不登记倒计时');
  const badMobile = loadLogin({ responses: () => SMS_FAIL('ERR_BAD_MOBILE') });
  badMobile.smsMobile.value = '123';
  await badMobile.sendCode();
  assert.deepStrictEqual(badMobile.toasts, [badMobile.i18n.text('login.invalid_phone')]);
  const limit = loadLogin({ responses: () => ({ code: 429, msg: 'ERR_SMS_DAILY_LIMIT', data: null }) });
  limit.smsMobile.value = '18800009999';
  await limit.sendCode();
  assert.deepStrictEqual(limit.toasts, [limit.i18n.text('login.sms_daily_limit')]);
  // 成功（非 MOCK 通道）：不弹提示，倒计时 60 → 每秒减 1
  const ok = loadLogin({ responses: () => ({ code: 200, msg: 'Código enviado', data: null }) });
  ok.smsMobile.value = '18800009999';
  await ok.sendCode();
  assert.deepStrictEqual(ok.toasts, [], '非 MOCK 通道不应弹任何提示');
  assert.strictEqual(ok.cooldown.value, 60);
  const tick = b.timers.live('interval');
  assert.strictEqual(tick.length, 1);
  assert.strictEqual(tick[0].ms, 1000);
  b.timers.fire(tick[0]); b.timers.fire(tick[0]);
  assert.strictEqual(ok.cooldown.value, 58, '倒计时每秒减 1：60 → 58');
  // MOCK 态回显验证码（既有行为）
  const mock = loadLogin({ responses: () => ({ code: 200, msg: 'success', data: { mock: true, mock_code: '654321' } }) });
  mock.smsMobile.value = '18800009999';
  await mock.sendCode();
  assert.deepStrictEqual(mock.toasts, ['MOCK code: 654321']);
  // 手机号为空：本地提示，不发请求
  const empty = loadLogin({ responses: () => ({ code: 200, data: null }) });
  await empty.sendCode();
  assert.deepStrictEqual(empty.toasts, [empty.i18n.text('login.phone_password_required')]);
  assert.deepStrictEqual(empty.apiCalls, []);
});

test('追加修复 7｜短信登录失败提示经映射且不落 token；成功落 token、刷新币种、跳首页；未勾选 18+ 不发请求', async (t) => {
  const b = installBrowser(t);
  for (const [msg, key] of [['ERR_CODE_WRONG', 'login.code_wrong'], ['ERR_CODE_EXPIRED', 'login.code_expired'], ['ERR_CODE_LOCKED', 'login.code_locked'], ['ERR_NOT_REGISTERED: registra una cuenta primero', 'login.not_registered']]) {
    const L = loadLogin({ responses: () => SMS_FAIL(msg) });
    L.smsMobile.value = '18800009999'; L.smsCode.value = '000000';
    await L.handleSmsLogin();
    assert.deepStrictEqual(L.toasts, [L.i18n.text(key)], JSON.stringify(msg) + ' 的提示');
    assert.strictEqual(b.storage.getItem('token'), null, '失败不落 token');
    assert.deepStrictEqual(L.pushed, [], '失败不跳转');
    assert.strictEqual(L.smsLoading.value, false, 'loading 复位');
  }
  const ok = loadLogin({ responses: () => ({ code: 200, msg: 'success', data: { token: 'sms-tok', id: 5, mobile: '18800009999' } }) });
  ok.smsMobile.value = '18800009999'; ok.smsCode.value = '123456';
  await ok.handleSmsLogin();
  assert.strictEqual(b.storage.getItem('token'), 'sms-tok');
  assert.deepStrictEqual(ok.toasts, [ok.i18n.text('login.login_success')]);
  assert.strictEqual(ok.refresh.calls, 1, '登录成功后刷新币种');
  assert.deepStrictEqual(ok.pushed, ['/']);
  const adult = loadLogin({ responses: () => ({ code: 200, data: null }) });
  adult.smsMobile.value = '18800009999'; adult.smsCode.value = '123456'; adult.smsAdult.value = false;
  await adult.handleSmsLogin();
  assert.deepStrictEqual(adult.toasts, [adult.i18n.text('login.adult_confirm')]);
  assert.deepStrictEqual(adult.apiCalls, [], '未勾选 18+ 不发请求');
});

test('追加修复 7｜密码登录失败有提示：store 抛出带数字 code 的错误时按 userFacingMsg 弹，且只弹一次（后端实际返回的中文文案 → login.login_failed）', async (t) => {
  const b = installBrowser(t);
  for (const [response, key] of [[{ code: 400, msg: '用户不存在' }, 'login.login_failed'], [{ code: 400, msg: '密码错误' }, 'login.login_failed'], [{ code: 403, msg: '账号已被禁用' }, 'login.login_failed'], [{ code: 400, msg: 'Cuenta deshabilitada' }, null]]) {
    const L = loadLogin({ responses: () => response });
    L.mobile.value = '18800009999'; L.password.value = 'wrong-pw';
    await L.handleLogin();
    assert.deepStrictEqual(L.toasts, [key ? L.i18n.text(key) : response.msg], JSON.stringify(response.msg) + ' 的提示（恰好一次）');
    assert.strictEqual(b.storage.getItem('token'), null, '失败不落 token');
    assert.deepStrictEqual(L.pushed, [], '失败不跳转');
  }
});

test('追加修复 7｜密码登录：HTTP 层错误只由拦截器提示一次；成功路径不变', async (t) => {
  const b = installBrowser(t);
  const fail = loadLogin({ responses: () => new HttpError(500, { code: 500, msg: '服务器内部错误' }) });
  fail.mobile.value = '18800009999'; fail.password.value = 'pw';
  await fail.handleLogin();
  assert.deepStrictEqual(fail.toasts, [NETWORK_ERROR], 'HTTP 500：只有拦截器的那一次提示');
  assert.strictEqual(b.storage.getItem('token'), null);
  const ok = loadLogin({ responses: () => ({ code: 200, msg: '登录成功', data: { token: 'pw-tok', user: { id: 9, mobile: '18800009999' } } }) });
  ok.mobile.value = '18800009999'; ok.password.value = 'correct-pw';
  await ok.handleLogin();
  assert.strictEqual(b.storage.getItem('token'), 'pw-tok');
  assert.deepStrictEqual(ok.toasts, [ok.i18n.text('login.login_success')]);
  assert.deepStrictEqual(ok.pushed, ['/']);
  assert.strictEqual(ok.userStore.isLoggedIn, true);
  assert.strictEqual(ok.refresh.calls, 1);
});

test('追加修复 7｜注册失败同样有提示（中文 / ERR_ 码 → login.register_failed；西语原样）；成功路径不变', async (t) => {
  const b = installBrowser(t);
  for (const [msg, key] of [['手机号和密码不能为空', 'login.register_failed'], ['手机号已注册', 'login.register_failed'], ['ERR_CODE_WRONG', 'login.register_failed'], ['Debes confirmar que tienes 18+ años', null]]) {
    const L = loadLogin({ responses: () => ({ code: 422, msg, data: null }) });
    L.mobile.value = '18800009999'; L.password.value = 'pw';
    await L.handleRegister();
    assert.deepStrictEqual(L.toasts, [key ? L.i18n.text(key) : msg], JSON.stringify(msg) + ' 的提示');
    assert.strictEqual(b.storage.getItem('token'), null);
    assert.deepStrictEqual(L.pushed, []);
  }
  const ok = loadLogin({ responses: () => ({ code: 200, msg: '注册成功', data: { token: 'reg-tok', user: { id: 10 } } }) });
  ok.mobile.value = '18800009999'; ok.password.value = 'pw'; ok.inviteCode.value = 'INV1';
  await ok.handleRegister();
  assert.strictEqual(b.storage.getItem('token'), 'reg-tok');
  assert.deepStrictEqual(ok.toasts, [ok.i18n.text('login.register_success')]);
  assert.deepStrictEqual(ok.pushed, ['/']);
});

test('追加修复 7｜删除了 WeChat QR 占位标签页：只剩短信 / 密码两个标签，样式里没有 .wechat-soon', async () => {
  const i18n = makeT('es-MX');
  const loaded = loadComponent('views/Login.vue', { vue, 'vue-router': { useRouter: () => ({ push() {} }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, vant: { showToast() {} }, '../stores/user': { useUserStore: () => ({}) }, '../utils/api': { default: {}, userFacingMsg: (m) => m }, '../utils/currency-store': { refreshCurrency: async () => {} } });
  assert.ok(!/wechat/i.test(loaded.source), 'Login.vue 仍含 wechat 字样');
  assert.ok(!/Pronto disponible/.test(loaded.source), 'Login.vue 仍含占位文案「Pronto disponible」');
  const { html, warnings } = await renderHtml(loaded, { t: i18n.t });
  const tabs = stubTags(html, 'van-tab');
  assert.deepStrictEqual(tabs.map((x) => attr(x.attrs, 'title')), [i18n.text('login.tab_sms'), i18n.text('login.tab_password')], '标签页标题：' + html);
  assert.deepStrictEqual(warnings, []);
});

test('追加修复 7｜Login.vue 引用到的键（带参数的、经 LOGIN_ERR 间接引用的、userFacingMsg 的兜底键）在 en-US 与五个西语包里都有非空文案', async (t) => {
  installBrowser(t);
  const L = loadLogin({ responses: () => ({ code: 200, data: null }) });
  const keys = new Set(['common.operation_fail']);
  for (const key of Object.values(L.LOGIN_ERR)) keys.add(key); // t(key) 间接引用：scan-missing-keys 的正则看不到
  for (const m of read(path.join(H5SRC, 'views/Login.vue')).matchAll(/\bt\(\s*'([\w.]+)'/g)) keys.add(m[1]);
  const missing = [];
  for (const pack of ['en-US', 'es-MX', 'es-419', 'es-CO', 'es-CL', 'es-PE']) for (const key of keys) { const v = lookup(loadPack(pack), key); if (typeof v !== 'string' || !v.trim()) missing.push(`${pack}:${key}`); }
  assert.ok(keys.size >= 14, '提取自检：引用键数应为 ' + keys.size + '（LOGIN_ERR 8 个 + 模板与处理函数里的 7 个 + 兜底 1 个）');
  assert.deepStrictEqual(missing, [], '登录页引用的键缺文案：\n  ' + missing.join('\n  '));
});

// ═══════════ 追加修复 8：About.vue ═══════════
test("追加修复 8｜About 品牌名兜底为 'Caja Misteriosa MX'（后端没给名称时），后端给了名称仍优先用后端的", async () => {
  const i18n = makeT('es-MX');
  const mounted = [];
  const loaded = loadComponent('views/info/About.vue', { vue: vueWithMounted(mounted), 'vue-router': { useRouter: () => ({ push() {} }) }, vant: { showToast() {} }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, '../../utils/api': { default: fakeApi() }, '../../utils/sanitize': evalModule(read(path.join(H5SRC, 'utils/sanitize.js'))) });
  assert.ok(!/v6max/i.test(loaded.source), 'About.vue 仍残留上游代号 V6MAX');
  // 模板里的兜底表达式原样求值：{{ info.name || info.app_name || '…' }}
  const nameEl = byClass(loaded, 'brand-name')[0];
  assert.ok(nameEl, '未找到 .brand-name');
  const expr = nameEl.children.find((c) => c.type === 5);
  assert.ok(expr, '.brand-name 里没有插值');
  const brand = new Function('info', 'return (' + expr.content.content + ')');
  const table = [[{}, 'Caja Misteriosa MX'], [{ name: 'Tienda A' }, 'Tienda A'], [{ app_name: 'Tienda B' }, 'Tienda B'], [{ name: '', app_name: 'Tienda C' }, 'Tienda C'], [{ name: 'Tienda A', app_name: 'Tienda B' }, 'Tienda A']];
  const bad = table.filter(([info, want]) => brand(info) !== want).map(([info, want]) => `${JSON.stringify(info)} 应为 ${JSON.stringify(want)}，实际 ${JSON.stringify(brand(info))}`);
  assert.deepStrictEqual(bad, [], '品牌名兜底表达式（' + expr.content.content.trim() + '）：\n  ' + bad.join('\n  '));
  // 真实渲染
  const bindings = loaded.comp.setup({}, { expose() {} });
  assert.strictEqual(mounted.length, 1);
  bindings.loading.value = false;
  const brandName = (html) => (/<div class="brand-name">([^<]*)<\/div>/.exec(html) || [])[1];
  bindings.info.value = {};
  const fallback = await renderHtml(loaded, { t: i18n.t, setup: () => bindings });
  assert.strictEqual(brandName(fallback.html), 'Caja Misteriosa MX', fallback.html);
  bindings.info.value = { app_name: 'Tienda B' };
  const named = await renderHtml(loaded, { t: i18n.t, setup: () => bindings });
  assert.strictEqual(brandName(named.html), 'Tienda B');
  assert.deepStrictEqual([...fallback.warnings, ...named.warnings], []);
});

// ═══════════ 追加修复 10：OnboardingHost.vue ═══════════
const ONBOARDING = 'components/onboarding/OnboardingHost.vue';
const BARS = ['ob-guide', 'ob-urge', 'ob-boost'];
/** 假页面元素：定位方式 + getBoundingClientRect 的宽 / 高 / 下沿 */
const pageEl = (position, width, height, bottom) => ({ cs: { position }, getBoundingClientRect: () => ({ width, height, bottom }) });
const BUY_BAR = pageEl('fixed', 390, 160, 844); // 盒子详情页底部购买栏：宽满屏、高 160、贴着屏幕底边
/** onboarding_state 的假数据（默认：三条浮条都不轮到） */
const ST = (o) => ({ first_open_done: true, urge_recharge: false, first_deposit: { deposited: false }, welcome: null, ...o });
const loadOnboarding = (api) => loadComponent(ONBOARDING, { '../../utils/api': { default: api } });

test('追加修复 10｜placeBar 按贴底的固定 / 吸底元素实测高度：160px 购买栏 → barInset 172（浮条落在购买栏上方），没有合格元素 → 12', async (t) => {
  const b = installBrowser(t);
  const m = mountOptions(t, loadOnboarding(fakeApi()).comp);
  await nextTick();
  const place = (nodes) => { b.dom.nodes = nodes; m.vm.placeBar(); return m.vm.barInset; };
  // 视口 390×844：宽度门槛 390×0.5 = 195；贴底门槛 下沿 ≥ 844−4 = 840；高度 40–320
  const cases = [
    ['盒子详情页 160px 固定购买栏', [BUY_BAR], 172], // 160 + 12
    ['首页 50px 固定标签栏', [pageEl('fixed', 390, 50, 844)], 62], // 50 + 12
    ['80px 吸底（sticky）栏', [pageEl('sticky', 390, 80, 844)], 92], // 80 + 12
    ['没有固定 / 吸底元素', [pageEl('static', 390, 160, 844)], 12],
    ['宽度不足半屏的悬浮按钮（150 < 195）', [pageEl('fixed', 150, 160, 844)], 12],
    ['过矮的条（39 < 40）', [pageEl('fixed', 390, 39, 844)], 12],
    ['全屏遮罩（844 > 320）', [pageEl('fixed', 390, 844, 844)], 12],
    ['不贴底（下沿 800 < 840）', [pageEl('fixed', 390, 100, 800)], 12],
    ['绝对定位（absolute）', [pageEl('absolute', 390, 160, 844)], 12],
    ['边界：宽 195 / 高 40 / 下沿 840 都算', [pageEl('sticky', 195, 40, 840)], 52], // 40 + 12
    ['边界：高 320 都算', [pageEl('fixed', 390, 320, 844)], 332], // 320 + 12
    ['多个合格元素取最高的', [pageEl('fixed', 390, 50, 844), BUY_BAR], 172],
  ];
  const bad = cases.filter(([label, nodes, want]) => place(nodes) !== want).map(([label, nodes, want]) => `${label}：应为 ${want}，实际 ${place(nodes)}`);
  assert.deepStrictEqual(bad, [], 'placeBar 实测结果不符：\n  ' + bad.join('\n  '));
  assert.ok(b.dom.queries.length >= cases.length && b.dom.queries.every((q) => q === '#app *'), '每次实测都查询一次 #app *：' + JSON.stringify([...new Set(b.dom.queries)]));
  assert.strictEqual(place([BUY_BAR]), 172);
  assert.deepStrictEqual(m.vm.barStyle, { bottom: '172px' });
  assert.ok(m.vm.barInset - 12 >= 160, '浮条下沿应在购买栏上沿（160px）之上——旧的写死值 76px 会压在购买栏里');
  assert.deepStrictEqual(m.warnings, []);
});

test('追加修复 10｜三条浮条不再写死 bottom: 76px：模板用 :style="barStyle" 内联定位，渲染出的条身带实测的 bottom', async (t) => {
  installBrowser(t); // data() 会读 localStorage 里的 ob_dismissed_boost
  const i18n = makeT('es-MX');
  const loaded = loadOnboarding(fakeApi());
  const tpl = elements(tplParse(loaded.descriptor.template.content));
  const bad = [];
  for (const cls of BARS) {
    const el = tpl.find((x) => staticClass(x).includes(cls));
    assert.ok(el, '模板里未找到 .' + cls);
    const style = el.props.find((p) => p.type === 7 && p.name === 'bind' && p.arg && p.arg.content === 'style');
    if (!style || style.exp.content.trim() !== 'barStyle') bad.push(`.${cls} 应绑定 :style="barStyle"`);
    const bottom = styleDecls(loaded, '.' + cls).bottom;
    if (!bottom || /^76px$/i.test(bottom.trim())) bad.push(`.${cls} 的样式仍写死 bottom: ${bottom}`);
  }
  assert.deepStrictEqual(bad, [], '浮条定位不符：\n  ' + bad.join('\n  '));
  // 三条浮条各自在屏时（v-if 链里轮到它），条身都带 style="bottom:172px;"
  const SCENES = [
    ['ob-guide', ST({ first_open_done: false }), true],
    ['ob-urge', ST({ urge_recharge: true }), false],
    ['ob-boost', ST({ first_deposit: { deposited: true } }), false],
  ];
  for (const [cls, st, showGuide] of SCENES) {
    const { html, warnings } = await renderHtml(loaded, { t: i18n.t, data: { st, showGuide, barInset: 172 } });
    const shown = BARS.filter((c) => new RegExp(`<div class="${c}"`).test(html));
    assert.deepStrictEqual(shown, [cls], `状态 ${JSON.stringify(st)} showGuide=${showGuide} 时在屏的浮条`);
    const tag = new RegExp(`<div class="${cls}"[^>]*>`).exec(html);
    assert.ok(tag && /style="bottom:172px;"/.test(tag[0]), `.${cls} 的条身应带内联 bottom：${tag && tag[0]}`);
    assert.deepStrictEqual(warnings, []);
  }
});

test('追加修复 10｜浮条在屏期间每 400ms 重新校准：底部购买栏晚于浮条渲染时，下一次校准把浮条抬到购买栏上方；关闭即停', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const api = fakeApi(() => ({ code: 200, data: ST({ first_open_done: false }) })); // 未首开 → 4 秒后首开引导上屏；没有逼充 / boost
  const m = mountOptions(t, loadOnboarding(api).comp);
  await settle();
  assert.deepStrictEqual(api.calls.map((c) => c.url), ['/member/onboarding_state']);
  assert.deepStrictEqual(b.timers.live('interval'), [], '浮条还没上屏：不起校准');
  const delay = b.timers.live('timeout');
  assert.deepStrictEqual(delay.map((r) => r.ms), [4000], '首开引导在 4 秒后出现');
  // 浮条出现时页面上还没有底部栏
  b.timers.fire(delay[0]); await nextTick(); await settle();
  assert.strictEqual(m.vm.guideTurn, true, '首开引导应在屏');
  assert.deepStrictEqual(b.dom.queries, ['#app *'], '浮条出现时应立即量一次');
  assert.strictEqual(m.vm.barInset, 12, '此刻没有底部栏：12');
  assert.deepStrictEqual(m.vm.barStyle, { bottom: '12px' });
  const placing = b.timers.live('interval');
  assert.deepStrictEqual(placing.map((r) => r.ms), [400], '在屏期间每 400ms 重新校准');
  assert.deepStrictEqual(b.timers.live('timeout').map((r) => r.ms), [10000], '10 秒自动收起');
  // 页面自己的接口回来了，渲染出 160px 购买栏 → 下一次校准
  b.dom.nodes = [BUY_BAR];
  b.timers.fire(placing[0]);
  assert.strictEqual(b.dom.queries.length, 2);
  assert.strictEqual(m.vm.barInset, 172, '重新校准后应抬到购买栏上方');
  assert.deepStrictEqual(m.vm.barStyle, { bottom: '172px' });
  // 关闭：校准与自动收起都停；guide 不持久化
  m.vm.dismiss('guide');
  assert.deepStrictEqual(b.timers.live('interval'), [], '关闭后应停掉校准');
  assert.deepStrictEqual(b.timers.live('timeout'), []);
  assert.strictEqual(m.vm.dismissed.guide, true);
  assert.ok(!b.storage.ops.some(([op]) => op === 'setItem'), 'guide 不落盘');
  // 已停掉的校准再被触发也不会动位置
  b.dom.nodes = [];
  b.timers.fire(placing[0]);
  assert.strictEqual(b.dom.queries.length, 2, '已清除的定时器不再执行');
  assert.deepStrictEqual(m.warnings, []);
});

test('追加修复 10｜10 秒自动收起：到点把浮条收起并停掉校准', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const api = fakeApi(() => ({ code: 200, data: ST({ urge_recharge: true }) }));
  const m = mountOptions(t, loadOnboarding(api).comp);
  await settle();
  assert.strictEqual(m.vm.urgeTurn, true);
  const auto = b.timers.live('timeout');
  assert.deepStrictEqual(auto.map((r) => r.ms), [10000], '浮条上屏时起一个 10 秒自动收起');
  assert.strictEqual(b.timers.live('interval').length, 1);
  b.timers.fire(auto[0]);
  assert.strictEqual(m.vm.dismissed.urge, true, '到点后应标记为已收起');
  assert.deepStrictEqual(b.timers.live('interval'), [], '自动收起同样停掉校准');
  assert.ok(!b.storage.ops.some(([op]) => op === 'setItem'), 'urge 不持久化');
  assert.deepStrictEqual(m.warnings, []);
});

test('追加修复 10｜卸载时移除 resize 监听并清掉全部定时器（游客与登录态都先注册监听）', async (t) => {
  for (const token of [null, 'tok']) {
    const state = token ? '登录后' : '游客';
    const b = installBrowser(t, { token });
    const api = fakeApi(() => ({ code: 200, data: ST({ first_open_done: false }) }));
    const m = mountOptions(t, loadOnboarding(api).comp);
    await settle();
    assert.strictEqual(b.listeners.add.length, 1, state + '：挂载应登记 1 个监听');
    assert.strictEqual(b.listeners.add[0].type, 'resize');
    const placeFn = m.vm.placeBar;
    assert.strictEqual(b.listeners.add[0].fn, placeFn, state + '：resize 监听应绑定 placeBar');
    if (token) {
      b.timers.fire(b.timers.live('timeout')[0]); await nextTick(); await settle(); // 让浮条上屏，登记校准定时器
      assert.deepStrictEqual([b.timers.live('interval').map((r) => r.ms), b.timers.live('timeout').map((r) => r.ms)], [[400], [10000]], '场景自检：卸载前应有待清理的定时器（400ms 校准 + 10 秒自动收起；4 秒延时已触发）');
    } else {
      assert.deepStrictEqual(b.timers.all, [], '场景自检：游客态没有任何定时器');
    }
    // resize 事件 → 重新量一次
    const before = b.dom.queries.length;
    b.dom.nodes = [BUY_BAR];
    b.listeners.add[0].fn();
    assert.strictEqual(b.dom.queries.length, before + 1, state + '：resize 触发时重新实测');
    assert.strictEqual(m.vm.barInset, 172);
    m.unmount(); await nextTick();
    assert.deepStrictEqual(b.listeners.remove, [{ type: 'resize', fn: placeFn }], state + '：卸载应移除同一个 resize 监听');
    assert.deepStrictEqual(b.timers.live('interval'), [], state + '：卸载后不应残留 interval');
    assert.deepStrictEqual(b.timers.live('timeout'), [], state + '：卸载后不应残留 timeout');
    assert.deepStrictEqual(m.warnings, []);
    b.restore();
  }
});

test('追加修复 10｜前一条被顶掉、后一条紧接着顶上时校准不中断；屏上没有浮条了才停；boost 关闭即落盘', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const api = fakeApi(() => ({ code: 200, data: ST({ urge_recharge: true, first_deposit: { deposited: true } }) }));
  const m = mountOptions(t, loadOnboarding(api).comp);
  await settle();
  assert.strictEqual(m.vm.urgeTurn, true);
  const first = b.timers.live('interval');
  assert.deepStrictEqual(first.map((r) => r.ms), [400]);
  // 逼充条下线、boost 条同一拍顶上
  m.vm.st = ST({ urge_recharge: false, first_deposit: { deposited: true } });
  await nextTick(); await settle();
  assert.strictEqual(m.vm.urgeTurn, false);
  assert.strictEqual(m.vm.boostTurn, true);
  const placing = b.timers.live('interval');
  assert.strictEqual(placing.length, 1, '换条期间恰好保留一个在跑的校准');
  assert.strictEqual(placing[0].ms, 400);
  assert.notStrictEqual(placing[0].id, first[0].id, '新浮条上屏会重新起校准');
  b.dom.nodes = [BUY_BAR];
  b.timers.fire(placing[0]);
  assert.deepStrictEqual(m.vm.barStyle, { bottom: '172px' }, 'boost 条同样贴在购买栏上方');
  // 关闭 boost：停校准 + 落盘
  m.vm.dismiss('boost');
  assert.deepStrictEqual(b.timers.live('interval'), []);
  assert.deepStrictEqual(b.storage.ops.filter(([op]) => op === 'setItem').map(([, k, v]) => [k, v]), [['ob_dismissed_boost', '1']]);
  // 逼充条下线、后面没有别的浮条 → 校准必须停
  const m2 = mountOptions(t, loadOnboarding(api).comp);
  await settle();
  assert.strictEqual(m2.vm.urgeTurn, true);
  m2.vm.st = ST({ urge_recharge: false });
  await nextTick(); await settle();
  assert.strictEqual(m2.vm.urgeTurn, false);
  assert.strictEqual(m2.vm.boostTurn, false);
  assert.deepStrictEqual(b.timers.live('interval'), [], '屏上没有浮条时校准应停止');
  assert.deepStrictEqual([...m.warnings, ...m2.warnings], []);
});

// ═══════════ LOOP-K N01：提现链路下线后的余额页 / 邀请页 ═══════════

test('LOOP-K N01｜Balance.vue 只展示双池：不再请求 /member/balance，模板不再出现旧余额卡片', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const i18n = makeT('es-MX');
  const api = fakeApi((m, url) => (url === '/member/wallet' ? { code: 200, data: { balance: 55500, prize_cash: 66600, currency: 'MXN' } } : { code: 200, data: null }));
  const loaded = loadComponent('views/Balance.vue', { vue, '../utils/api': { default: api }, '../utils/money': { fmtMinor: (c) => String(c), setActiveCurrency() {} } });
  assert.ok(!loaded.source.includes('/member/balance'), '源码不应再请求 /member/balance');
  const out = await renderHtml(loaded, { t: i18n.t });
  assert.ok(!out.html.includes(i18n.text('balancePage.available_balance')), '渲染结果不应含旧余额卡片（balancePage.available_balance）：' + out.html.slice(0, 200));
  assert.ok(out.html.includes(i18n.text('mxpool.open_label')), '开盒余额卡片照常');
  assert.ok(out.html.includes(i18n.text('mxpool.retirable_label')), '可提现余额卡片照常');
  const m = mountOptions(t, loaded.comp);
  await settle();
  assert.deepStrictEqual(api.calls.map((c) => c.url), ['/member/wallet'], '挂载后只应请求 /member/wallet');
  assert.deepStrictEqual([...out.warnings, ...m.warnings], []);
});

test('LOOP-K N01｜BalanceIndex.vue：无提现按钮、不请求 /member/balance，渲染无旧余额与积分文案', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const i18n = makeT('es-MX');
  const api = fakeApi(() => ({ code: 200, data: { list: [] } }));
  const loaded = loadComponent('views/features/BalanceIndex.vue', { vue, 'vue-router': { useRouter: () => ({ push() {} }) }, '../../utils/api': { default: api } });
  assert.ok(!loaded.source.includes("api.get('/member/balance'"), '源码不应再请求 /member/balance（balance_records 除外）');
  assert.ok(!loaded.source.includes('goWithdraw'), '源码不应再有 goWithdraw');
  const out = await renderHtml(loaded, { t: i18n.t });
  assert.ok(!out.html.includes(i18n.text('balanceIndex.integral_label')), '渲染结果不应含 balanceIndex.integral_label');
  assert.ok(!out.html.includes(i18n.text('balanceIndex.withdraw')), '渲染结果不应含提现按钮文案');
  assert.ok(out.html.includes(i18n.text('balanceIndex.recharge')), '充值按钮保留');
  const m = mountOptions(t, loaded.comp);
  await settle();
  assert.ok(!api.calls.some((c) => c.url === '/member/balance'), '不应请求 /member/balance：' + JSON.stringify(api.calls.map((c) => c.url)));
  assert.deepStrictEqual([...out.warnings, ...m.warnings], []);
});

test('LOOP-K N01｜Invite.vue：明示佣金不可提现并加载明细，不再有提现按钮', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const i18n = makeT('es-MX');
  const api = fakeApi((m, url) => (url === '/member/commission_log'
    ? { code: 200, data: { total: 1, page: 1, limit: 20, list: [{ id: 1, base_amount: 100000, rate_bps: 3000, commission: 30000, currency: 'MXN', status: 'frozen', unfreeze_at: '2026-11-27T00:00:00Z', created_at: '2026-11-26 10:00:00' }] } }
    : { code: 200, data: { today_mx: 30000 } }));
  const loaded = loadComponent('views/Invite.vue', { vue, '../stores/user': { useUserStore: () => ({ userInfo: { invite_code: 'ABC123' } }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, vant: { showToast() {} }, '../utils/api': { default: api } });
  assert.ok(!loaded.source.includes("t('Invite.withdraw')"), '源码不应再引用 Invite.withdraw');
  assert.ok(!loaded.source.includes('/invite/withdraw'), '源码不应再有指向提现页的跳转');
  assert.ok(loaded.source.includes('commission_log'), '源码应加载佣金明细接口');
  const out = await renderHtml(loaded, { t: i18n.t, mxMoney: (c) => String(c) });
  assert.ok(out.html.includes(i18n.text('Invite.commission_note')), '渲染结果应含佣金说明：' + out.html.slice(0, 200));
  assert.ok(!out.html.includes(i18n.text('Invite.withdraw')), '渲染结果不应含提现按钮文案');
  const m = mountOptions(t, loaded.comp);
  await settle();
  assert.ok(api.calls.some((c) => c.url === '/member/commission_log'), '挂载后应请求 /member/commission_log：' + JSON.stringify(api.calls.map((c) => c.url)));
  assert.deepStrictEqual([...out.warnings, ...m.warnings], []);
});

// ═══════════ LOOP-K N02：签到入口改指本站活动、旧开盒页与旧购买栏移除 ═══════════

test('LOOP-K N02｜My.vue：每日签到入口解析为 /campaign/signin；路由表无 SignIn/OpenBox 记录，signIn 别名指向本站签到活动页', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const i18n = makeT('es-MX');
  const mounted = [];
  const store = { userInfo: { integral: 3 }, isLoggedIn: true, logout() {}, fetchProfile: async () => {} };
  const loaded = loadComponent('views/My.vue', {
    vue: vueWithMounted(mounted),
    'vue-router': { useRouter: () => ({ push() {} }) },
    '../stores/user': { useUserStore: () => store },
  });
  const out = await renderHtml(loaded, { t: i18n.t, router: { push() {} } });
  // 模板里的入口是 to="/campaign/signin"（van-cell 桩会把它当属性渲染出来）
  assert.ok(out.html.includes('/campaign/signin'), '渲染结果应含指向 /campaign/signin 的入口：' + out.html.slice(0, 400));
  assert.ok(!out.html.includes('"/signIn"') && !out.html.includes("'/signIn'"), '不应再指向 /signIn 路由');
  // 路由表：无 SignIn / OpenBox 的组件记录；signIn 别名目标为 /campaign/signin
  const guards = [];
  let routes = null;
  evalModule(read(path.join(H5SRC, 'router/index.js')), {
    'vue-router': { createRouter: (opts) => { routes = opts.routes; return { beforeEach: (fn) => guards.push(fn) }; }, createWebHashHistory: () => ({}) },
    './legacy': evalModule(read(path.join(H5SRC, 'router/legacy.js'))),
  }, {});
  const flat = [];
  (function walk(rs) { for (const r of rs) { flat.push(r); if (r.children) walk(r.children); } })(routes);
  assert.ok(!flat.some((r) => String(r.component || '').includes('SignIn') || String(r.component || '').includes('OpenBox')), '路由表不应再引用 SignIn.vue / OpenBox.vue');
  const alias = flat.find((r) => r.path === '/pages/my/signIn/index');
  assert.ok(alias && alias.redirect === '/campaign/signin', '/pages/my/signIn/index 别名应指向 /campaign/signin，实际 ' + (alias && alias.redirect));
  assert.ok(!flat.some((r) => r.name === 'openBox'), '路由表不应再有 openBox');
  assert.deepStrictEqual(out.warnings, []);
});

test('LOOP-K N02｜BoxDetail.vue：非 MX 盒子只有信息没有购买栏；setup 绑定里没有 handleBuy/buyCount/totalPrice', async (t) => {
  const b = installBrowser(t, { token: null });
  const i18n = makeT('es-MX');
  const api = fakeApi((m, url) => (String(url).includes('/fair/box/') ? { code: 404, msg: 'no' } : { code: 200, data: { id: 1, name: 'Caja vieja', price: 100, status: 1, stock: 5 } }));
  const loaded = loadComponent('views/BoxDetail.vue', {
    vue, 'vue-router': { useRoute: () => ({ params: { id: '1' } }), useRouter: () => ({ push() {} }) },
    'vue-i18n': { useI18n: () => ({ t: i18n.t }) },
    vant: { showToast() {}, showDialog: () => Promise.resolve() },
    '../stores/user': { useUserStore: () => ({ isLoggedIn: false, userInfo: {} }) },
    '../utils/api': { default: api },
    '../utils/labels': { levelLabel: (x) => String(x) },
    '../utils/money': { fmtMinor: (c) => String(c) },
  });
  assert.ok(!/handleBuy|buyCount|totalPrice|intentKey/.test(loaded.source), '源码不应再有旧轨购买脚本：handleBuy/buyCount/totalPrice/intentKey');
  const out = await renderHtml(loaded, { t: i18n.t });
  assert.ok(!out.html.includes('buy-bar'), '渲染结果不应含旧购买栏');
  assert.ok(!out.html.includes('CNY'), '渲染结果不应再出现 CNY 字样');
  assert.deepStrictEqual(out.warnings, []);
});


// ═══════════ LOOP-K N04：商店橱窗 / 奖品详情 / 订单页开盒记录 / 仓库页上游入口移除 ═══════════
// 模式：<script setup> 组件用 vueWithMounted 记录 onMounted，先 setup() 再手动触发加载，最后以 setup 绑定渲染模板。

test('LOOP-K N04｜Shop.vue：只渲染在盒奖品、参考价标注、无购买字样；msrp_mx=null 的奖品照常出现但不显示金额', async (t) => {
  const b = installBrowser(t, { token: null });
  const i18n = makeT('es-MX');
  const mounted = [];
  const api = fakeApi((m, url) => {
    if (url === '/goods/list') return { code: 200, data: { list: [{ id: 100, name: 'Premio 100', cover: '', msrp_mx: 20000 }, { id: 101, name: 'Premio 101', cover: '', msrp_mx: null }, { id: 1, name: 'Demo 1', cover: '', msrp_mx: 100 }] } };
    if (String(url).startsWith('/goods/boxes/')) {
      const id = Number(String(url).split('/').pop());
      return id === 100 || id === 101 ? { code: 200, data: { goods: { id }, boxes: [{ box_id: 8001 }] } } : { code: 404, msg: 'Premio no encontrado' };
    }
    return { code: 200, data: null };
  });
  const loaded = loadComponent('views/Shop.vue', { vue: vueWithMounted(mounted), 'vue-router': { useRouter: () => ({ push() {} }) }, '../utils/api': { default: api }, '../utils/debounce': { debounce: (fn) => fn } });
  const bindings = loaded.comp.setup({}, { expose() {} });
  assert.strictEqual(mounted.length, 1, 'onMounted 应登记加载函数');
  await mounted[0](); await settle();
  assert.deepStrictEqual(bindings.goodsList.value.map((g) => g.id), [100, 101], '橱窗只留在盒奖品（演示商品被反查 404 过滤）');
  const out = await renderHtml(loaded, { t: i18n.t, mxMoney: (c) => 'M' + c, setup: () => ({ ...bindings, goodsList: bindings.goodsList, loading: bindings.loading }) });
  assert.ok(out.html.includes('Premio 100') && out.html.includes('Premio 101'), '在盒奖品照常出现');
  assert.ok(!out.html.includes('Demo 1'), '演示商品不出现');
  assert.ok(out.html.includes(i18n.text('shopWindow.ref_price')), '含参考价标注');
  assert.ok(out.html.includes('M20000'), '有来源的奖品显示金额');
  assert.ok(!/M0\b|NaN/.test(out.html), 'msrp_mx=null 不显示 0/NaN');
  assert.ok(!out.html.includes(i18n.text('goodsDetails.buy_now')) && !out.html.includes(i18n.text('goodsDetails.add_to_cart')), '无购买/加购字样');
  assert.deepStrictEqual(out.warnings, []);
});

test('LOOP-K N04｜GoodsDetails.vue（游客）：请求全是公开接口，含参考价与去开盒入口', async (t) => {
  const b = installBrowser(t, { token: null });
  const i18n = makeT('es-MX');
  const mounted = [];
  const api = fakeApi((m, url) => {
    if (String(url).startsWith('/goods/detail/')) return { code: 200, data: { id: 100, name: 'Premio 100', cover: '', msrp_mx: 20000 } };
    if (String(url).startsWith('/goods/boxes/')) return { code: 200, data: { goods: { id: 100 }, boxes: [{ box_id: 8001, box_name: 'Caja A', odds_bps: 834, value_cents: 20000 }] } };
    return { code: 200, data: null };
  });
  const loaded = loadComponent('views/shop/GoodsDetails.vue', { vue: vueWithMounted(mounted), 'vue-router': { useRoute: () => ({ query: { id: '100' } }), useRouter: () => ({ push() {} }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, '../../utils/api': { default: api } });
  const bindings = loaded.comp.setup({}, { expose() {} });
  assert.strictEqual(mounted.length, 1);
  await mounted[0](); await settle();
  const urls = api.calls.map((c) => c.url);
  assert.ok(urls.every((u) => String(u).startsWith('/goods/')), '游客请求全是公开 /goods/* 接口（0 个需要登录的请求）：' + JSON.stringify(urls));
  const out = await renderHtml(loaded, { t: i18n.t, mxMoney: (c) => 'M' + c, setup: () => bindings });
  assert.ok(out.html.includes(i18n.text('shopWindow.ref_price')) && out.html.includes('M20000'), '含参考价与金额');
  assert.ok(out.html.includes('Caja A') && out.html.includes('8.34%'), '含所在盒子与概率百分比');
  assert.ok(out.html.includes(i18n.text('shopWindow.open_box')), '含去开盒入口');
  assert.ok(!out.html.includes(i18n.text('goodsDetails.buy_now')) && !out.html.includes(i18n.text('goodsDetails.stock_label')) && !out.html.includes(i18n.text('goodsDetails.sales_label')), '无购买/库存/销量');
  assert.deepStrictEqual(out.warnings, []);
});

test('LOOP-K N04｜Warehouse.vue：模板与脚本不再有上游入口（兑换积分/上游发货/保险柜/转赠）；确认收货保留', () => {
  const loaded = loadComponent('views/Warehouse.vue', { vue, 'vue-i18n': { useI18n: () => ({ t: (k) => k }) }, 'vue-router': { useRouter: () => ({ push() {} }) }, '../utils/api': { default: fakeApi() }, '../utils/originalApi': { default: fakeApi() }, '../utils/labels': { levelLabel: (x) => String(x) }, '../stores/user': { useUserStore: () => ({ isLoggedIn: true }) }, '../components/warehouse/RecycleDialog.vue': { default: {} }, '../components/warehouse/RedeemDialog.vue': { default: {} }, '../components/warehouse/ShipDialog.vue': { default: {} }, vant: { showToast() {}, showDialog() {} } });
  assert.ok(!/order\/prize_exchange|order\/apply_deliver|order\/prize_safe_box|order\/prize_give|pickOrder|loadAddresses|exchange_points|to_safe_box|transferTarget/.test(loaded.source), '源码不再有上游入口');
  assert.ok(loaded.source.includes('order/confirm_deliver'), '确认收货保留');
  assert.ok(loaded.source.includes('attachMxMeta') && loaded.source.includes('RecycleDialog'), 'MX 三键接线保留');
});

test('LOOP-K N04｜MyOrders.vue：请求 /fair/opens 且不再请求旧商城订单接口；渲染开盒记录且不含 server_seed', async (t) => {
  const b = installBrowser(t, { token: 'tok' });
  const i18n = makeT('es-MX');
  const mounted = [];
  const api = fakeApi(() => ({ code: 200, data: { total: 1, page: 1, limit: 20, list: [{ open_id: 'OP1', box_id: 8001, box_name: 'Caja A', created_at: '2026-11-26', goods_id: 100, goods_name: 'Premio 100', goods_image: '', goods_level: 'SR', value_cents: 20000, prize_id: 5, prize_status: 0, nonce: 1, ticket: 100, seed_hash: 'H1' }] } }));
  const loaded = loadComponent('views/MyOrders.vue', { vue: vueWithMounted(mounted), 'vue-router': { useRouter: () => ({ push() {} }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, '../utils/api': { default: api }, '../utils/money': { fmtMinor: (c) => 'M' + c } });
  const bindings = loaded.comp.setup({}, { expose() {} });
  assert.strictEqual(mounted.length, 1);
  await mounted[0](); await settle();
  const urls = api.calls.map((c) => c.url);
  assert.ok(urls.some((u) => String(u).startsWith('/fair/opens')), '应请求 /fair/opens：' + JSON.stringify(urls));
  assert.ok(!urls.some((u) => String(u).includes('get_goods_order') || String(u).includes('my_orders')), '不再请求旧商城订单接口');
  const out = await renderHtml(loaded, { t: i18n.t, setup: () => bindings });
  assert.ok(out.html.includes('Caja A') && out.html.includes('Premio 100'), '渲染开盒记录');
  assert.ok(!out.html.includes('server_seed'), '不含 server_seed');
  assert.deepStrictEqual(out.warnings, []);
});

test('LOOP-K N04｜Home.vue：全部按钮在页内展开（不再指向 /shop）；仍只有一个 onMounted', () => {
  const loaded = loadComponent('views/Home.vue', { vue: vueWithMounted([]), 'vue-router': { useRouter: () => ({ push() {} }) }, 'vue-i18n': { useI18n: () => ({ t: (k) => k }) }, '../utils/api': { default: fakeApi() }, '../components/home/MxBoxCard.vue': { default: {} }, '../components/home/ActivityBanner.vue': { default: {} }, '../components/home/DailyFreeTimer.vue': { default: {} }, '../components/home/TopWinners.vue': { default: {} } });
  assert.ok(!loaded.source.includes('to="/shop"'), '首页不再跳 /shop');
  assert.ok(loaded.source.includes('showAll'), '「全部」改为页内展开');
  const onMounteds = loaded.source.match(/onMounted\(/g) || [];
  assert.strictEqual(onMounteds.length, 1, 'Home.vue 仍只有一个 onMounted（followup:452 契约）');
});
