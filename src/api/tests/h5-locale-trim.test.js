// LOOP-K N20：语言裁剪 —— i18n.js 只加载三语、国别回落、旧偏好回落、缺键不露键名、切换器移除（G-04）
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

const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(read(path.join(H5SRC, 'locales', name + '.json')).replace(/^\uFEFF/, ''));

// ───────── 记录型假环境 ─────────
const cleanups = new WeakMap();
function onTestEnd(t, fn) { let l = cleanups.get(t); if (!l) { l = []; cleanups.set(t, l); t.after(() => { for (const f of l.reverse()) f(); }); } l.push(fn); }
function installBrowser(t, initial = {}) {
  const map = new Map(Object.entries(initial));
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const saved = new Map();
  const fakes = { localStorage: storage, document: { documentElement: { setAttribute() {} } } };
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  onTestEnd(t, () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
  return { storage, map };
}

function evalModule(code, stubs = {}, metaEnv = {}) {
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
      edits.push([n.start, d.start, 'const __default = ']);
    } else if (n.type === 'ExportNamedDeclaration') {
      const d = n.declaration;
      if (d) {
        edits.push([n.start, d.start, '']);
        if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) named.set(d.id.name, d.id.name);
        else if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name);
      }
    }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty' && n.meta.type === 'Identifier' && n.meta.name === 'import') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], metaEnv);
}

/** 求值真实 i18n.js：import.meta.glob 记录入参、消息对象来自真实语言包（可注入删键） */
function loadI18n({ storageMap = new Map(), removedKeys = {} } = {}) {
  const globCalls = [];
  const packs = {};
  for (const name of ['en-US', 'es-MX', 'es-419']) {
    const data = loadPack(name);
    for (const [pack, keys] of Object.entries(removedKeys)) for (const k of keys) { if (pack === name) deleteKey(data, k); }
    packs['../locales/' + name + '.json'] = data;
  }
  const vueI18nStub = {
    createI18n: (opts) => ({
      opts,
      global: {
        locale: { value: opts.locale },
        messages: opts.messages,
        t: (key) => {
          const cur = lookup(opts.messages[opts.locale], key);
          if (typeof cur === 'string') return cur;
          const fb = lookup(opts.messages[opts.fallbackLocale], key);
          if (typeof fb === 'string') return fb;
          return typeof opts.missing === 'function' ? opts.missing(opts.locale, key) : key;
        },
      },
    }),
  };
  const mod = evalModule(read(path.join(H5SRC, 'utils/i18n.js')), { 'vue-i18n': vueI18nStub }, {
    glob(pattern, opts) { globCalls.push({ pattern, opts }); return packs; },
    globEager: null,
  });
  return { mod, globCalls, messages: vueI18nStub.lastMsgs || null };
}
function deleteKey(obj, dotted) {
  const parts = dotted.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null) return; o = o[parts[i]]; }
  delete o[parts[parts.length - 1]];
}
/** 带自定义 localStorage 预置求值 */
function loadI18nWithStorage(t, initialStorage) {
  const { map } = installBrowser(t, initialStorage);
  const { mod, globCalls } = loadI18n({ storageMap: map });
  return { mod, globCalls, map };
}

// ───────────────────────── 用例 ─────────────────────────
test('N20 ① import.meta.glob 只含 3 个语言包路径、messages 键恰为三语', (t) => {
  installBrowser(t);
  const { mod, globCalls } = loadI18n();
  assert.strictEqual(globCalls.length, 1);
  assert.ok(!/\*/.test(globCalls[0].pattern), 'glob 模式不应是通配：' + globCalls[0].pattern);
  assert.deepStrictEqual(Object.keys(mod.i18n.global.messages).sort(), ['en-US', 'es-419', 'es-MX']);
});

test('N20 ② LOCALES 恰为三个值', (t) => {
  installBrowser(t);
  const { mod } = loadI18n();
  assert.deepStrictEqual(mod.LOCALES.map((l) => l.value), ['en-US', 'es-MX', 'es-419']);
});

test('N20 ③ localeForCountry：MX→es-MX；CO/CL/PE/US/未知→es-419', (t) => {
  installBrowser(t);
  const { mod } = loadI18n();
  assert.strictEqual(mod.localeForCountry('MX'), 'es-MX');
  for (const cc of ['CO', 'CL', 'PE', 'US', 'XX', '', undefined]) {
    assert.strictEqual(mod.localeForCountry(cc), 'es-419', `localeForCountry(${JSON.stringify(cc)}) 应为 es-419`);
  }
});

test('N20 ④ 旧偏好 zh-CN / es-CO / pt-BR 自动回落且写回三语之一', (t) => {
  for (const saved of ['zh-CN', 'es-CO', 'pt-BR']) {
    const { mod, map } = (() => {
      let out;
      const { test: _t } = require('node:test');
      // 直接内联安装环境（当前 test 上下文里）
      const b = installBrowser(t, { v6_locale: saved });
      const { mod, globCalls } = loadI18n({ storageMap: b.map });
      return { mod, globCalls, map: b.map };
    })();
    const cur = mod.i18n.global.locale.value;
    assert.ok(['en-US', 'es-MX', 'es-419'].includes(cur), `旧偏好 ${saved} → 初始 locale 应为三语之一，实际 ${cur}`);
    assert.ok(['en-US', 'es-MX', 'es-419'].includes(map.get('v6_locale')), '写回 localStorage 的也是三语之一');
  }
});

test('N20 ⑤ 三包同时删键后 t() 不返回键名原文', (t) => {
  installBrowser(t);
  const { mod } = loadI18n({ removedKeys: { 'es-MX': ['common.confirm'], 'es-419': ['common.confirm'], 'en-US': ['common.confirm'] } });
  const out = mod.i18n.global.t('common.confirm');
  assert.notStrictEqual(out, 'common.confirm', '不得露出键名原文');
  assert.ok(typeof out === 'string' && out.trim().length > 0, '返回通用西语提示');
  assert.ok(!/confirm/i.test(out), '提示里不含键名片段：' + out);
});

test('N20 ⑥ SetUp.vue 无语言设置行、无语言选择器', async (t) => {
  installBrowser(t);
  const i18nT = (k) => k;
  const loaded = (() => {
    const source = read(path.join(H5SRC, 'views/my/SetUp.vue'));
    const { descriptor, errors } = sfc.parse(source, { filename: 'SetUp.vue' });
    if (errors.length) throw new Error('SFC 解析失败');
    const script = sfc.compileScript(descriptor, { id: 'qa' });
    const comp = evalModule(script.content, { vue, 'vue-router': { useRouter: () => ({ push() {}, back() {} }) }, vant: { showToast() {}, showDialog: () => Promise.resolve() }, '../../utils/i18n': { LOCALES: [], setLocale() {}, getLocale: () => 'es-MX' }, '../../stores/user': { useUserStore: () => ({ logout() {}, userInfo: null, isLoggedIn: false }) }, 'vue-i18n': { useI18n: () => ({ t: i18nT }) } }).default;
    const r = sfc.compileTemplate({ source: descriptor.template.content, filename: 'SetUp.vue', id: 'qa', compilerOptions: { bindingMetadata: script.bindings } });
    return { comp, render: evalModule(r.code, { vue }).render, descriptor };
  })();
  const Comp = { ...loaded.comp, render: loaded.render };
  const app = vue.createSSRApp(Comp);
  app.config.globalProperties.$t = i18nT;
  app.config.globalProperties.$router = { push() {}, back() {} };
  const html = await renderToString(app);
  assert.ok(!/setup\.language/.test(html) && !/showLocalePicker/.test(html), '语言设置行与选择器已移除');
  assert.ok(/setup\.clear_cache/.test(html), '其余内容保留（缓存设置仍在）');
});

test('N20 ⑦ 三包键集：以 es-MX 为基准，es-419 与 en-US 不缺键（豁免：mx_brand.* 墨西哥专属文案与 userInfo 点号键历史遗留）', () => {
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? flat(v, p + k + '.') : [p + k]));
  const base = new Set(flat(loadPack('es-MX')));
  const ALLOWED = new Set(['mx_brand.caja_misteriosa', 'mx_brand.premios_reales', 'mx_brand.saldo_no_retirable', 'mx_brand.canjeable_por_saldo', 'mx_brand.probabilidades_transparentes', 'mx_brand.abrir_caja', 'mx_brand.recargar', 'mx_brand.retirar_spei'].concat(['not_set', 'uid', 'invite_code', 'register_time', 'action_triggered', 'save_success', 'phone_invalid', 'code_sent', 'code_required', 'bind_success'].map((k) => 'userInfo.userInfo.' + k)));
  for (const pack of ['es-419', 'en-US']) {
    const keys = new Set(flat(loadPack(pack)));
    const missing = [...base].filter((k) => !keys.has(k) && !ALLOWED.has(k));
    assert.deepStrictEqual(missing, [], `${pack} 缺 ${missing.length} 键: ${missing.slice(0, 5).join(',')}`);
  }
});
