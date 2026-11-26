// LOOP-K N25：客服 WhatsApp 配置 —— 保存/读取接口、号码校验、入口渲染（G-56）
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n25-service-'));
process.env.MX_DB_PATH = path.join(TMP, 'n25.db');
process.env.JWT_SECRET = 'service-config-test-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N25 ①②③④ 未配置时读取无号码；保存/非法/清空与审计行', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const admin = signAdmin(1, process.env.JWT_SECRET);
    db.exec("CREATE TABLE IF NOT EXISTS sys_config (key TEXT PRIMARY KEY, value TEXT)");

    // ① 未配置时读取对象里没有号码
    const r0 = await request('GET', base + '/api/common/get_config/service');
    assert.strictEqual(r0.body.code, 200);
    assert.ok(!('whatsapp' in (r0.body.data || {})), '未配置时读取对象里没有 whatsapp 键');

    // ② 保存 +52 55 1234 5678 → 200，库值 5215512345678，审计 +1
    const auditBefore = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    const r1 = await request('POST', base + '/admin/mx/service_config', { token: admin, body: { whatsapp: '+52 55 1234 5678' } });
    assert.strictEqual(r1.body.code, 200, '合法保存 200：' + JSON.stringify(r1.body).slice(0, 100));
    const row = db.prepare("SELECT value FROM sys_config WHERE key = 'service_config'").get();
    assert.strictEqual(JSON.parse(row.value).whatsapp, '5215512345678', '10 位本地号补成 52+10 位');
    const auditAfter = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    assert.ok(auditAfter > auditBefore, '审计日志新增一行');
    const read1 = await request('GET', base + '/api/common/get_config/service');
    assert.strictEqual(read1.body.data.whatsapp, '5215512345678', '读取接口返回规范化号码');

    // ③ 非法号码 → 非 200，库值不变
    for (const bad of ['55-1234', 'abc', '+1 650 253 0000', '123456789012345']) {
      const rb = await request('POST', base + '/admin/mx/service_config', { token: admin, body: { whatsapp: bad } });
      assert.notStrictEqual(rb.body.code, 200, `${JSON.stringify(bad)} 应被拒`);
      assert.match(String(rb.body.msg || ''), /ERR_BAD_WHATSAPP/, 'msg 为 ERR_BAD_WHATSAPP');
    }
    const row2 = db.prepare("SELECT value FROM sys_config WHERE key = 'service_config'").get();
    assert.strictEqual(JSON.parse(row2.value).whatsapp, '5215512345678', '库值未变');

    // ④ 清空 → 200，号码被清除
    const rc = await request('POST', base + '/admin/mx/service_config', { token: admin, body: { whatsapp: '' } });
    assert.strictEqual(rc.body.code, 200, '清空 200');
    const read3 = await request('GET', base + '/api/common/get_config/service');
    assert.ok(!('whatsapp' in (read3.body.data || {})), '读取对象里没有号码');
    t.diagnostic('①–④ 保存/校验/清空/审计 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});

test('N25 ⑤ 无权限账号 403 且不写库', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-2.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    db.exec("CREATE TABLE IF NOT EXISTS sys_config (key TEXT PRIMARY KEY, value TEXT)");
    const memberJwt = require('jsonwebtoken').sign({ id: 9001, role: 'member' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const r = await request('POST', base + '/admin/mx/service_config', { token: memberJwt, body: { whatsapp: '5512345678' } });
    assert.ok([401, 403].includes(r.status) || r.body.code === 403, '无权限被拒');
    assert.ok(!db.prepare("SELECT value FROM sys_config WHERE key = 'service_config'").get(), '不写库');
    t.diagnostic('⑤ 无权限 403 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-2.db')); } catch { /* 清理 */ } }
});

// ───────── ⑥ OnlineService.vue 挂载渲染 ─────────
const H5SRC = path.resolve(__dirname, '../../h5/src');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const load = (m) => require(require.resolve(m, { paths: [path.resolve(H5SRC, '..')] }));
const sfc = load('@vue/compiler-sfc');
const vue = load('vue');
const { h } = load('@vue/runtime-core');
const { renderToString } = load('vue/server-renderer');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(read(path.join(H5SRC, 'locales', name + '.json')).replace(/^\uFEFF/, ''));
function evalModule(code, stubs = {}) {
  const { parse } = load('@babel/parser');
  const ast = parse(code, BABEL);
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

async function mountOnlineService({ whatsapp }) {
  const api = { get: async (url) => url === '/common/get_config/service' ? { code: 200, data: whatsapp ? { whatsapp, phone: '' } : {} } : { code: 200, data: null } };
  const i18nT = (k) => (typeof lookup(loadPack('es-MX'), k) === 'string' ? lookup(loadPack('es-MX'), k) : k);
  const source = read(path.join(H5SRC, 'views/features/OnlineService.vue'));
  const { descriptor, errors } = sfc.parse(source, { filename: 'OnlineService.vue' });
  if (errors.length) throw new Error('SFC 解析失败');
  const script = sfc.compileScript(descriptor, { id: 'qa' });
  const mounted = [];
  const vueM = { ...vue, onMounted: (fn) => mounted.push(fn) };
  let cachedBindings = null;
  const comp0 = evalModule(script.content, { vue: vueM, 'vue-router': { useRouter: () => ({ push() {}, back() {} }) }, 'vue-i18n': { useI18n: () => ({ t: i18nT }) }, vant: { showToast() {} }, '../../utils/api': { default: api } }).default;
  const comp = { ...comp0, setup(props, ctx) { const b = comp0.setup(props, ctx); cachedBindings = b; return b; } };
  const r = sfc.compileTemplate({ source: descriptor.template.content, filename: 'OnlineService.vue', id: 'qa', compilerOptions: { bindingMetadata: script.bindings } });
  const render = evalModule(r.code, { vue }).render;
  const app = vue.createSSRApp({ ...comp, render });
  app.config.globalProperties.$t = i18nT;
  app.config.globalProperties.$router = { push() {}, back() {} };
  const html = await renderToString(app);
  for (const fn of mounted) await fn();
  const app2 = vue.createSSRApp({ setup: () => cachedBindings, render });
  app2.config.globalProperties.$t = i18nT;
  app2.config.globalProperties.$router = { push() {}, back() {} };
  const html2 = await renderToString(app2);
  return { html: html2 };
}

test('N25 ⑥ 挂载 OnlineService.vue：未配置无 wa.me；配置后有规范链接与 _blank/noopener；无在线客服/微信卡片', async (t) => {
  // 未配置
  const empty = await mountOnlineService({ whatsapp: null });
  assert.ok(!empty.html.includes('wa.me'), '未配置时 DOM 里没有 wa.me');
  assert.ok(!/<a[^>]*class="service-card"/.test(empty.html), '未配置时不渲染客服链接卡片（无 v-if 也会红）');
  // 配置
  const configured = await mountOnlineService({ whatsapp: '5512345678' });
  assert.ok(/wa\.me\/5215512345678/.test(configured.html), '规范链接渲染: ' + (configured.html.match(/wa\.me[^"]*/g) || []).join(','));
  assert.ok(/target="_blank"/.test(configured.html), '新窗口打开');
  assert.ok(/rel="noopener noreferrer"/.test(configured.html), 'rel 含 noopener');
  assert.ok(!configured.html.includes('online_service'), '不再渲染「在线客服」卡片');
  assert.ok(!configured.html.includes('wechat_service'), '不再渲染「微信」卡片');
  // 非法值（绕过保存接口写入）按未配置处理
  const bad = await mountOnlineService({ whatsapp: '55-1234' });
  assert.ok(!bad.html.includes('wa.me'), '非法值不变成坏链接');
  t.diagnostic('⑥ 渲染 — OK');
});
