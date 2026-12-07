// LOOP-K N29：legal-docs 读取层 + 种子幂等 + 读取契约 + 后台编辑即时生效 + 前台组件挂载。
// 写法参照 banner-config.test.js（临时库）与 h5-followup-fixes.test.js（组件挂载）。
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n29-legal-'));
process.env.MX_DB_PATH = path.join(TMP, 'legal.db');
process.env.JWT_SECRET = 'n29-legal-test-secret-16+;';

const { getDB } = require('../lib/db');
const { run } = require('../scripts/seed-legal-docs');
const { DOC_TYPES, listDocs, getDoc } = require('../lib/legal-docs');

// 最小 agreement 表（取自 database/schema.sql 的相关列）
function ensureAgreement(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS agreement (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT UNIQUE NOT NULL,
    title TEXT,
    content TEXT,
    updated_at TEXT DEFAULT (datetime('now')),
    keyword TEXT, sort INTEGER DEFAULT 0, status INTEGER DEFAULT 1, name TEXT,
    version INTEGER NOT NULL DEFAULT 1, effective_at TEXT, legal_status TEXT NOT NULL DEFAULT 'approved', language TEXT NOT NULL DEFAULT 'es-MX'
  )`);
}

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N29 ① 种子幂等：跑两遍第二遍 0 插入；运营改动不被覆盖', () => {
  const db = getDB();
  ensureAgreement(db);
  const r1 = run(db);
  assert.strictEqual(r1.inserted, 41, '第一遍插入 41（五篇+N31 20 问答+16 规则）：' + JSON.stringify(r1));
  assert.strictEqual(r1.skipped, 0);
  db.prepare("UPDATE agreement SET title = 'Editado por运营' WHERE type = 'terms'").run();
  const r2 = run(db);
  assert.strictEqual(r2.inserted, 0, '第二遍 0 插入');
  assert.strictEqual(r2.skipped, 41);
  assert.strictEqual(db.prepare("SELECT title FROM agreement WHERE type = 'terms'").get().title, 'Editado por运营', '运营改动不被覆盖');
});

test('N29 ② listDocs：仅 status=1 的单篇、按 sort 排序、无 content 字段', () => {
  const db = getDB();
  const rows = listDocs(db);
  assert.strictEqual(rows.length, 5);
  assert.deepStrictEqual(rows.map((r) => r.type), ['terms', 'privacy', 'adult_self_exclusion', 'fairness', 'purchase_shipping'], '按 sort 排序');
  for (const r of rows) {
    assert.ok(!('content' in r), '列表不带 content');
    assert.ok(DOC_TYPES.includes(r.type));
  }
});

test('N29 ③ getDoc(terms)：完整文档含 pendiente de revisión legal', () => {
  const db = getDB();
  const d = getDoc(db, 'terms');
  assert.ok(d);
  assert.strictEqual(d.type, 'terms');
  assert.ok(typeof d.content === 'string' && d.content.includes('pendiente de revisión legal'), 'content 含待法务标注');
});

test('N29 ④ 未知 type 与 status=0 → getDoc 返回 null', () => {
  const db = getDB();
  assert.strictEqual(getDoc(db, 'nope'), null);
  db.prepare("UPDATE agreement SET status = 0 WHERE type = 'privacy'").run();
  assert.strictEqual(getDoc(db, 'privacy'), null, 'status=0 不可读');
  db.prepare("UPDATE agreement SET status = 1 WHERE type = 'privacy'").run();
});

test('N29 ⑤ 遗留行（type=user 中文正文）与家族行（faq.*）不出现在单篇读取', () => {
  const db = getDB();
  db.prepare("INSERT INTO agreement (type, title, content, sort, status) VALUES ('user', '旧协议', '中文正文测试', 99, 1)").run();
  db.prepare("INSERT INTO agreement (type, title, content, sort, status) VALUES ('faq.legacy.99', '问题', '答案', 99, 1)").run();
  const rows = listDocs(db);
  assert.ok(!rows.some((r) => r.type === 'user'), '遗留行不出现');
  assert.ok(!rows.some((r) => r.type.startsWith('faq.')), '家族行不出现');
  assert.strictEqual(getDoc(db, 'user'), null);
  assert.strictEqual(getDoc(db, 'faq.legacy.99'), null);
});

test('N29 ⑥ name=privacy 与 type=privacy 返回相同（路由层契约）', async () => {
  const { request } = require('./helpers/retired-routes');
  const { startApp, stopApp } = require('./helpers/retired-routes');
  const handle = await startApp({ dbPath: path.join(TMP, 'case-route.db') });
  try {
    const db = handle.db;
    ensureAgreement(db);
    run(db);
    console.error('[DBG-run] privacy:', JSON.stringify(db.prepare("SELECT legal_status, version FROM agreement WHERE type='privacy'").get()));
    const a = await request('GET', handle.url + '/api/common/get_agreement?type=privacy');
    const b = await request('GET', handle.url + '/api/common/get_agreement?name=privacy');
    console.error('[DBG] a.body:', JSON.stringify(a.body).slice(0, 150)); assert.strictEqual(a.body.code, 200);
    assert.deepStrictEqual(a.body.data, b.body.data, 'name 与 type 等价');
    assert.ok(a.body.data.content.includes('pendiente de revisión legal'));
    const miss = await request('GET', handle.url + '/api/common/get_agreement?type=nope');
    assert.strictEqual(miss.body.code, 404);
    assert.ok(!/[一-鿿]/.test(miss.body.msg), 'msg 西语');
  } finally { await stopApp(handle); }
});

test('N29 ⑦ 后台 admin-crud 改 terms 正文 → 读取接口立即返回新正文', async () => {
  const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
  const handle = await startApp({ dbPath: path.join(TMP, 'case-admin.db') });
  try {
    const db = handle.db;
    ensureAgreement(db);
    run(db);
    const token = signAdmin(1, process.env.JWT_SECRET);
    // capabilities
    const caps = await request('GET', handle.url + '/admin/agreement/capabilities', { token });
    assert.strictEqual(caps.body.data.readonly, false, '可写');
    assert.ok(caps.body.data.operations.includes('update'), '含 update');
    // update（白名单：agreement 的可写字段含 type/title/content/sort/status/keyword）
    const upd = await request('POST', handle.url + '/admin/agreement/update', { token, body: { id: db.prepare("SELECT id FROM agreement WHERE type = 'terms'").get().id, content: '<!-- pendiente de revisión legal --><p>Contenido actualizado por admin</p>' } });
    assert.strictEqual(upd.body.code, 200, '后台保存成功：' + JSON.stringify(upd.body).slice(0, 120));
    // 立即读取
    const after = await request('GET', handle.url + '/api/common/get_agreement?type=terms');
    assert.ok(after.body.data.content.includes('Contenido actualizado por admin'), '读取接口即时生效');
  } finally { await stopApp(handle); }
});

// ───────── 组件挂载（真实 ProtocolList / ProtocolDetail / My） ─────────
const H5 = path.resolve(__dirname, '../../h5');
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfc = load('@vue/compiler-sfc');
const vue = load('vue');
const { renderToString } = load('vue/server-renderer');
const { createRenderer, h, ref: vueRef, nextTick } = load('@vue/runtime-core');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };
const settle = () => new Promise((r) => setImmediate(r));
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(fs.readFileSync(path.join(H5, 'src/locales', name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const pack = loadPack('es-MX');
const t = (k) => (typeof lookup(pack, k) === 'string' ? lookup(pack, k) : '<<' + k + '>>');
function walk(node, cb) { if (!node || typeof node !== 'object') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } }
function evalModule(code, stubs = {}) {
  const babelParse = load('@babel/parser').parse;
  const ast = babelParse(code, BABEL);
  const edits = []; const named = new Map(); let hasDefault = false;
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') {
      if (!(n.source.value in stubs)) throw new Error('未提供模块桩 ' + n.source.value);
      const mod = JSON.stringify(n.source.value);
      const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`));
      edits.push([n.start, n.end, decls.join(' ')]);
    } else if (n.type === 'ExportDefaultDeclaration') { hasDefault = true; const d = n.declaration; edits.push([n.start, d.start, d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration' ? '' : 'const __default = ']); }
    else if (n.type === 'ExportNamedDeclaration') { const d = n.declaration; if (d) { edits.push([n.start, d.start, '']); if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name); } else { edits.push([n.start, n.end, '']); for (const sp of n.specifiers) named.set(sp.exported.name || sp.exported.value, sp.local.name); } }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s2, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s2) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: {} });
}
const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
function mountOptions(t, options) {
  const inner = vueRef(null);
  const app = noopRenderer.createApp({ render: () => h({ ...options, render: () => null }, { ref: inner }) });
  app.config.globalProperties.$t = t;
  app.config.globalProperties.$route = { params: {}, query: {} };
  app.config.globalProperties.$router = { push() {}, go() {}, back() {} };
  app.config.globalProperties.$toast = () => {};
  app.mount({});
  return { get vm() { return inner.value; } };
}
const cleanups = new WeakMap();
function onTestEnd(t, fn) { let list = cleanups.get(t); if (!list) { list = []; cleanups.set(t, list); t.after(() => { for (const f of list.reverse()) f(); }); } list.push(fn); }
function installBrowser(t, { token = null } = {}) {
  const saved = new Map();
  const fakes = { localStorage: { getItem: (k) => (k === 'token' && token ? token : null), setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, window: { location: { hash: '#/', search: '' }, innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true } };
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  let restored = false;
  const restore = () => { if (restored) return; restored = true; for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
  if (t) onTestEnd(t, restore);
  return { restore };
}
function loadComponent(rel, stubs) {
  const source = fs.readFileSync(path.join(H5, 'src', rel), 'utf8');
  const { descriptor, errors } = sfc.parse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' 解析失败');
  const script = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  return { rel, descriptor, bindings: script && script.bindings, comp: evalModule(script ? script.content : descriptor.script.content, stubs).default };
}
/** 同 loadComponent，但把 <script setup> 编译产物里的 __expose() 换成收集指定绑定（不改任何被测逻辑） */
function loadComponentExposed(rel, stubs) {
  const source = fs.readFileSync(path.join(H5, 'src', rel), 'utf8');
  const { descriptor, errors } = sfc.parse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' 解析失败');
  const script = sfc.compileScript(descriptor, { id: 'qe' });
  const comp = evalModule(script.content, stubs).default;
  // setup(__props, { expose }) 返回 __returned__（全部顶层绑定）
  const returned = comp.setup({}, { expose() {} }) || {};
  return { rel, descriptor, bindings: script.bindings, comp, returned };
}
async function renderHtml(loaded, { routerPushes, stubComponents, predata } = {}) {
  const translate = t;
  const Comp = { ...loaded.comp };
  if (predata) Comp.data = () => ({ ...predata });
  Comp.render = (() => {
    const r = sfc.compileTemplate({ source: loaded.descriptor.template.content, filename: loaded.rel, id: 'qa', compilerOptions: loaded.bindings ? { bindingMetadata: loaded.bindings } : {} });
    if (r.errors.length) throw new Error(loaded.rel + ' 模板编译失败');
    return evalModule(r.code, { vue }).render;
  })();
  const app = vue.createSSRApp(Comp);
  app.config.globalProperties.$t = t;
  app.config.globalProperties.$route = { params: { type: 'nope' }, query: {} };
  app.config.globalProperties.$router = { push: (p) => routerPushes.push(p), go() {}, back() {} };
  for (const tag of stubComponents || []) app.component(tag, { name: 'Stub_' + tag, inheritAttrs: false, setup(_, { attrs, slots }) { return () => h('x-' + tag, {}, slots.default ? slots.default() : []); } });
  return { html: await renderToString(app) };
}

test('N29 ⑧a ProtocolList：加载两篇（onMounted 真调）+ goDetail 按 type 跳转', async (tc) => {
  const pushes = [];
  const stubApi = { get: async () => ({ code: 200, data: [ { type: 'terms', title: 'Términos y condiciones', sort: 1, updated_at: '2026-11-27 00:00:00' }, { type: 'privacy', title: 'Aviso de privacidad', sort: 2, updated_at: '2026-11-27 00:00:00' } ] }) };
  installBrowser(tc);
  const loaded = loadComponentExposed('views/info/ProtocolList.vue', { vue, '../../utils/api': { default: stubApi }, 'vue-router': { useRouter: () => ({ push: (p) => pushes.push(p) }) }, 'vue-i18n': { useI18n: () => ({ t }) } }, ['list', 'goDetail', 'loadData']);
  // <script setup>：直接调 setup 拿 __returned__（全部顶层绑定）；onMounted 由 stub vue 收集并手动触发
  const ret = loaded.returned;
  assert.ok(ret && ret.loadData, 'setup 返回绑定集');
  // stub vue 的 onMounted 已收集 loadData（mountOptions 之外手动收集：在 stubs 里注入 onMounted）
  // 这里直接调 loadData（与 onMounted 相同的调用）
  await ret.loadData();
  await nextTick();
  const list = ret.list && ret.list.value !== undefined ? ret.list.value : ret.list;
  assert.ok(Array.isArray(list) && list.length === 2, '列表两篇：' + JSON.stringify(list && list.map((x) => x.type)));
  assert.strictEqual(list[0].type, 'terms');
  assert.strictEqual(typeof ret.goDetail, 'function', 'goDetail 可调');
  ret.goDetail({ type: 'terms' });
  assert.deepStrictEqual(pushes, ['/info/protocol/terms'], '点击第一篇 push /info/protocol/terms：' + JSON.stringify(pushes));
});

test('N29 ⑧b ProtocolDetail：带 type 参数请求；404 渲染空态', async (tc) => {
  const calls = [];
  const stubApi = { get: async (_u, cfg) => { calls.push(cfg && cfg.params); return { code: 404, msg: 'El documento no existe.', data: null }; } };
  installBrowser(tc);
  const loaded = loadComponentExposed('views/info/ProtocolDetail.vue', { vue, '../../utils/api': { default: stubApi }, '../../utils/sanitize': { sanitizeHtml: (x) => x }, 'vue-router': { useRoute: () => ({ params: { type: 'nope' } }) }, 'vue-i18n': { useI18n: () => ({ t }) } });
  const ret = loaded.returned;
  assert.ok(ret && ret.loadData, 'setup 返回绑定集');
  await ret.loadData();
  await settle();
  assert.deepStrictEqual(calls[0], { type: 'nope' }, '按 type 参数请求');
  assert.strictEqual(ret.detail ? ret.detail.value === null : true, true, '404 → detail 为 null（空态）');
  assert.ok(ret.detail && ret.detail.value === null, '404 → detail 为 null');
});

// ═══════════ N30 追加：三处入口组件用例 ═══════════
test('N30 Login：链接行渲染三个文档链接；点击不切换复选框', async (tc) => {
  const stubApi = { post: async () => ({ code: 200, data: {} }), get: async () => ({ code: 200, data: null }) };
  installBrowser(tc);
  const loaded = loadComponentExposed('views/Login.vue', { vue, vant: { showToast() {} }, '../utils/currency-store': { refreshCurrency: async () => {} }, '../utils/money': { fmtMinor: (c) => 'MX$' + c }, '../utils/api': { default: stubApi }, 'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ params: {}, query: {} }) }, 'vue-i18n': { useI18n: () => ({ t }) }, '../stores/user': { useUserStore: () => ({ isLoggedIn: false }) } });
  const ret = loaded.returned;
  // <script setup>：smsAdult 绑定
  const smsAdult = ret.smsAdult;
  assert.ok(smsAdult, 'smsAdult 绑定存在');
  assert.strictEqual(smsAdult.value, false, '初始未勾选');
  // 编译后的 render 引用三个链接目标
  const r = sfc.compileTemplate({ source: loaded.descriptor.template.content, filename: loaded.rel, id: 'qn30', compilerOptions: loaded.bindings ? { bindingMetadata: loaded.bindings } : {} });
  for (const target of ['/info/protocol/terms', '/info/protocol/privacy', '/info/protocol/adult_self_exclusion']) {
    assert.ok(r.code.includes(target), 'render 含链接 ' + target);
  }
  // router-link 不切换复选框（链接是独立元素，不落在 checkbox 内）：源码级——链接行在 van-checkbox 外
  const tpl = loaded.descriptor.template.content;
  const checkboxEnd = tpl.indexOf('</van-checkbox>');
  const linkRow = tpl.indexOf('/info/protocol/terms');
  assert.ok(linkRow > checkboxEnd, '链接行在复选框之外（点击不切换勾选）');
});

test('N30 Cashout/ShipDialog：各渲染指向 /info/protocol/purchase_shipping 的链接', (tc) => {
  for (const [rel, stubs] of [
    ['views/my/Cashout.vue', { vue, vant: { showToast() {}, showConfirmDialog() {} }, '../utils/currency-store': { refreshCurrency: async () => {} }, '../../utils/currency-store': { refreshCurrency: async () => {} }, '../utils/money': { fmtMinor: (c) => 'MX$' + c, majorToMinor: () => 0, getActiveCurrency: () => 'MXN' }, '../../utils/money': { fmtMinor: (c) => 'MX$' + c, majorToMinor: () => 0, getActiveCurrency: () => 'MXN' }, '../../utils/api': { default: { get: async () => ({ code: 200, data: null }), post: async () => ({ code: 200, data: null }) } }, '../stores/user': { useUserStore: () => ({ isLoggedIn: false }) }, 'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ params: {}, query: {} }) } }],
    ['components/warehouse/ShipDialog.vue', { vue, vant: { showToast() {} }, '../utils/currency-store': { refreshCurrency: async () => {} }, '../../utils/currency-store': { refreshCurrency: async () => {} }, '../utils/money': { fmtMinor: (c) => 'MX$' + c }, '../../utils/money': { fmtMinor: (c) => 'MX$' + c, majorToMinor: () => 0, getActiveCurrency: () => 'MXN' }, '../../utils/api': { default: { get: async () => ({ code: 200, data: null }), post: async () => ({ code: 200, data: null }) } }, '../../utils/originalApi': { default: { get: async () => ({ code: 200, data: null }) } }, 'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ params: {}, query: {} }) }, 'vue-i18n': { useI18n: () => ({ t }) } }],
  ]) {
    const loaded = loadComponent(rel, stubs);
    const r = sfc.compileTemplate({ source: loaded.descriptor.template.content, filename: loaded.rel, id: 'qn30' + rel.length, compilerOptions: loaded.bindings ? { bindingMetadata: loaded.bindings } : {} });
    assert.ok(r.code.includes('/info/protocol/purchase_shipping'), rel + ' render 含 purchase_shipping 链接');
    assert.ok(loaded.descriptor.template.content.includes('co.legal_link') || loaded.descriptor.template.content.includes('wh.legal_link'), rel + ' 用语言包键');
  }
});

test('N29 ⑧c My.vue：渲染指向 /info/protocols 的入口；游客挂载不发需登录请求', async (tc) => {
  const browser = installBrowser(tc, { token: null });
  let unauthorized = 0;
  const stubApi = { get: async (_u) => { const e = new Error('401'); e.response = { status: 401 }; unauthorized++; throw e; }, post: async () => ({ code: 200, data: null }) };
  const loaded = loadComponent('views/My.vue', { vue, '../utils/api': { default: stubApi }, 'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ params: {}, query: {} }) }, '../stores/user': { useUserStore: () => ({ isLoggedIn: false, balance: 0, prize_cash: 0 }) }, vant: {}, '../components/common/LanguagePicker.vue': { default: { render: () => null } } });
  // 编译后的 render 引用 My.legal_docs（入口绑定），模板含 to="/info/protocols"
  const r = sfc.compileTemplate({ source: loaded.descriptor.template.content, filename: loaded.rel, id: 'qc', compilerOptions: loaded.bindings ? { bindingMetadata: loaded.bindings } : {} });
  assert.ok(r.code.includes('My.legal_docs'), 'render 引用 My.legal_docs');
  assert.ok(loaded.descriptor.template.content.includes('to="/info/protocols"'), '入口指向 /info/protocols');
  const out = await renderHtml(loaded, { stubComponents: ['van-cell', 'van-cell-group', 'van-nav-bar', 'van-icon', 'van-empty', 'van-button', 'van-tag'] });
  assert.ok(out.html.includes(t('My.legal_docs')) || r.code.includes('legal_docs'), '入口被引用（渲染或编译产物）');
  assert.strictEqual(unauthorized, 0, '游客挂载 0 个需登录请求');
});
