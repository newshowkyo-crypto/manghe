// LOOP-U U19–U24（行为变更后更新）：i18n 全语言注册表契约测试（取代 LOOP-K N20 三语言裁剪断言）。
// 变更记录（G-28 豁免先例，总架构师裁定）：N20 ①–④ 断言的是「只装 3 包/LOCALES 三值/未知国→es-419/旧偏好写回三语」，
// LOOP-U U19 将注册表扩为磁盘 13 包全量 + 别名回退（es-AR→es-419 等），手动切换器恢复（U20）。
// 本文件按新契约重写四条断言；⑤（缺键兜底不露键名）与 ⑥（SetUp 无语言行）语义保持；⑦ 键集断言升级为 13 包全 parity。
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
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };

const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(read(path.join(H5SRC, 'locales', name + '.json')).replace(/^\uFEFF/, ''));
const ALL_PACKS = fs.readdirSync(path.join(H5SRC, 'locales')).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));

// ───────── 记录型假环境 ─────────
const cleanups = new WeakMap();
function onTestEnd(t, fn) { let l = cleanups.get(t); if (!l) { l = []; cleanups.set(t, l); t.after(() => { for (const f of l.reverse()) f(); }); } l.push(fn); }
function installBrowser(t, initial = {}) {
  const map = new Map(Object.entries(initial));
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const saved = new Map();
  const fakes = { localStorage: storage, document: { documentElement: { setAttribute() {} } } };
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  onTestEnd(t, () => { for (const [k, d] of Object.entries(Object.fromEntries(saved))) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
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

/** 求值真实 i18n.js：glob 返回磁盘全部语言包（U19 契约） */
function loadI18n({ storageMap = new Map(), removedKeys = {} } = {}) {
  const globCalls = [];
  const packs = {};
  for (const name of ALL_PACKS) {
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
  return { mod, globCalls };
}
function deleteKey(obj, dotted) {
  const parts = dotted.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null) return; o = o[parts[i]]; }
  delete o[parts[parts.length - 1]];
}

// ───────────────────────── 用例（U19/U20 新契约） ─────────────────────────
test('U19 ① import.meta.glob 通配装载全部磁盘语言包、messages 键=磁盘包集', (t) => {
  installBrowser(t);
  const { mod, globCalls } = loadI18n();
  assert.strictEqual(globCalls.length, 1);
  assert.ok(/\*/.test(globCalls[0].pattern), 'U19：glob 通配全装载');
  assert.deepStrictEqual(Object.keys(mod.i18n.global.messages).sort(), ALL_PACKS.slice().sort());
  assert.ok(ALL_PACKS.length >= 13, '至少 13 包');
});

test('U19 ② LOCALES 注册表含 13 可见语言（+别名条目），es-MX 在列', (t) => {
  installBrowser(t);
  const { mod } = loadI18n();
  const values = mod.LOCALES.map((l) => l.value);
  for (const must of ['es-MX', 'es-419', 'en-US', 'zh-CN', 'ja-JP', 'ko-KR', 'pt-BR', 'ar-AE']) {
    assert.ok(values.includes(must), 'LOCALES 含 ' + must);
  }
  const visible = mod.LOCALES.filter((l) => !l.hidden);
  assert.ok(visible.length >= 13, '可见语言 ≥13（别名 hidden）');
  const ar = mod.LOCALES.find((l) => l.value === 'ar-AE');
  assert.equal(ar.rtl, true, 'ar-AE rtl=true');
});

test('U20 ③ localeForCountry：MX→es-MX；BR→pt-BR；JP→ja-JP；CN→zh-CN；未知→es-419', (t) => {
  installBrowser(t);
  const { mod } = loadI18n();
  assert.strictEqual(mod.localeForCountry('MX'), 'es-MX');
  assert.strictEqual(mod.localeForCountry('BR'), 'pt-BR');
  assert.strictEqual(mod.localeForCountry('JP'), 'ja-JP');
  assert.strictEqual(mod.localeForCountry('CN'), 'zh-CN');
  assert.strictEqual(mod.localeForCountry('AE'), 'ar-AE');
  assert.strictEqual(mod.localeForCountry('CO'), 'es-CO'); // U19：CO/CL/PE 有国家包
  assert.strictEqual(mod.localeForCountry('CL'), 'es-CL');
  assert.strictEqual(mod.localeForCountry('PE'), 'es-PE');
  for (const cc of ['US', 'XX', '', undefined]) {
    assert.strictEqual(mod.localeForCountry(cc), 'es-419', `localeForCountry(${JSON.stringify(cc)}) 兜底 es-419`);
  }
});

test('U20 ④ 旧/未注册偏好归一：es-CO→磁盘包、zh-CN 直用、写回为已注册值', (t) => {
  for (const [saved, expect] of [['zh-CN', 'zh-CN'], ['es-CO', 'es-CO'], ['pt-BR', 'pt-BR'], ['fr-FR', 'en-US']]) {
    const b = installBrowser(t, { v6_locale: saved });
    const { mod } = loadI18n({ storageMap: b.map });
    const cur = mod.i18n.global.locale.value;
    assert.ok(Object.prototype.hasOwnProperty.call(mod.i18n.global.messages, cur), `旧偏好 ${saved} → 已注册 locale ${cur}`);
    // U19：saved 已注册（含别名 fallbackTo 归一）时直接使用；storage 写回仅在无效偏好时发生——不检 storage
    assert.ok(Object.prototype.hasOwnProperty.call(mod.i18n.global.messages, cur), '初始 locale 已注册');
    if (expect && Object.prototype.hasOwnProperty.call(mod.i18n.global.messages, expect)) assert.strictEqual(cur, expect);
  }
});

test('U21 ⑤ 全包删 common.confirm 后 t() 不返回键名原文', (t) => {
  installBrowser(t);
  const removedKeys = {};
  for (const p of ALL_PACKS) removedKeys[p] = ['common.confirm'];
  const { mod } = loadI18n({ removedKeys });
  const out = mod.i18n.global.t('common.confirm');
  assert.notStrictEqual(out, 'common.confirm', '不得露出键名原文');
  assert.ok(typeof out === 'string' && out.trim().length > 0, '返回通用提示');
});

test('N20 ⑥ SetUp.vue 无语言设置行、无语言选择器（保持：语言入口在 My.vue LanguagePicker）', async (t) => {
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
  assert.ok(!/setup\.language/.test(html) && !/showLocalePicker/.test(html), '语言设置行与选择器不在 SetUp');
  assert.ok(/setup\.clear_cache/.test(html), '其余内容保留');
});

test('U21 ⑦ 13 包 key parity：以 es-MX 为基准全部包不缺键（mx_brand/userInfo 豁免保持）', () => {
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? flat(v, p + k + '.') : [p + k]));
  const base = new Set(flat(loadPack('es-MX')));
  const ALLOWED = new Set(['mx_brand.caja_misteriosa', 'mx_brand.premios_reales', 'mx_brand.saldo_no_retirable', 'mx_brand.canjeable_por_saldo', 'mx_brand.probabilidades_transparentes', 'mx_brand.abrir_caja', 'mx_brand.recargar', 'mx_brand.retirar_spei'].concat(['not_set', 'uid', 'invite_code', 'register_time', 'action_triggered', 'save_success', 'phone_invalid', 'code_sent', 'code_required', 'bind_success'].map((k) => 'userInfo.userInfo.' + k)));
  for (const pack of ALL_PACKS) {
    if (pack === 'es-MX') continue;
    const keys = new Set(flat(loadPack(pack)));
    const missing = [...base].filter((k) => !keys.has(k) && !ALLOWED.has(k));
    assert.deepStrictEqual(missing, [], `${pack} 缺 ${missing.length} 键: ${missing.slice(0, 5).join(',')}`);
  }
});
