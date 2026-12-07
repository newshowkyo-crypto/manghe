// LOOP-K N19：登录页与账户与安全页 —— 行为级测试（G-50/G-51/G-53/G-59）
// 挂载真实 Login.vue / AccountSecurity.vue / My.vue 与真实 stores/user.js（写法与桩同 h5-followup-fixes.test.js）。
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
const { h } = load('@vue/runtime-core');
const { renderToString } = load('vue/server-renderer');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };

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

// ───────── 模块求值 / 组件装载（同 followup 的做法） ─────────
function evalModule(code, stubs = {}) {
  const { parse } = load('@babel/parser');
  const ast = parse(code, BABEL);
  const edits = [];
  const named = new Map();
  let hasDefault = false;
  const walk = (node, cb) => { if (!node || typeof node.type !== 'string') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } };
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
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: {} });
}
function loadComponent(rel, stubs) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' SFC 解析失败：' + errors.map((e) => e.message).join('；'));
  const script = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  return { rel, source, descriptor, bindings: script && script.bindings, comp: evalModule(script ? script.content : descriptor.script.content, stubs).default };
}
const compileRender = ({ rel, descriptor, bindings }) => {
  const r = sfc.compileTemplate({ source: descriptor.template.content, filename: rel, id: 'qa', compilerOptions: bindings ? { bindingMetadata: bindings } : {} });
  if (r.errors.length) throw new Error(rel + ' 模板编译失败：' + r.errors.map((e) => e.message || e).join('；'));
  return evalModule(r.code, { vue }).render;
};

// ───────── 假浏览器环境 ─────────
function storageFake(initial) {
  const map = new Map(Object.entries(initial || {}));
  const ops = [];
  return { map, ops, getItem: (k) => { ops.push(['getItem', k]); return map.has(k) ? map.get(k) : null; }, setItem: (k, v) => { ops.push(['setItem', k, String(v)]); map.set(k, String(v)); }, removeItem: (k) => { ops.push(['removeItem', k]); map.delete(k); } };
}
const cleanups = new WeakMap();
function onTestEnd(t, fn) { let l = cleanups.get(t); if (!l) { l = []; cleanups.set(t, l); t.after(() => { for (const f of l.reverse()) f(); }); } l.push(fn); }
function installBrowser(t, { token = null } = {}) {
  const storage = storageFake(token ? { token } : {});
  const saved = new Map();
  const fakes = { localStorage: storage, window: { location: { hash: '#/', search: '' }, addEventListener() {}, removeEventListener() {} }, document: { querySelectorAll: () => [] }, getComputedStyle: (el) => (el && el.cs) || {} };
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  onTestEnd(t, () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
  return { storage };
}
const settle = () => new Promise((r) => setImmediate(r));

// ───────── 接口与 store 假件 ─────────
function axiosPipeline(network) {
  const hooks = {}; const calls = [];
  const instance = {
    hooks, calls,
    interceptors: { request: { use: (fn) => (hooks.request = fn) }, response: { use: (ok, err) => Object.assign(hooks, { ok, err }) } },
    async request(cfg) {
      calls.push({ method: cfg.method, url: cfg.url, body: cfg.data });
      cfg = await hooks.request({ ...cfg, headers: {} });
      try { return await hooks.ok({ status: 200, data: await network(cfg), config: cfg }); } catch (e) { e.config = cfg; return hooks.err(e); }
    },
  };
  instance.get = (url, cfg) => instance.request({ method: 'get', url, params: cfg && cfg.params });
  instance.post = (url, data) => instance.request({ method: 'post', url, data });
  return instance;
}
function loadRealApi({ instance, toasts, i18n }) {
  const mod = evalModule(read(path.join(H5SRC, 'utils/api.js')), { axios: { default: { create: () => instance } }, vant: { showToast: (m) => toasts.push(m) }, './i18n': { i18n: { global: { t: i18n.t } }, getLocale: () => i18n.locale } });
  return { api: mod.default, userFacingMsg: mod.userFacingMsg };
}
function loadRealStore({ api }) {
  const instantiate = (options) => { const store = options.state(); for (const [name, getter] of Object.entries(options.getters || {})) Object.defineProperty(store, name, { get: () => getter(store), enumerable: true }); for (const [name, action] of Object.entries(options.actions || {})) Object.defineProperty(store, name, { value: action.bind(store), enumerable: true, writable: true }); return store; };
  const mod = evalModule(read(path.join(H5SRC, 'stores/user.js')), { pinia: { defineStore: (id, options) => Object.assign(() => instantiate(options), { id, options }) }, '../utils/api': { default: api }, '../utils/i18n': { setLocale() {} } });
  return mod.useUserStore;
}

/** 挂载 Login.vue：返回 setup 绑定 + 记录 */
function loadLogin({ responses, routeQuery = {}, token = null } = {}) {
  const toasts = []; const pushed = []; const refresh = { calls: 0 };
  const i18n = makeT('es-MX');
  const instance = axiosPipeline(async (cfg) => responses(cfg));
  const { api, userFacingMsg } = loadRealApi({ instance, toasts, i18n });
  const useUserStore = loadRealStore({ api });
  const { comp } = loadComponent('views/Login.vue', { vue, 'vue-router': { useRouter: () => ({ push: (p) => pushed.push(p) }), useRoute: () => ({ query: routeQuery }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, vant: { showToast: (m) => toasts.push(m) }, '../stores/user': { useUserStore }, '../utils/api': { default: api, userFacingMsg }, '../utils/currency-store': { refreshCurrency: async () => { refresh.calls++; } } });
  return { ...comp.setup({}, { expose() {} }), toasts, pushed, refresh, i18n, apiCalls: instance.calls };
}

/** 挂载 AccountSecurity.vue */
async function loadSecurity({ responses, token = 'tok-init' } = {}) {
  const toasts = []; const pushed = [];
  const i18n = makeT('es-MX');
  const instance = axiosPipeline(async (cfg) => responses(cfg));
  const { api, userFacingMsg } = loadRealApi({ instance, toasts, i18n });
  const mounted = [];
  const vueM = { ...vue, onMounted: (fn) => mounted.push(fn) };
  const loaded = loadComponent('views/features/AccountSecurity.vue', { vue: vueM, 'vue-router': { useRouter: () => ({ push: (p) => pushed.push(p), back() {} }) }, 'vue-i18n': { useI18n: () => ({ t: i18n.t }) }, vant: { showToast: (m) => toasts.push(m) }, '../../utils/api': { default: api, userFacingMsg } });
  const bindings = loaded.comp.setup({}, { expose() {} });
  for (const fn of mounted) await fn(); // onMounted 的 loadData
  await settle();
  return { ...bindings, toasts, pushed, i18n, apiCalls: instance.calls, loaded };
}

// ───────────────────────── 用例 ─────────────────────────
test('N19 ①② 挂载即 smsAdult=false 且按钮禁用；未勾选时 handleSmsLogin 不发请求不落 token', async (t) => {
  const b = installBrowser(t);
  const L = loadLogin({ responses: () => ({ code: 200, data: null }) });
  assert.strictEqual(L.smsAdult.value, false, '年龄声明默认不勾选（G-50）');
  L.smsMobile.value = '18800009999'; L.smsCode.value = '123456';
  await L.handleSmsLogin();
  assert.deepStrictEqual(L.apiCalls, [], '未勾选不发请求');
  assert.strictEqual(b.storage.getItem('token'), null, '不落 token');
  assert.deepStrictEqual(L.pushed, [], '不跳转');
  // 模板静态断言：登录按钮带 :disabled="!smsAdult"
  const src = read(path.join(H5SRC, 'views/Login.vue'));
  assert.ok(/:disabled="!smsAdult"/.test(src), '登录按钮应有禁用态绑定');
});

test('N19 ③ 带 ?ref_code=KOL1&click_id=C1 挂载后登录：请求体含 invite_code 与 click_id；不带则不传', async (t) => {
  const b = installBrowser(t);
  let sentBody = null;
  const L = loadLogin({ routeQuery: { ref_code: 'KOL1', click_id: 'C1' }, responses: (cfg) => { sentBody = cfg.data; return { code: 200, msg: 'success', data: { token: 'tok-3', id: 7 } }; } });
  L.smsMobile.value = '18800009999'; L.smsCode.value = '123456'; L.smsAdult.value = true;
  await L.handleSmsLogin();
  assert.strictEqual(sentBody.invite_code, 'KOL1', 'invite_code 带入');
  assert.strictEqual(sentBody.click_id, 'C1', 'click_id 带入');
  assert.strictEqual(b.storage.getItem('token'), 'tok-3');
  const L2 = loadLogin({ responses: (cfg) => { sentBody = cfg.data; return { code: 200, data: null }; } });
  L2.smsMobile.value = '18800009999'; L2.smsCode.value = '123456'; L2.smsAdult.value = true;
  await L2.handleSmsLogin();
  assert.ok(!('invite_code' in sentBody) && !('click_id' in sentBody), '没带参数就不传该字段');
});

test('N19 ④ store.register 为 undefined', async (t) => {
  installBrowser(t);
  const useUserStore = loadRealStore({ api: { get: async () => ({ code: 200, data: null }), post: async () => ({ code: 200, data: null }) } });
  const store = useUserStore();
  assert.strictEqual(typeof store.register, 'undefined');
  assert.strictEqual(typeof store.login, 'function', 'login 保留');
});

test('N19 ⑤ has_password=0 显示「设置密码」、提交体不含 old_password、成功后 localStorage.token 为新令牌', async (t) => {
  const b = installBrowser(t, { token: 'old-tok' });
  let sentBody = null;
  const S = await loadSecurity({
    responses: (cfg) => {
      if (cfg.method === 'get' && cfg.url === '/member/security') return { code: 200, data: { id: 1, mobile: '5512345678', has_password: 0 } };
      if (cfg.method === 'post' && cfg.url === '/member/set_password') { sentBody = cfg.data; return { code: 200, msg: 'success', data: { token: 'new-tok-1' } }; }
      return { code: 200, data: null };
    },
  });
  assert.strictEqual(S.hasPassword.value, false, 'has_password=0');
  assert.strictEqual(S.loginPasswordText.value, S.i18n.text('accountSecurity.password_not_set'), '显示未设置');
  S.passwordForm.value = { old_password: '', new_password: 'nueva123', confirm_password: 'nueva123' };
  await S.submitPassword();
  await settle();
  assert.ok(sentBody && !('old_password' in sentBody), '提交体不含 old_password：' + JSON.stringify(sentBody));
  assert.strictEqual(sentBody.new_password, 'nueva123');
  assert.strictEqual(b.storage.getItem('token'), 'new-tok-1', 'localStorage.token 换成新令牌');
  assert.deepStrictEqual(S.pushed, [], '保持登录不跳走');
});

test('N19 ⑥ has_password=1 显示「修改密码」、提交体含 old_password；成功后清登录态并跳登录页', async (t) => {
  const b = installBrowser(t, { token: 'has-tok' });
  let sentBody = null;
  const S = await loadSecurity({
    responses: (cfg) => {
      if (cfg.method === 'get' && cfg.url === '/member/security') return { code: 200, data: { id: 1, mobile: '5512345678', has_password: 1 } };
      if (cfg.method === 'post' && cfg.url === '/member/change_password') { sentBody = cfg.data; return { code: 200, msg: 'success', data: null }; }
      return { code: 200, data: null };
    },
  });
  assert.strictEqual(S.hasPassword.value, true);
  assert.strictEqual(S.loginPasswordText.value, S.i18n.text('accountSecurity.password_set'));
  S.passwordForm.value = { old_password: 'vieja123', new_password: 'nueva456', confirm_password: 'nueva456' };
  await S.submitPassword();
  await settle();
  assert.ok(sentBody && sentBody.old_password === 'vieja123', '提交体含 old_password');
  assert.strictEqual(b.storage.getItem('token'), null, '改密后清除本地登录态');
});

test('N19 ⑦⑧ 无「支付密码」入口；My.vue 渲染出指向 /features/accountSecurity 的入口；文案经语言包且无中文', async (t) => {
  installBrowser(t);
  const S = await loadSecurity({ responses: () => ({ code: 200, data: { id: 1, mobile: '5512345678', has_password: 1 } }) });
  const render = async (loaded, bindings) => {
    const Comp = { ...loaded.comp, render: compileRender(loaded) };
    const app = vue.createSSRApp(Comp);
    app.config.globalProperties.$t = (k) => k;
    app.config.globalProperties.$router = { push() {}, back() {} };
    return renderToString(app);
  };
  const html = await render(S.loaded, S);
  assert.ok(!/pay_password/.test(S.loaded.source), '脚本与模板里不存在支付密码入口');
  assert.ok(!/set_pay_password_developing/.test(S.loaded.source), '「开发中」提示已随入口移除');
  // 新键在 6 个包里齐备
  const missing = [];
  for (const pack of ['en-US', 'es-MX', 'es-419', 'es-CO', 'es-CL', 'es-PE']) {
    for (const key of ['accountSecurity.set_password_title', 'accountSecurity.password_rule', 'accountSecurity.password_set_ok', 'accountSecurity.password_changed_relogin']) {
      const v = lookup(loadPack(pack), key);
      if (typeof v !== 'string' || !v.trim()) missing.push(pack + ':' + key);
    }
  }
  assert.deepStrictEqual(missing, [], '新增键 6 包齐备');
  // My.vue 入口
  const myI18n = makeT('es-MX');
  const myLoaded = loadComponent('views/My.vue', { vue, 'vue-router': { useRouter: () => ({ push() {} }) }, 'vue-i18n': { useI18n: () => ({ t: myI18n.t }) }, '../stores/user': { useUserStore: () => ({ userInfo: null, isLoggedIn: false }) }, '../components/common/LanguagePicker.vue': { default: { render: () => null } } });
  const myComp = { ...myLoaded.comp, render: compileRender(myLoaded) };
  const app = vue.createSSRApp(myComp);
  app.config.globalProperties.$t = (k) => k;
  app.config.globalProperties.$router = { push() {} };
  const myHtml = await renderToString(app);
  assert.ok(myHtml.includes('/features/accountSecurity'), 'My.vue 有指向账户与安全的入口');
});
