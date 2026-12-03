// LOOP-K N39（G-75/G-92）：分享页路由（404 口径/转义/no-store/站点地址）、挂载与 CORS 豁免静态断言、
// 首页 og 标签与 %PUBLIC_BASE_URL% 构建期替换、BoxDetail 分享入口行为。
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
const settle = () => new Promise((r) => setImmediate(r));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

// ───────── (a) 路由：一次性临时库 + 直调处理器 ─────────
function setupDb(file) {
  process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', file);
  // R08：主库+wal/shm 一并清——进程被 SIGKILL 后残留的 -wal 在新库打开时回放旧 schema，
  // 「table blind_box already exists」假红（分片4 实测）
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(process.env.MX_DB_PATH + suffix); } catch { /* 首次 */ } }
  const Database = require('better-sqlite3');
  const db = new Database(process.env.MX_DB_PATH);
  db.exec('CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, desc_text TEXT, status INTEGER DEFAULT 1)');
  db.exec('CREATE TABLE member (id INTEGER PRIMARY KEY)');
  return db;
}
function loadShareRouter() {
  // share.js 经 lib/db 取库——清缓存后以当前 MX_DB_PATH 重新装载
  delete require.cache[require.resolve('../routes/share')];
  delete require.cache[require.resolve('../lib/db')];
  return require('../routes/share');
}
const callRoute = (router, req) => new Promise((resolve) => {
  const res = {
    statusCode: 200, headers: {}, body: null,
    set(k, v) { this.headers[k] = v; },
    type(t) { this.headers['Content-Type'] = t; return this; },
    send(b) { this.body = b; resolve(this); },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = JSON.stringify(b); resolve(this); },
  };
  const layer = router.stack.find((l) => l.route && l.route.path === '/box/:id');
  layer.route.stack[layer.route.stack.length - 1].handle(req, res);
});

test('N39 (a) 分享页路由：在售 200+标签+refresh+no-store；空描述用缺省；PUBLIC_BASE_URL 与 X-Forwarded-Proto 两种取法；404 三态；转义；只读', async (t) => {
  const db = setupDb('share-card-n39.db');
  db.prepare('INSERT INTO blind_box (id, name, desc_text, status) VALUES (8001, ?, ?, 1)').run('Caja Estelar', 'Premios de la más alta gama');
  db.prepare('INSERT INTO blind_box (id, name, desc_text, status) VALUES (8002, ?, ?, 1)').run('Caja Vacía', '');
  db.prepare("INSERT INTO blind_box (id, name, desc_text, status) VALUES (8003, 'X<script>alert(1)</script>', 'a\"b', 0)"); // 下架 + 转义样例
  const dbPath = process.env.MX_DB_PATH;
  let router;
  t.after(() => { db.close(); try { fs.unlinkSync(dbPath); } catch { /* win 锁 */ } delete process.env.PUBLIC_BASE_URL; });

  // 在售盒子：200、text/html、no-store、og 标签、refresh 目标
  router = loadShareRouter();
  let out = await callRoute(router, { params: { id: '8001' }, headers: { host: 'localhost:3000' }, protocol: 'http' });
  assert.strictEqual(out.statusCode, 200);
  assert.ok((out.headers['Content-Type'] || '').includes('text/html'), 'Content-Type 应为 text/html');
  assert.strictEqual(out.headers['Cache-Control'], 'no-store', '应带 Cache-Control: no-store');
  assert.ok((out.body.match(/og:title/g) || []).length >= 1, '缺 og:title');
  assert.ok(out.body.includes('content="Caja Estelar"'), 'og:title 应为盒子名称');
  assert.ok(out.body.includes('content="Premios de la más alta gama"'), 'og:description 应为 desc_text');
  assert.ok(/http-equiv="refresh" content="0; url=\/#\/box\/8001"/.test(out.body), 'refresh 目标应为 /#/box/8001');
  assert.ok(!/<script/i.test(out.body), '页面不得含 <script');
  assert.ok(!/<link/i.test(out.body), '页面不得引用样式表');
  assert.ok(/href="\/#\/box\/8001"/.test(out.body), '正文应有 Ver caja 链接');
  // 未设 PUBLIC_BASE_URL：og:image 回落 proto + Host
  assert.ok(out.body.includes('content="http://localhost:3000/share/box-1200x630.png"'), 'og:image 应为绝对地址（proto+Host）');

  // X-Forwarded-Proto: https
  out = await callRoute(router, { params: { id: '8001' }, headers: { host: 'x.test', 'x-forwarded-proto': 'https' } });
  assert.ok(out.body.includes('content="https://x.test/share/box-1200x630.png"'), 'X-Forwarded-Proto 应生效');

  // PUBLIC_BASE_URL 优先
  process.env.PUBLIC_BASE_URL = 'https://ejemplo.test/';
  router = loadShareRouter();
  out = await callRoute(router, { params: { id: '8001' }, headers: { host: 'x.test' } });
  assert.ok(out.body.startsWith || out.body, '响应存在');
  assert.ok(out.body.includes('content="https://ejemplo.test/share/box-1200x630.png"'), 'PUBLIC_BASE_URL 应优先（去尾斜杠）');
  delete process.env.PUBLIC_BASE_URL;
  router = loadShareRouter();

  // desc_text 为空 → 缺省描述
  out = await callRoute(router, { params: { id: '8002' }, headers: { host: 'x.test' } });
  assert.ok(out.body.includes('Caja misteriosa con premios reales · probabilidades transparentes'), '空描述应回落缺省西语描述');

  // 404 三态：不存在 / status ≠ 1 / 非正整数——响应体不含 og:
  for (const id of ['99999999', '8003', 'abc', '0', '-1']) {
    out = await callRoute(router, { params: { id }, headers: { host: 'x.test' } });
    assert.strictEqual(out.statusCode, 404, `id=${id} 应 404`);
    assert.ok(!out.body.includes('og:'), '404 响应不应含分享标签');
  }

  // 转义：名称带 <script> 与引号 → 未转义 <script> 不得出现（8003 已下架，另插一条在售的）
  db.prepare('INSERT INTO blind_box (id, name, desc_text, status) VALUES (8004, ?, ?, 1)').run('A"<b>&c', 'd<e>f');
  out = await callRoute(router, { params: { id: '8004' }, headers: { host: 'x.test' } });
  assert.strictEqual(out.statusCode, 200);
  assert.ok(!/<script/i.test(out.body), '未转义的 <script> 不得出现在输出');
  assert.ok(!/&"<b>&c/.test(out.body), '原始引号/尖括号不得未转义出现');
  assert.ok(out.body.includes('A&quot;&lt;b&gt;&amp;c'), '名称应被 HTML 转义');

  // 只读：调用前后 blind_box 行数与该行各列不变
  const before = db.prepare('SELECT * FROM blind_box WHERE id = 8001').get();
  const countBefore = db.prepare('SELECT COUNT(*) c FROM blind_box').get().c;
  const memberBefore = db.prepare('SELECT COUNT(*) c FROM member').get().c;
  await callRoute(router, { params: { id: '8001' }, headers: { host: 'x.test' } });
  const after = db.prepare('SELECT * FROM blind_box WHERE id = 8001').get();
  assert.deepStrictEqual(after, before, 'blind_box 行不得被修改');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM blind_box').get().c, countBefore);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM member').get().c, memberBefore);
});

// ───────── (b) 挂载与豁免（静态断言，CORS 行为由验收 3 起服务实测覆盖）─────────
test('N39 (b) index.js：豁免名单含 /api/share/ 且挂载了 routes/share', () => {
  const src = read(path.join(API, 'index.js')).replace(/\/\/[^\n]*/g, '');
  assert.ok(src.includes("'/api/share/'"), 'SERVER_TO_SERVER_PREFIXES 缺 /api/share/');
  assert.ok(/app\.use\('\/api\/share',\s*require\('\.\/routes\/share'\)\)/.test(src), '未挂载 share 路由');
});

// ───────── (c) 首页标签与构建期替换 ─────────
test('N39 (c) index.html 五个分享标签齐全且值一致、无 V6MAX/CJK；内联插件替换 %PUBLIC_BASE_URL%', async () => {
  const html = read(path.join(H5ROOT, 'index.html'));
  const expect = [
    ['og:type', 'website'],
    ['og:title', 'Caja Misteriosa MX'],
    ['og:description', 'Caja misteriosa con premios reales · probabilidades transparentes · retiro vía SPEI'],
    ['og:image', '%PUBLIC_BASE_URL%/share/box-1200x630.png'],
    ['twitter:card', 'summary_large_image'],
  ];
  for (const [prop, val] of expect) {
    const m = new RegExp(`<meta[^>]*(?:property|name)="${prop}"[^>]*>`).exec(html);
    assert.ok(m, `缺标签：${prop}`);
    assert.ok(m[0].includes(`content="${val}"`), `值不符：${prop} → ${m[0]}`);
  }
  assert.ok(!/v6max/i.test(html), 'index.html 含 V6MAX');
  // CJK 断言只针对会展示给抓取工具的 meta 值（HTML 注释里的中文不进线上产物语义，但保持谨慎只查 head 内的 meta/标签属性值）
  const headValues = [...html.matchAll(/(?:property|name|content)="([^"]*)"/g)].map((m) => m[1]).join(' ');
  assert.ok(!/[\u3400-\u9fff]/.test(headValues), 'index.html 的 meta 值含 CJK');
  // vite.config.js 是 ESM 且用了 __dirname（Vite 运行时才有）——按源码文本取出内联插件的 transformIndexHtml 求值
  const cfgSrc = read(path.join(H5ROOT, 'vite.config.js'));
  const mPlugin = /name:\s*'public-base-url'[\s\S]*?transformIndexHtml\(html\)\s*\{\s*(return [\s\S]*?;)\s*\n\s*\}/.exec(cfgSrc);
  assert.ok(mPlugin, 'vite.config 缺 public-base-url 内联插件');
  const transform = (html, publicBaseUrl) => new Function('html', 'process', mPlugin[1])(html, { env: { PUBLIC_BASE_URL: publicBaseUrl } });
  const probe = '<meta property="og:image" content="%PUBLIC_BASE_URL%/share/x.png">';
  assert.strictEqual(transform(probe, 'https://ejemplo.test'), '<meta property="og:image" content="https://ejemplo.test/share/x.png">', '设置变量时应替换为绝对地址');
  assert.strictEqual(transform(probe, undefined), '<meta property="og:image" content="/share/x.png">', '未设置时应替换为根相对路径');
  assert.strictEqual(transform('<div>plain</div>', undefined), '<div>plain</div>', '其余内容应原样保留');
});

// ───────── (d) BoxDetail 分享入口（装载真实组件，接口/navigator/clipboard 桩）─────────
const loadMod = (m) => require(require.resolve(m, { paths: [H5ROOT] }));
const sfc = loadMod('@vue/compiler-sfc');
const babelParse = loadMod('@babel/parser').parse;
const vue = loadMod('vue');
const { createRenderer, h, ref } = loadMod('@vue/runtime-core');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
function evalModule(code, stubs = {}, metaEnv = {}) {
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
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: metaEnv });
}
const tplParse = loadMod('@vue/compiler-dom').parse;

async function mountBoxDetail({ navigatorStub, boxData, routeId = '8001' }) {
  const source = read(path.join(H5SRC, 'views/BoxDetail.vue'));
  const { descriptor, errors } = sfc.parse(source, { filename: 'BoxDetail.vue' });
  assert.ok(!errors.length, 'BoxDetail SFC 解析失败');
  const toasts = [];
  const compiled = descriptor.scriptSetup ? sfc.compileScript(descriptor, { id: 'qa' }) : null;
  const comp = evalModule(compiled ? compiled.content : descriptor.script.content, {
    vue: { ref, computed: vue.computed, watch: vue.watch, onMounted: () => {}, onUnmounted: () => {} },
    'vue-router': { useRoute: () => ({ params: { id: routeId } }), useRouter: () => ({ push() {} }) },
    vant: { showToast: (m) => toasts.push(m), showDialog: () => {} },
    '../utils/api': { default: { get: async (url) => (url.includes('/fair/box/') ? { code: 200, data: boxData || null } : { code: 200, data: null }) }, userFacingMsg: (m) => m },
    '../stores/user': { useUserStore: () => ({ isLoggedIn: false }) },
    'vue-i18n': { useI18n: () => ({ t: (k) => k === 'common.copy_success' ? 'Copiado' : k }) },
    '../utils/money': { fmtMinor: (c) => String(c) },
    '../utils/labels': { levelLabel: () => '' },
  }).default;
  const tpl = sfc.compileTemplate({ source: descriptor.template.content, filename: 'BoxDetail.vue', id: 'qa', compilerOptions: compiled ? { bindingMetadata: compiled.bindings } : {} });
  comp.render = evalModule(tpl.code, { 'vue': vue }).render;
  // navigator / window 桩装在用例级（test (d) 开头），这里不再装/恢复——shareBox 闭包在挂载返回后仍引用全局
  const inner = ref(null);
  const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
  const app = noopRenderer.createApp({ render: () => h(comp, { ref: inner }) });
  for (const tag of ['van-nav-bar', 'van-icon', 'van-button', 'van-tag', 'van-empty', 'van-stepper', 'van-field', 'van-dialog', 'van-popup', 'van-skeleton']) app.component(tag, { name: 'S', inheritAttrs: false, render: () => null });
  app.config.globalProperties.$t = (k) => (k === 'common.copy_success' ? 'Copiado' : k);
  app.config.globalProperties.$router = { push() {} };
  app.config.warnHandler = () => {};
  app.mount({});
  await settle();
  return { vm: inner.value, toasts };
}

test('N39 (d) 分享入口：navigator.share 被以 /api/share/box/<id> 结尾调用；无 share → 复制+Copiado；AbortError 不提示；其它错误走复制', async (t) => {
  // navigator / window 桩装在用例级（shareBox 闭包在挂载返回后仍引用全局）
  const savedNav0 = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const savedWin0 = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const navStubs = [];
  const installNav = (stub) => { navStubs.push(stub); Object.defineProperty(globalThis, 'navigator', { value: stub, configurable: true }); };
  Object.defineProperty(globalThis, 'window', { value: { location: { origin: 'http://localhost:5173' } }, configurable: true });
  t.after(() => {
    if (savedNav0) Object.defineProperty(globalThis, 'navigator', savedNav0); else delete globalThis.navigator;
    if (savedWin0) Object.defineProperty(globalThis, 'window', savedWin0); else delete globalThis.window;
  });
  // ① navigator.share 存在
  const shareCalls = [];
  installNav({ share: (opts) => { shareCalls.push(opts); return Promise.resolve(); }, clipboard: { writeText: async () => {} } });
  const { vm } = await mountBoxDetail({ navigatorStub: navStubs[navStubs.length - 1] });
  const shareBox = vm && vm.$ && vm.$.setupState ? vm.$.setupState.shareBox : null; // <script setup> 顶层函数经 setupState 可达
  assert.ok(typeof shareBox === 'function', 'shareBox 方法缺失');
  await shareBox();
  assert.strictEqual(shareCalls.length, 1, 'navigator.share 应被调用一次');
  assert.ok(shareCalls[0].url.endsWith('/api/share/box/8001'), `分享地址应以 /api/share/box/8001 结尾，实际 ${shareCalls[0].url}`);

  // ② 无 navigator.share → 复制 + Copiado
  const copied = [];
  installNav({ clipboard: { writeText: async (u) => { copied.push(u); } } });
  let r2 = await mountBoxDetail({});
  await r2.vm.$.setupState.shareBox();
  assert.strictEqual(copied.length, 1, '应写剪贴板');
  assert.ok(copied[0].endsWith('/api/share/box/8001'), '剪贴板应为同一地址');
  assert.deepStrictEqual(r2.toasts, ['Copiado'], '应提示 common.copy_success');

  // ③ AbortError：不写剪贴板不提示
  installNav({ share: () => Promise.reject(Object.assign(new Error('cancel'), { name: 'AbortError' })), clipboard: { writeText: async () => { copied.push('x'); } } });
  let r3 = await mountBoxDetail({});
  await r3.vm.$.setupState.shareBox();
  assert.strictEqual(copied.length, 1, 'AbortError 不应写剪贴板');
  assert.deepStrictEqual(r3.toasts, [], 'AbortError 不应提示');

  // ④ 其它错误拒绝 → 走复制
  installNav({ share: () => Promise.reject(new Error('TypeError')), clipboard: { writeText: async (u) => { copied.push(u); } } });
  let r4 = await mountBoxDetail({});
  await r4.vm.$.setupState.shareBox();
  assert.strictEqual(copied.length, 2, '其它错误应走复制');

  // ⑤ 模板：右侧插槽带 share-o 图标 + aria-label=common.share
  const tpl = sfc.parse(read(path.join(H5SRC, 'views/BoxDetail.vue')), { filename: 'x.vue' }).descriptor.template.content;
  assert.ok(tpl.includes('name="share-o"'), '缺 share-o 图标');
  assert.ok(tpl.includes(':aria-label="$t(\'common.share\')"'), '缺 aria-label common.share');
});
