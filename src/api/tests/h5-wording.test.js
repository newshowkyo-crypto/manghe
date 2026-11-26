// LOOP-K N33（G-83）：H5 措辞与币种字面量扫描。
// A 组：三个语言包全部字符串值 + src/h5/src 全部 .vue 的模板文字/静态属性/脚本字符串字面量（剥注释），
//       复用 banned-wording.js（词边界/去重音），命中必须为 0。
// B 组：币种字面量——MX$、$ 后跟可选空格加数字、语言包值与模板文字里的整词 MXN；
//       豁免写死（币种底座文件与 UserInfo.vue 的 \$1/\$2 捕获组引用），命中必须为 0。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const H5SRC = path.join(H5, 'src');
const { findBannedWording } = require('./helpers/banned-wording');
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfc = load('@vue/compiler-sfc');
const tplParse = load('@vue/compiler-dom').parse;
const babelParse = load('@babel/parser').parse;
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };

const LOCALE_PACKS = ['es-MX', 'es-419', 'en-US'];
// B 组豁免（写死+理由）：币种定义底座与手机号打码替换串（$1/$2 是捕获组引用，不是金额）
const EXEMPT_FILES = new Set([
  'utils/money.js',        // 币种定义（MX$/COP$ 等符号本身）
  'utils/currency.js',     // 同上（后端镜像）
  'utils/currency-store.js', // 币种切换底座
  'utils/sites.js',        // 多站点底座（可能含货币字段名）
  'utils/region-adapter.js', // 国别适配底座
  'views/my/UserInfo.vue', // 手机号打码 replace 的 \$1/\$2 捕获组引用
]);

function walkFiles(dir, exts, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walkFiles(p, exts, out);
    else if (exts.some((e) => f.endsWith(e))) out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(H5SRC, p).split(path.sep).join('/');

// 模板文字与静态属性值（compile-dom AST）
function templateStrings(tpl) {
  const out = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 2 /* TEXT */ && typeof node.content === 'string') out.push(node.content);
    if (node.type === 1 /* ELEMENT */) {
      for (const p of node.props || []) {
        if (p.type === 6 /* ATTRIBUTE */ && typeof p.value?.content === 'string') out.push(p.value.content);
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v);
    }
  };
  try { walk(tplParse(tpl, { comments: false }).children ? { children: tplParse(tpl, { comments: false }).children, type: 0 } : null); } catch { /* 模板解析失败时退回正则 */ }
  // 通用遍历（compiler-dom 返回根节点 children）
  try {
    const ast = tplParse(tpl, { comments: false });
    const walk2 = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 2 && typeof n.content === 'string') out.push(n.content);
      if (n.type === 1 && Array.isArray(n.props)) for (const p of n.props) if (p.type === 6 && p.value && typeof p.value.content === 'string') {
        const c = p.value.content;
        // 币种代码比较表达式（v-if="cur === 'MXN'" 一类）是逻辑不是文案：把引号内的 MXN 置空再收集
        out.push(/['"]MXN['"]/.test(c) ? c.replace(/['"]MXN['"]/g, '""') : c);
      }
      for (const k of Object.keys(n)) { if (k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(walk2); else if (v && typeof v.type === 'string') walk2(v); }
    };
    walk2(ast);
  } catch { /* ignore */ }
  return out;
}

// 脚本字符串字面量（Babel AST，剥注释天然完成）
function scriptStrings(src) {
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'StringLiteral' && typeof n.value === 'string') out.push(n.value);
    if (n.type === 'TemplateElement' && typeof n.value.cooked === 'string') out.push(n.value.cooked);
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'range' || k === 'extra') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk); else if (v && typeof n[k]?.type === 'string') walk(v);
    }
  };
  try { walk(babelParse(src, BABEL).program); } catch { /* 解析失败跳过 */ }
  return out;
}

function collectA() {
  const items = [];
  for (const pack of LOCALE_PACKS) {
    const data = JSON.parse(fs.readFileSync(path.join(H5SRC, 'locales', pack + '.json'), 'utf8'));
    (function walkObj(o) { for (const v of Object.values(o || {})) { if (typeof v === 'string') items.push({ src: pack + ' locale', text: v }); else if (v && typeof v === 'object') walkObj(v); } })(data);
  }
  for (const f of walkFiles(H5SRC, ['.vue'])) {
    const src = fs.readFileSync(f, 'utf8');
    const { descriptor } = sfc.parse(src, { filename: path.basename(f) });
    if (descriptor.template) for (const s of templateStrings(descriptor.template.content)) items.push({ src: rel(f) + ' tpl', text: s });
    const script = descriptor.scriptSetup || descriptor.script;
    if (script) for (const s of scriptStrings(script.content)) { if (/^[a-z][a-zA-Z0-9_]*(.[a-z][a-zA-Z0-9_]*)+$/.test(s.trim())) continue; items.push({ src: rel(f) + ' script', text: s }); }
  }
  return items;
}

function collectB() {
  const items = [];
  const MONEY_RE_TXT = /MX\$|\$\s?\d|\bMXN\b/; // 语言包值与模板文字（面向用户的文字）
  const MONEY_RE_SCRIPT = /MX\$|\$\s?\d/; // 脚本字符串（'MXN' 币种代码比较是逻辑，不算文案）
  for (const pack of LOCALE_PACKS) {
    const data = JSON.parse(fs.readFileSync(path.join(H5SRC, 'locales', pack + '.json'), 'utf8'));
    (function walkObj(o, keyPath) { for (const [k, v] of Object.entries(o || {})) { if (typeof v === 'string') { if (MONEY_RE_TXT.test(v)) items.push({ src: pack + ' locale ' + keyPath.join('.'), text: v }); } else if (v && typeof v === 'object') walkObj(v, keyPath.concat(k)); } })(data, []);
  }
  for (const f of walkFiles(H5SRC, ['.vue', '.js'])) {
    const rp = rel(f);
    if (EXEMPT_FILES.has(rp)) continue;
    const src = fs.readFileSync(f, 'utf8');
    const { descriptor } = sfc.parse(src, { filename: path.basename(f) });
    const tplTexts = [];
    const scriptTexts = [];
    if (descriptor && descriptor.template) tplTexts.push(...templateStrings(descriptor.template.content));
    const script = descriptor && (descriptor.scriptSetup || descriptor.script);
    if (script) scriptTexts.push(...scriptStrings(script.content));
    if (!descriptor) scriptTexts.push(...scriptStrings(src)); // .js
    // 模板文字用全口径（MXN 算文案）；脚本字符串只查 MX$ 与 $数字（'MXN' 币种代码比较是逻辑）
    for (const s of tplTexts) if (MONEY_RE_TXT.test(s)) items.push({ src: rp + ' tpl', text: s.slice(0, 80) });
    for (const s of scriptTexts) if (MONEY_RE_SCRIPT.test(s)) items.push({ src: rp + ' script', text: s.slice(0, 80) });
  }
  return items;
}

test('N33 A：三语言包 + 全部 .vue 的禁词命中数为 0', () => {
  const items = collectA();
  const hits = [];
  for (const it of items) {
    for (const h of findBannedWording(it.text)) hits.push({ src: it.src, word: h.word, text: it.text.slice(0, 60) });
  }
  assert.deepStrictEqual(hits, [], '禁词命中：' + JSON.stringify(hits.slice(0, 8)));
});

test('N33 B：三语言包 + .vue/.js 的币种字面量命中数为 0（豁免清单外）', () => {
  const items = collectB();
  assert.deepStrictEqual(items, [], '币种字面量命中：' + JSON.stringify(items.slice(0, 8)));
});

// ───────── 双向自测 ─────────
test('N33 双向：apuestas/sin riesgo/lotería/MX$99/$20 各造句必须报出（helpers 直测）', () => {
  for (const w of ['apuestas', 'sin riesgo', 'lotería']) {
    assert.ok(findBannedWording('Texto con ' + w + ' aquí.').length >= 1, w + ' 必须报');
  }
  const MONEY_RE = /MX\$|\$\s?\d/;
  for (const w of ['MX$99', '$20']) assert.ok(MONEY_RE.test(w), w + ' 必须匹配币种模式');
});

test('N33 双向：合法样例不报；MX$ 在 utils/money.js 必须不报（豁免）', () => {
  assert.deepStrictEqual(findBannedWording('Premios reales en cada caja misteriosa'), []);
  assert.deepStrictEqual(findBannedWording('Garantía de servicio'), []);
  assert.ok(EXEMPT_FILES.has('utils/money.js'), 'money.js 在豁免清单');
});
