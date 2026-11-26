// LOOP-K N28：行为级测试——userFacingMsg 单元用例 + 真实组件挂载（弹窗用记录桩、语言包用真实 es-MX）。
// 写法参照 h5-followup-fixes.test.js 的 evalModule / mountOptions / renderHtml。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const H5SRC = path.join(H5, 'src');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfc = load('@vue/compiler-sfc');
const vue = load('vue');
const { renderToString } = load('vue/server-renderer');
const { createRenderer, h, ref: vueRef, nextTick } = load('@vue/runtime-core');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };
const settle = () => new Promise((r) => setImmediate(r));

// ───────── 语言包 ─────────
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(read(path.join(H5SRC, 'locales', name + '.json')).replace(/^\uFEFF/, ''));
function makeT(packName = 'es-MX') {
  const pack = loadPack(packName);
  const calls = [];
  const text = (key) => (typeof lookup(pack, key) === 'string' ? lookup(pack, key) : '<<missing:' + key + '>>');
  const t = (key, params) => { calls.push([key, params]); return params ? text(key).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : text(key); };
  return { t, text, calls, locale: packName };
}
let i18nGlobal = makeT('es-MX');

// ───────── 模块求值（同 h5-followup-fixes） ─────────
function walk(node, cb) {
  if (!node || typeof node !== 'object') return;
  cb(node);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb);
  }
}
function evalModule(code, stubs = {}, metaEnv = {}) {
  const babelParse = load('@babel/parser').parse;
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

// ───────── 记录型假浏览器环境（精简自 h5-followup-fixes） ─────────
function storageFake(initial) { const map = new Map(Object.entries(initial || {})); const ops = []; return { map, ops, getItem: (k) => { ops.push(['getItem', k]); return map.has(k) ? map.get(k) : null; }, setItem: (k, v) => { ops.push(['setItem', k, String(v)]); map.set(k, String(v)); }, removeItem: (k) => { ops.push(['removeItem', k]); map.delete(k); } }; }
const cleanups = new WeakMap();
function onTestEnd(t, fn) { let list = cleanups.get(t); if (!list) { list = []; cleanups.set(t, list); t.after(() => { for (const f of list.reverse()) f(); }); } list.push(fn); }
function installBrowser(t, { token = null, hash = '#/' } = {}) {
  const storage = storageFake(token ? { token } : {});
  const session = storageFake({});
  const saved = new Map();
  const fakes = { localStorage: storage, sessionStorage: session, window: { location: { hash, search: '' }, innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true } };
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  let restored = false;
  const restore = () => { if (restored) return; restored = true; for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
  if (t) onTestEnd(t, restore);
  return { storage, session, restore };
}

// ───────── 组件挂载 ─────────
const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
function mountOptions(t, options, hooks = {}) {
  const warnings = [];
  const inner = vueRef(null);
  const app = noopRenderer.createApp({ render: () => h({ ...options, render: () => null }, { ref: inner }) });
  app.config.warnHandler = (msg) => warnings.push('warn: ' + msg);
  app.config.errorHandler = (err, _i, info) => warnings.push('error in ' + info + ': ' + String(err && err.message || err));
  app.config.globalProperties.$route = { params: {}, query: {} };
  app.config.globalProperties.$router = { push() {}, go() {}, back() {} };
  app.config.globalProperties.$t = (k, p) => i18nGlobal.t(k, p);
  app.config.globalProperties.$toast = (m) => { hooks.toasts.push(String(m)); };
  app.mount({});
  let unmounted = false;
  const unmount = () => { if (!unmounted) { unmounted = true; app.unmount(); } };
  onTestEnd(t, unmount);
  return { get vm() { return inner.value; }, warnings, unmount };
}
function loadComponentAnyUnused(rel, stubs) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' SFC 解析失败：' + errors.map((e) => e.message).join('；'));
  const script = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  const mod = evalModule(script ? script.content : descriptor.script.content, stubs);
  return { rel, source, descriptor, bindings: script && script.bindings, mod, comp: mod.default };
}
function loadComponent(rel, stubs) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' SFC 解析失败：' + errors.map((e) => e.message).join('；'));
  const script = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  return { rel, source, descriptor, bindings: script && script.bindings, comp: evalModule(script ? script.content : descriptor.script.content, stubs).default };
}
async function renderHtml(loaded, { t: translate, stubComponents } = {}) {
  const warnings = [];
  const Comp = { ...loaded.comp };
  Comp.render = (() => {
    const r = sfc.compileTemplate({ source: loaded.descriptor.template.content, filename: loaded.rel, id: 'qa', compilerOptions: loaded.bindings ? { bindingMetadata: loaded.bindings } : {} });
    if (r.errors.length) throw new Error(loaded.rel + ' 模板编译失败：' + (r.errors[0].message || r.errors[0]));
    return evalModule(r.code, { vue }).render;
  })();
  const app = vue.createSSRApp(Comp);
  app.config.warnHandler = (msg) => warnings.push(msg);
  app.config.globalProperties.$t = translate;
  app.config.globalProperties.$route = { params: {}, query: {} };
  app.config.globalProperties.$router = { push() {}, go() {} };
  for (const tag of stubComponents || []) app.component(tag, { name: 'Stub_' + tag, inheritAttrs: false, setup(_, { attrs, slots }) { return () => h('x-' + tag, {}, slots.default ? slots.default() : []); } });
  const html = await renderToString(app);
  return { html, warnings };
}

/** 通用桩：money / labels / currency-store / vue-router / vue-i18n / vue（over 覆盖同名键） */
function commonStubs(over = {}) {
  const money = { fmtMinor: (c) => 'MX$' + (Number(c) / 100).toFixed(2), majorToMinor: (m) => Math.round(Number(m) * 100), getActiveCurrency: () => 'MXN' };
  const labels = { levelLabel: (x) => String(x), fulfillLabel: (x) => String(x) };
  const router = { push() {}, replace() {}, go() {}, back() {} };
  const route = { params: {}, query: {} };
  const i18nInst = { t: (k, p) => i18nGlobal.t(k, p), locale: 'es-MX' };
  return Object.assign({
    '../../utils/money': money, '../utils/money': money,
    '../../utils/labels': labels, '../utils/labels': labels,
    '../../utils/currency-store': { refreshCurrency: async () => {} }, '../utils/currency-store': { refreshCurrency: async () => {} },
    'vue-router': { useRouter: () => router, useRoute: () => route },
    'vue-i18n': { useI18n: () => i18nInst },
    'vue': vue,
  }, over);
}

// ═══════════ ① userFacingMsg 单元用例 ═══════════
function loadUfm() {
  const i18n = i18nGlobal;
  const toasts = [];
  const mod = evalModule(read(path.join(H5SRC, 'utils/api.js')), {
    axios: { default: { create: () => ({ interceptors: { request: { use() {} }, response: { use() {} } } }) } },
    vant: { showToast: (m) => toasts.push(m) },
    './i18n': { i18n: { global: { t: i18n.t } }, getLocale: () => i18n.locale },
  });
  return { userFacingMsg: mod.userFacingMsg, i18n, toasts };
}

test('N28 ① userFacingMsg：ERR_ 带说明 → 只留说明', () => {
  const { userFacingMsg } = loadUfm();
  assert.strictEqual(userFacingMsg('ERR_X: Saldo insuficiente.'), 'Saldo insuficiente.');
});
test('N28 ① userFacingMsg：裸码/中文/空/缺失 → 兜底键文案', () => {
  const { userFacingMsg, i18n } = loadUfm();
  const fb = i18n.text('common.network_error');
  assert.strictEqual(userFacingMsg('ERR_X'), fb);
  assert.strictEqual(userFacingMsg('中文'), fb);
  assert.strictEqual(userFacingMsg(''), fb);
  assert.strictEqual(userFacingMsg(undefined), fb);
});
test('N28 ① userFacingMsg：axios 英文内部文案 → 兜底键文案（N28 新规则）', () => {
  const { userFacingMsg, i18n } = loadUfm();
  const fb = i18n.text('common.network_error');
  assert.strictEqual(userFacingMsg('Network Error'), fb);
  assert.strictEqual(userFacingMsg('timeout of 10000ms exceeded'), fb);
  assert.strictEqual(userFacingMsg('Request failed with status code 500'), fb);
});
test('N28 ① userFacingMsg：普通西语原文 → 原样', () => {
  const { userFacingMsg } = loadUfm();
  assert.strictEqual(userFacingMsg('Saldo insuficiente.'), 'Saldo insuficiente.');
});

// ═══════════ ② 组件：桩返回技术码 → 弹兜底文案 ═══════════
function dialogStubs() {
  const toasts = [];
  const vantStub = {};
  for (const fn of ['showToast', 'showSuccessToast', 'showFailToast', 'showDialog', 'showConfirmDialog', 'notify']) vantStub[fn] = (m) => toasts.push({ fn, m });
  return { toasts, vantStub };
}

test('N28 ② RecycleDialog：ERR_PRIZE_LOCKED → 弹兜底文案而非码', async (t) => {
  const i18n = i18nGlobal;
  const { toasts, vantStub } = dialogStubs();
  const stubApi = { post: async () => ({ code: 409, msg: 'ERR_PRIZE_LOCKED' }), get: async () => ({ code: 200, data: null }) };
  installBrowser(t);
  const loaded = loadComponent('components/warehouse/RecycleDialog.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, vant: vantStub }));
  const vm = mountOptions(t, { ...loaded.comp, data: () => ({ ...loaded.comp.data(), prize: { prize_id: 1 }, loading: false }) }, { toasts }).vm;
  await vm.confirm();
  await settle();
  assert.ok(toasts.length >= 1, '应弹一次提示：' + JSON.stringify(toasts));
  const last = String(toasts[toasts.length - 1].m);
  assert.ok(!/ERR_/.test(last), '不得直弹技术码：' + last);
  assert.strictEqual(last, i18n.text('common.operation_fail'), '兜底键文案：' + last);
});

test('N28 ② RedeemDialog：ERR_ 带说明桩 → 弹码后说明', async (t) => {
  const { toasts, vantStub } = dialogStubs();
  const stubApi = { post: async () => ({ code: 503, msg: 'ERR_CODE_POOL_EMPTY: La poza de códigos se agotó; contacta al soporte para reabastecer' }), get: async () => ({ code: 200, data: null }) };
  installBrowser(t);
  const loaded = loadComponent('components/warehouse/RedeemDialog.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, vant: vantStub }));
  const vm = mountOptions(t, { ...loaded.comp, data: () => ({ ...loaded.comp.data(), prize: { prize_id: 1 }, loading: false }) }).vm;
  await vm.redeem();
  await settle();
  const msgs = toasts.map((x) => String(x.m));
  assert.ok(msgs.some((m) => m === 'La poza de códigos se agotó; contacta al soporte para reabastecer'), '应弹码后说明：' + JSON.stringify(msgs));
});

test('N28 ② ShipDialog：422 带西语说明的桩 → 弹说明', async (t) => {
  const { toasts, vantStub } = dialogStubs();
  const stubApi = { post: async () => ({ code: 422, msg: 'ERR_INSUFFICIENT_BALANCE: Saldo insuficiente. Recarga tu saldo.' }), get: async () => ({ code: 200, data: null }) };
  installBrowser(t);
  const loaded = loadComponent('components/warehouse/ShipDialog.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, '../../utils/originalApi': { default: { get: async () => ({ code: 200, data: null }) } }, vant: vantStub }));
  const vm = mountOptions(t, { ...loaded.comp, data: () => ({ ...loaded.comp.data(), prize: { prize_id: 1 }, addressId: 1, loading: false }) }).vm;
  await vm.ship();
  await settle();
  const msgs = toasts.map((x) => String(x.m));
  assert.ok(msgs.some((m) => m === 'Saldo insuficiente. Recarga tu saldo.'), '应弹西语说明：' + JSON.stringify(msgs));
});

test('N28 ② Cashout：ERR_ 桩 → 兜底文案', async (t) => {
  const i18n = i18nGlobal;
  const { toasts, vantStub } = dialogStubs();
  const stubApi = { post: async () => ({ code: 409, msg: 'ERR_PRIZE_LOCKED' }), get: async () => ({ code: 200, data: null }) };
  installBrowser(t, { token: 'tok' });
  const loaded = loadComponent('views/my/Cashout.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, '../stores/user': { useUserStore: () => ({ isLoggedIn: true }) }, vant: vantStub }));
  const vm = mountOptions(t, { ...loaded.comp, data: () => ({ ...loaded.comp.data(), loading: false, amount: '300', account: '002180000000000009', clabeName: 'Juan', quote: { min_mx: 20000 } }) }).vm;
  try { await vm.submit(); } catch (e) { /* 组件内部捕获 */ }
  await settle();
  const msgs = toasts.map((x) => String(x.m));
  assert.ok(msgs.some((m) => m === i18n.text('common.operation_fail')), '应弹兜底文案：' + JSON.stringify(msgs));
});

test('N28 ② FairOpen：ERR_ 桩 → 弹窗不为技术码', async (t) => {
  const { toasts, vantStub } = dialogStubs();
  const stubApi = { post: async () => ({ code: 409, msg: 'ERR_PRIZE_LOCKED' }), get: async () => ({ code: 200, data: null }) };
  installBrowser(t);
  const loaded = loadComponent('views/fair/FairOpen.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, '../stores/user': { useUserStore: () => ({ isLoggedIn: true }) }, vant: vantStub }));
  const vm = mountOptions(t, { ...loaded.comp, data: () => ({ ...loaded.comp.data(), againLoading: false, data: { box_id: 8001, results: [] } }) }).vm;
  try { await vm.openAgain(); } catch (e) { /* 组件内部捕获 */ }
  await settle();
  const msgs = toasts.map((x) => String(x.m));
  assert.ok(msgs.length >= 1, '应弹提示：' + JSON.stringify(msgs));
  for (const m of msgs) assert.ok(!/ERR_/.test(m), '弹窗不得为技术码：' + m);
});

// ═══════════ ③ Warehouse：originalApi 拒绝 → 不弹中文、不弹第二次 ═══════════
function warehouseLoad(originalApi, apiGet) {
  return loadComponent('views/Warehouse.vue', commonStubs({
    '../utils/api': { default: { get: apiGet, post: async () => ({ code: 200, data: null }), interceptors: { request: { use() {} }, response: { use() {} } } }, userFacingMsg: loadUfm().userFacingMsg },
    '../utils/originalApi': { default: originalApi },
    '../components/warehouse/RecycleDialog.vue': { default: { render: () => null } },
    '../components/warehouse/RedeemDialog.vue': { default: { render: () => null } },
    '../components/warehouse/ShipDialog.vue': { default: { render: () => null } },
    '../stores/user': { useUserStore: () => ({ isLoggedIn: true }) },
    vant: { showToast() {}, showDialog() {} },
  }));
}

test('N28 ③ originalApi 真实拦截器：业务拒绝的 Error 携带本地化文案与 handled 标记（Warehouse catch 的数据源）', async () => {
  const i18n = i18nGlobal;
  const toasts = [];
  // 真实 utils/originalApi.js：axios.create / vant.showToast / ./api 换桩；hooks 闭包记录拦截器
  const hooks = {};
  const mod = evalModule(read(path.join(H5SRC, 'utils/originalApi.js')), {
    axios: { default: { create: () => { const inst = { interceptors: { request: { use(fn) { hooks.request = fn; } }, response: { use(ok, err) { hooks.ok = ok; hooks.err = err; } } } }; return inst; } } },
    vant: { showToast: (m) => toasts.push(m) },
    './api': { userFacingMsg: loadUfm().userFacingMsg },
    './i18n': { i18n: { global: { t: i18n.t } }, getLocale: () => i18n.locale },
  });
  assert.ok(mod.default, 'originalApi 模块已求值');
  const ok = hooks.ok;
  assert.strictEqual(typeof ok, 'function', '响应拦截器 ok 已注册');
  // 业务拒绝（HTTP 200 + code 400 中文 msg 旧形态）
  await assert.rejects(() => ok({ status: 200, config: {}, data: { code: 400, msg: '订单不存在' } }), (e) => {
    assert.strictEqual(e.businessCode, 400);
    assert.ok(!/[一-鿿]/.test(e.message), 'Error 文案不得含中文：' + e.message);
    assert.strictEqual(e.handled, true, 'handled 标记：拦截器已提示过');
    return true;
  });
  assert.strictEqual(toasts.length, 1, '拦截器恰弹一次');
  assert.strictEqual(String(toasts[0]), i18n.text('common.operation_fail'), '拦截器弹本地化兜底');
  // 401 游客：静默（不弹、guest 标记）
  toasts.length = 0;
  await assert.rejects(() => ok({ status: 200, config: {}, data: { code: 401 } }), (e) => {
    assert.strictEqual(e.guest, true);
    assert.strictEqual(e.handled || e.guest, true);
    assert.strictEqual(String(e.message), '');
    return true;
  });
  assert.strictEqual(toasts.length, 0, '游客 401 拦截器不弹');
});

test('N28 ③ Warehouse 源码：catch 只在 !e.handled 时弹本地化兜底（行为测试的数据面）', () => {
  const src = read(path.join(H5SRC, 'views/Warehouse.vue'));
  assert.ok(src.includes("if (!e.handled) showToast(userFacingMsg(e.message, 'Warehouse.load_failed'))"), 'loadPrizes catch 的弹窗被 handled 守卫');
  assert.ok(src.includes("if (!e.handled) showToast(userFacingMsg(e.message, 'Warehouse.receipt_failed'))"), 'confirmReceipt catch 的弹窗被 handled 守卫');
});

// ═══════════ ④ Verify / BoxOdds：404 → 显示语言包「不存在」文案 ═══════════
test('N28 ④ Verify：404 桩 → $toast 弹码后说明（doVerify 真调）', async (t) => {
  const { toasts, vantStub } = dialogStubs();
  const stubApi = { get: async () => ({ code: 404, msg: 'ERR_NOT_FOUND: La caja no existe', data: null }), post: async () => ({ code: 200, data: null }) };
  installBrowser(t);
  const loaded = loadComponent('views/fair/Verify.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, vant: vantStub }));
  const vm = mountOptions(t, { ...loaded.comp }, { toasts }).vm;
  vm.openId = 'OID-404';
  await vm.doVerify();
  await settle();
  const msgs = toasts.map((x) => String(typeof x === 'object' && x !== null ? x.m : x));
  assert.ok(msgs.includes('La caja no existe'), '$toast 弹码后说明（已过 userFacingMsg）：' + JSON.stringify(msgs));
  assert.ok(!msgs.some((m) => /[\u4e00-\u9fff]/.test(m)), '不得有中文');
});

test('N28 ④ BoxOdds：404 桩 → this.error 为经 userFacingMsg 的可读西语（mounted 真请求）', async (t) => {
  const stubApi = { get: async () => ({ code: 404, msg: 'ERR_NOT_FOUND: La caja no existe', data: null }) };
  installBrowser(t);
  const loaded = loadComponent('views/fair/BoxOdds.vue', commonStubs({ '../../utils/api': { default: stubApi, userFacingMsg: loadUfm().userFacingMsg }, vant: { showToast() {} } }));
  const vm = mountOptions(t, loaded.comp).vm;
  await settle();
  assert.strictEqual(vm.error, 'La caja no existe', 'error 为码后西语说明（userFacingMsg 契约）：' + vm.error);
  assert.ok(!/[\u4e00-\u9fff]/.test(vm.error), '不得有中文');
});

// ═══════════ ⑤ Login：showToast 实参永不为原始 msg ═══════════
test('N28 ⑤ Login：smsErrMsg 把 LOGIN_ERR 收录的码映射为语言包文案（发码失败路径的真实映射函数）', () => {
  const src = read(path.join(H5SRC, 'views/Login.vue'));
  // ⑤-a 静态：发码/短信登录失败路径不再直弹原始 msg
  assert.ok(!/showToast\(r\.msg\)/.test(src), '不得 showToast(r.msg)');
  assert.ok(/showToast\(smsErrMsg\(r\.msg\)\)/.test(src), '经 smsErrMsg 映射');
  // ⑤-b 行为：抽出 LOGIN_ERR 与 smsErrMsg 求值（stub t 与 userFacingMsg），用真实映射表
  const i0 = src.indexOf('const LOGIN_ERR = {');
  const i1 = src.indexOf('\n}', i0);
  assert.ok(i0 >= 0 && i1 > i0, 'LOGIN_ERR 表存在');
  const tableSrc = src.slice(i0, i1 + 2).replace('const LOGIN_ERR = ', 'return ');
  const f0 = src.indexOf('const smsErrMsg = (msg) => {');
  const f1 = src.indexOf('\n}', f0);
  assert.ok(f0 >= 0 && f1 > f0, 'smsErrMsg 函数存在');
  const fnSrc = src.slice(f0, f1 + 2);
  const i18n = i18nGlobal;
  const ufm = loadUfm().userFacingMsg;
  const LOGIN_ERR = new Function(tableSrc)();
  const smsErrMsg = new Function('LOGIN_ERR', 't', 'userFacingMsg', fnSrc.replace('const smsErrMsg = (msg) => {', 'return (msg) => {'))(LOGIN_ERR, i18n.t, ufm);
  const mapped = smsErrMsg('ERR_SMS_DAILY_LIMIT');
  assert.strictEqual(mapped, i18n.text('login.sms_daily_limit'), '收录码映射语言包文案：' + mapped);
  const fallback = smsErrMsg('ERR_UNKNOWN_X');
  assert.ok(!/^ERR_/.test(fallback) && !/[\u4e00-\u9fff]/.test(fallback), '未收录码走 userFacingMsg 兜底：' + fallback);
});
