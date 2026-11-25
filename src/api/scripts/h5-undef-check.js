#!/usr/bin/env node
// h5-undef-check：Vue SFC「引用了未定义/未导入的标识符」「模板用了未注册的组件」静态检查
// 背景：LOOP-J 后续 UI 审计实测抓到一批同源缺陷——script 里用了没导入的 fmtMinor / computed / $t / attachMxMeta，
//       模板里放了没引入的 <RecycleDialog> / <WelcomeStack>。这类问题 build 不报错（未声明标识符被当成全局变量），
//       只有真实渲染时才抛 ReferenceError 或渲染出空元素，并能拖垮整个路由视图。
// 做法：用官方 @vue/compiler-sfc 编译每个 SFC——
//   · script 段：@babel/parser + @babel/traverse 做作用域分析，引用无绑定且非 JS/编译宏全局 → 未定义
//   · 模板段：compileTemplate 带 bindingMetadata，产物里的 _ctx.X（非 setup 绑定）与 resolveComponent("X")
//     即「运行时会去组件实例上找、找不到就是 undefined」的引用；Options API 组件再与实例自身的
//     props/data/computed/methods/setup/components 比对
// 用法：node scripts/h5-undef-check.js   （exit 0 = 干净；exit 1 = 有问题）
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const ROOT = path.join(H5, 'src');
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfc = load('@vue/compiler-sfc');
const babelParser = load('@babel/parser');
const traverse = load('@babel/traverse').default;

// main.js 用 app.component() 全局注册的组件；van-* 由 app.use(Vant) 注册；其余为 Vue 内置组件
const BUILTIN_COMPONENTS = new Set(['RouterView', 'RouterLink', 'Component', 'Transition', 'TransitionGroup', 'KeepAlive', 'Teleport', 'Suspense', 'Slot', 'Template']);
const GLOBAL_COMPONENTS = new Set(['PwaUpdatePrompt', 'PwaInstallPrompt', 'SiteSelector', 'LocaleOverride']);
// app.config.globalProperties 注入的非 $ 前缀全局（模板可用，script 不可用）
const GLOBAL_PROPS = new Set(['mxMoney']);
// JS / 浏览器 / Vue 编译宏全局（script 段可直接引用）
const JS_GLOBALS = new Set((
  'window document console localStorage sessionStorage navigator location history screen performance setTimeout clearTimeout setInterval clearInterval ' +
  'requestAnimationFrame cancelAnimationFrame requestIdleCallback alert confirm prompt fetch Headers Request Response URL URLSearchParams Blob File FileReader ' +
  'FormData AbortController AbortSignal TextEncoder TextDecoder Blob Event CustomEvent EventTarget MessageChannel MutationObserver IntersectionObserver ' +
  'ResizeObserver Image Audio WebSocket Worker Notification crypto atob btoa structuredClone queueMicrotask matchMedia getComputedStyle ' +
  'Object Array String Number Boolean Symbol BigInt Math JSON Date RegExp Error TypeError RangeError Promise Map Set WeakMap WeakSet Proxy Reflect ' +
  'globalThis undefined NaN Infinity parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI decodeURI ' +
  'Intl Array.prototype Iterator Generator Function eval arguments this true false null let var const function return if else for while do ' +
  'defineProps defineEmits defineExpose defineOptions defineSlots defineModel withDefaults useSlots useAttrs useCssVars'
).split(/\s+/).filter(Boolean));

const PASCAL = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };

/** 解析一段 script：返回 { ast, declared(顶层绑定名), undef:[{name,line}] } */
function analyzeScript(code, extraDeclared) {
  let ast;
  try { ast = babelParser.parse(code, BABEL); } catch (e) { return { parseError: e.message, declared: new Set(), undef: [] }; }
  const declared = new Set();
  traverse(ast, { Program(p) { for (const k of Object.keys(p.scope.bindings)) declared.add(k); } });
  const undef = [];
  traverse(ast, {
    ReferencedIdentifier(p) {
      const name = p.node.name;
      if (p.scope.hasBinding(name) || JS_GLOBALS.has(name) || extraDeclared.has(name)) return;
      if (p.parent && p.parent.type === 'ExportSpecifier' && p.parent.local === p.node) return; // export { x } 重导出在别段声明
      undef.push({ name, line: p.node.loc.start.line });
    },
  });
  return { ast, declared, undef };
}

/** Options API：收集模板可访问的实例属性名（props/data/computed/methods/inject/setup 返回键）与已注册组件 */
function instanceKeys(ast) {
  const keys = new Set(), components = new Set();
  const objKeys = (node) => { const out = []; for (const q of (node.properties || [])) { if (q.type === 'ObjectProperty' && !q.computed && q.key) out.push(q.key.name || q.key.value); if (q.type === 'ObjectMethod' && q.key) out.push(q.key.name || q.key.value); } return out; };
  traverse(ast, {
    ExportDefaultDeclaration(p) {
      let obj = p.node.declaration;
      if (obj.type === 'CallExpression') obj = obj.arguments[0]; // defineComponent({...})
      if (obj.type === 'Identifier') return;
      if (!obj || obj.type !== 'ObjectExpression') return;
      for (const prop of obj.properties) {
        const key = prop.key && (prop.key.name || prop.key.value);
        if (!key) continue;
        if (key === 'components' && prop.value.type === 'ObjectExpression') { for (const k of objKeys(prop.value)) components.add(PASCAL(k)); continue; }
        if (key === 'props') {
          // 注意大括号：单行 if…for…if…else 会让 else 悬空绑定到内层 if，对象形式的 props 将永远收集不到
          if (prop.value.type === 'ArrayExpression') {
            for (const el of prop.value.elements) if (el && el.value) keys.add(el.value.replace(/-([a-z])/g, (_, c) => c.toUpperCase()));
          } else if (prop.value.type === 'ObjectExpression') {
            for (const k of objKeys(prop.value)) keys.add(k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()));
          }
          continue;
        }
        if (key === 'inject' && prop.value.type === 'ArrayExpression') { for (const el of prop.value.elements) if (el && el.value) keys.add(el.value); continue; }
        if (key === 'data' || key === 'setup') {
          let body = prop.body || (prop.value && prop.value.body);
          if (body) traverse(body, { ReturnStatement(r) { const a = r.node.argument; if (a && a.type === 'ObjectExpression') for (const k of objKeys(a)) keys.add(k); } }, p.scope, p);
          continue;
        }
        if ((key === 'computed' || key === 'methods' || key === 'inject') && prop.value.type === 'ObjectExpression') { for (const k of objKeys(prop.value)) keys.add(k); continue; }
      }
    },
  });
  return { keys, components };
}

function checkFile(source, filename) {
  const out = { file: filename, undef: [], unregistered: [], ctxUnknown: [], parseErrors: [] };
  let descriptor;
  try { ({ descriptor } = sfc.parse(source, { filename })); } catch (e) { out.parseErrors.push(e.message); return out; }
  const setupCode = descriptor.scriptSetup ? descriptor.scriptSetup.content : '';
  const plainCode = descriptor.script ? descriptor.script.content : '';
  const a1 = setupCode ? analyzeScript(setupCode, new Set()) : { declared: new Set(), undef: [] };
  const a2 = plainCode ? analyzeScript(plainCode, a1.declared) : { declared: new Set(), undef: [] };
  // 两段 script 共享模块作用域：setup 段可引用普通段的顶层声明，补查一次
  if (setupCode && plainCode) a1.undef = analyzeScript(setupCode, a2.declared).undef;
  for (const a of [a1, a2]) { if (a.parseError) out.parseErrors.push(a.parseError); for (const u of a.undef) out.undef.push(u); }
  if (!descriptor.template) return out;

  const isSetup = !!descriptor.scriptSetup;
  let bindings;
  if (isSetup) {
    try { bindings = sfc.compileScript(descriptor, { id: 'audit' }).bindings; } catch (e) { out.parseErrors.push('compileScript: ' + e.message); return out; }
  }
  let code = '';
  try {
    const r = sfc.compileTemplate({ source: descriptor.template.content, filename, id: 'audit', compilerOptions: { bindingMetadata: bindings } });
    for (const e of r.errors) out.parseErrors.push('template: ' + (e.message || e));
    code = r.code || '';
  } catch (e) { out.parseErrors.push('compileTemplate: ' + e.message); return out; }

  const inst = isSetup ? { keys: new Set(), components: new Set() } : (a2.ast ? instanceKeys(a2.ast) : { keys: new Set(), components: new Set() });
  for (const m of code.matchAll(/_ctx\.([A-Za-z_$][\w$]*)/g)) {
    const name = m[1];
    if (name.startsWith('$') || GLOBAL_PROPS.has(name) || inst.keys.has(name)) continue;
    out.ctxUnknown.push(name);
  }
  for (const m of code.matchAll(/resolveComponent\("([^"]+)"\)/g)) {
    const name = m[1];
    if (/^van-/.test(name) || GLOBAL_COMPONENTS.has(PASCAL(name)) || BUILTIN_COMPONENTS.has(PASCAL(name)) || inst.components.has(PASCAL(name))) continue;
    out.unregistered.push(name);
  }
  for (const k of ['undef', 'unregistered', 'ctxUnknown', 'parseErrors']) out[k] = [...new Set(out[k].map((x) => (typeof x === 'string' ? x : x.name + '@L' + x.line)))];
  return out;
}

function check(root) {
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.vue')) files.push(p); } })(root);
  // 全站源码合并文本：用于判定「自身无法编译」的文件是否零引用（零引用=死文件，提示而不判失败）
  const allSrc = [];
  (function walkAll(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walkAll(p); else if (/\.(vue|js)$/.test(e.name)) allSrc.push(fs.readFileSync(p, 'utf8')); } })(root);
  const bad = [], dead = [];
  for (const f of files.sort()) {
    const r = checkFile(fs.readFileSync(f, 'utf8'), path.basename(f));
    r.file = path.relative(root, f).split(path.sep).join('/');
    const onlyCompileError = r.parseErrors.length && !r.undef.length && !r.unregistered.length && !r.ctxUnknown.length;
    if (onlyCompileError) {
      const base = path.basename(f, '.vue');
      const refs = allSrc.reduce((n, s, i) => n + (files[i] === f ? 0 : (s.split(base).length - 1)), 0);
      if (refs === 0) { dead.push(r.file + '（自身无法编译且全站零引用）'); continue; }
    }
    if (r.undef.length || r.unregistered.length || r.ctxUnknown.length || r.parseErrors.length) bad.push(r);
  }
  return { total: files.length, bad, dead };
}

function main() {
  const { total, bad, dead } = check(ROOT);
  for (const d of dead) console.log('ℹ 死文件提示: ' + d + ' —— 可删除；若日后被引用会立即编译失败');
  if (bad.length) {
    console.error(`h5-undef-check: ${total} 个 SFC 中 ${bad.length} 个存在未定义引用`);
    for (const r of bad) {
      const parts = [];
      if (r.undef.length) parts.push('脚本未定义: ' + r.undef.join(', '));
      if (r.ctxUnknown.length) parts.push('模板引用未定义: ' + r.ctxUnknown.join(', '));
      if (r.unregistered.length) parts.push('未注册组件: ' + r.unregistered.join(', '));
      if (r.parseErrors.length) parts.push('编译错误: ' + r.parseErrors.join(' | '));
      console.error('  ' + r.file + ' → ' + parts.join(' ; '));
    }
    process.exit(1);
  }
  console.log(`h5-undef-check: ${total} 个 SFC 全部通过（脚本无未定义引用 / 模板引用与组件均已定义或注册）`);
}

if (require.main === module) main();
module.exports = { check, checkFile };
