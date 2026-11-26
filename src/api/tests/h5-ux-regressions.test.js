// F2/F3/F4/F6 回归网：C2 诱导浮条 / C3 充值页占位 / C4 游客与空态 / C6 应用名（静态断言）
// 做法：用官方 @vue/compiler-sfc、@vue/compiler-dom、@babel/parser（取法同 scripts/h5-undef-check.js）把 SFC 解析成 AST，
//       在真实代码上做结构与条件断言——不匹配注释、不依赖具体变量命名；能用真实函数求值的就求值（如 PayMx.limitText）。
//       模板分支用「场景求值」判断：把 v-if/v-else-if 链的表达式放进给定的登录态 / 数据态里求真值，看哪个分支会渲染。
// 不覆盖（需真实浏览器度量）：定时器的真实起算时刻与 10 秒时长、渲染后的触控盒尺寸与点击穿透、真实登录态流转、构建产物里的 manifest。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const H5SRC = path.join(H5, 'src');
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfcParse = load('@vue/compiler-sfc').parse;
const tplParse = load('@vue/compiler-dom').parse;
const babel = load('@babel/parser');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ───────── Babel AST 工具 ─────────
const SKIP = new Set(['loc', 'range', 'start', 'end', 'extra', 'comments', 'leadingComments', 'trailingComments', 'innerComments', 'errors']);
const isFn = (n) => !!n && /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod)$/.test(n.type);
function walk(node, cb, ancestors = []) {
  if (!node || typeof node.type !== 'string') return;
  cb(node, ancestors);
  const next = ancestors.concat([node]);
  for (const k of Object.keys(node)) {
    if (SKIP.has(k)) continue;
    const v = node[k];
    if (Array.isArray(v)) { for (const c of v) walk(c, cb, next); } else if (v && typeof v.type === 'string') walk(v, cb, next);
  }
}
function calleeName(n) {
  if (!n) return '';
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'ChainExpression' || n.type === 'ParenthesizedExpression') return calleeName(n.expression);
  if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier') return calleeName(n.object) + '.' + n.property.name;
  return '';
}
const argText = (s, n) => n.arguments.map((a) => s.code.slice(a.start, a.end)).join(',');
const fnNameOf = (n) => (n.type === 'FunctionDeclaration' && n.id && n.id.name) || (n.type === 'ObjectMethod' && n.key.name) || (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name) || null;
function enclosingFunction(anc) { for (let i = anc.length - 1; i >= 0; i--) if (isFn(anc[i])) return anc[i]; return null; }

// ───────── SFC 装载：模板 AST + 脚本 AST + 去注释脚本 + 脚本内函数/常量/包装名索引 ─────────
const sfcCache = new Map();
function sfc(rel) {
  if (sfcCache.has(rel)) return sfcCache.get(rel);
  const source = fs.readFileSync(path.join(H5SRC, rel), 'utf8');
  const { descriptor, errors } = sfcParse(source, { filename: path.basename(rel) });
  if (errors.length) throw new Error(rel + ' SFC 解析失败：' + errors.map((e) => e.message).join('；'));
  const script = [descriptor.script && descriptor.script.content, descriptor.scriptSetup && descriptor.scriptSetup.content].filter(Boolean).join('\n;\n');
  const ast = babel.parse(script, BABEL);
  const s = { rel, source, script, ast, template: tplParse(descriptor.template.content, { comments: false }), css: descriptor.styles.map((x) => x.content).join('\n'), fns: {}, consts: {}, wrappers: {}, refs: new Set() };
  (function link(n, parent) { n.parent = parent; for (const c of n.children || []) link(c, n); })(s.template, null); // 官方 AST 不带 parent 指针，v-if 链与祖先条件都要靠它
  let code = '', last = 0;
  for (const c of ast.comments || []) { code += script.slice(last, c.start) + script.slice(c.start, c.end).replace(/[^\n]/g, ' '); last = c.end; } // 注释换成空格，长度与偏移不变
  s.code = code + script.slice(last);
  indexScript(s);
  sfcCache.set(rel, s);
  return s;
}
/** 无参函数的表达式体（或单 return 体）文本；其余返回 null。用于把 computed/常量包装名内联回模板表达式 */
function exprBody(s, fn) {
  if (!fn || !isFn(fn) || fn.params.length) return null;
  if (fn.body.type !== 'BlockStatement') return s.code.slice(fn.body.start, fn.body.end);
  const st = fn.body.body;
  return st.length === 1 && st[0].type === 'ReturnStatement' && st[0].argument ? s.code.slice(st[0].argument.start, st[0].argument.end) : null;
}
function indexScript(s) {
  const text = (n) => s.code.slice(n.start, n.end);
  const computedExpr = (init) => (init && init.type === 'CallExpression' && calleeName(init.callee) === 'computed' && init.arguments.length ? exprBody(s, init.arguments[0]) : null);
  const BOOLISH = /^(UnaryExpression|LogicalExpression|BinaryExpression|Identifier|MemberExpression|ChainExpression)$/;
  const declarator = (d) => {
    if (d.type !== 'VariableDeclarator' || d.id.type !== 'Identifier' || !d.init) return;
    const name = d.id.name;
    if (isFn(d.init)) { s.fns[name] = text(d.init); return; }
    s.consts[name] = d.init;
    if (d.init.type === 'CallExpression' && /^(ref|shallowRef|computed|reactive)$/.test(calleeName(d.init.callee))) s.refs.add(name);
    const ce = computedExpr(d.init);
    if (ce !== null) s.wrappers[name] = ce;
    else if (BOOLISH.test(d.init.type)) s.wrappers[name] = text(d.init);
  };
  const member = (p) => { // Options API 对象成员：methods / computed / 生命周期
    if ((p.type !== 'ObjectProperty' && p.type !== 'ObjectMethod') || !p.key || p.key.type !== 'Identifier') return;
    const name = p.key.name;
    const fn = p.type === 'ObjectMethod' ? p : isFn(p.value) ? p.value : null;
    if (!fn) { if (p.type === 'ObjectProperty' && p.value.type === 'ObjectExpression') for (const q of p.value.properties) member(q); return; }
    s.fns[name] = text(fn);
    const e = exprBody(s, fn);
    if (e !== null) s.wrappers[name] = e;
  };
  for (const n of s.ast.program.body) {
    const d = n.type === 'ExportNamedDeclaration' || n.type === 'ExportDefaultDeclaration' ? n.declaration : n;
    if (!d) continue;
    if (d.type === 'FunctionDeclaration' && d.id) s.fns[d.id.name] = text(d);
    else if (d.type === 'VariableDeclaration') d.declarations.forEach(declarator);
    else if (d.type === 'ObjectExpression') for (const p of d.properties) member(p);
  }
}

// ───────── 模板 AST 工具 ─────────
function elements(node, out = []) { if (node.type === 1) out.push(node); for (const c of node.children || []) elements(c, out); return out; }
const staticAttr = (el, name) => el.props.find((p) => p.type === 6 && p.name === name);
const directives = (el, name) => el.props.filter((p) => p.type === 7 && p.name === name);
const hasClass = (el, cls) => { const a = staticAttr(el, 'class'); return !!a && !!a.value && a.value.content.split(/\s+/).includes(cls); };
const byClass = (s, cls) => elements(s.template).filter((el) => hasClass(el, cls));
const clickOf = (el) => el.props.find((p) => p.type === 7 && p.name === 'on' && p.arg && p.arg.content === 'click');
/** 事件修饰符名（@click.stop → ['stop']）。Vue AST 里修饰符是表达式节点，content 可能是字符串也可能是再包一层的节点 */
const modifiersOf = (dir) => (dir ? dir.modifiers.map((x) => (typeof x === 'string' ? x : typeof x.content === 'string' ? x.content : (x.content && x.content.content) || '')) : []);
const descriptionOf = (el) => { const d = el.props.find((p) => p.type === 7 && p.name === 'bind' && p.arg && p.arg.content === 'description'); return d && d.exp ? d.exp.content : ''; };
/** 子树内全部文本、插值、指令表达式与静态属性值。入口可以是元素（type 1）或模板根节点（type 0） */
function subtree(node) {
  if (!node || (node.type !== 0 && node.type !== 1)) throw new Error(`subtree() 只接受元素或模板根节点，收到 type=${node && node.type}（否则会静默返回空串）`);
  let text = '';
  (function w(n) {
    if (n.type === 5) text += ' {{' + n.content.content + '}} ';
    else if (n.type === 2) text += n.content;
    else if (n.type === 0) { for (const c of n.children || []) w(c); } // 根节点：只向下拼子节点
    else if (n.type === 1) {
      for (const p of n.props) { if (p.type === 7 && p.exp) text += ' ' + p.exp.content + ' '; else if (p.type === 6 && p.value) text += ' ' + p.value.content + ' '; }
      for (const c of n.children) w(c);
    }
  })(node);
  return text;
}
const quoted = (key) => new RegExp("['\"`]" + esc(key) + "['\"`]");
const refs = (node, key) => quoted(key).test(subtree(node));
/** 最内层匹配元素（子元素都不再匹配） */
function innermost(s, pred) {
  const all = elements(s.template).filter(pred);
  return all.filter((el) => !all.some((o) => o !== el && elements(el).includes(o)));
}
/** 元素自身的渲染条件表达式：v-if / v-else-if / v-else 链（前序分支取反）+ v-show；无条件返回 '' */
function ownCondition(el) {
  const sibs = el.parent ? el.parent.children.filter((c) => c.type === 1) : [el];
  const mine = directives(el, 'if')[0] || directives(el, 'else-if')[0];
  const isElse = directives(el, 'else').length > 0;
  if (!mine && !isElse) { const show = directives(el, 'show')[0]; return show ? '(' + show.exp.content.trim() + ')' : ''; }
  const prev = []; // 前序分支的条件，自近及远，直到链首的 v-if
  for (let j = sibs.indexOf(el) - 1; j >= 0; j--) {
    const d = directives(sibs[j], 'if')[0] || directives(sibs[j], 'else-if')[0];
    if (!d) break;
    prev.unshift('(' + d.exp.content.trim() + ')');
    if (d.name === 'if') break;
  }
  return prev.map((c) => '!(' + c + ')').concat(mine ? '(' + mine.exp.content.trim() + ')' : 'true').join(' && ');
}
/** 自下而上（自身 → 祖先）的全部渲染条件；全真才渲染 */
function conditions(el) {
  const out = [];
  for (let n = el; n && n.type === 1; n = n.parent) { const c = ownCondition(n); if (c) out.push(c); }
  return out;
}
/** 元素自己的条件表达式原文（v-if / v-else-if / v-show）；条件挂在祖先上时退回完整条件链 */
const ownExpression = (el) => {
  const d = directives(el, 'if')[0] || directives(el, 'else-if')[0] || directives(el, 'show')[0];
  return d && d.exp ? d.exp.content.trim() : conditions(el).filter((c) => c !== 'true').join(' && ');
};

// ───────── 场景求值：把条件表达式放进给定状态里求真值 ─────────
// 名字规则（避免依赖实现方的变量名）：登录态名 → sc.login；guest / needLogin 一类 → 取反；后接 .length 或被当数组调用的 → 数组；
// loading / error → sc.loading / sc.error；脚本里声明的 computed / 常量包装名先内联展开。
function loginPolarity(name) {
  if (!/log(?:in|ged)|auth|token|sesi/i.test(name)) return null;
  return !/guest|need|require|not|unauth|nologin|without|out|expired|invalid|missing|show|gate|prompt|guide|hint|ask/i.test(name);
}
function leaf(s, name, sc) {
  const pol = loginPolarity(name);
  if (pol !== null) return pol ? sc.login : !sc.login;
  if (/loading|pending|busy|submitting/i.test(name)) return !!sc.loading;
  if (/error|fail/i.test(name)) return !!sc.error;
  if (sc.truthyRefs && s.refs.has(name)) return true;
  return undefined;
}
function setPath(obj, segs, value) {
  let o = obj;
  for (let i = 0; i < segs.length - 1; i++) { if (!o[segs[i]] || typeof o[segs[i]] !== 'object') o[segs[i]] = {}; o = o[segs[i]]; }
  o[segs[segs.length - 1]] = value;
}
function buildScope(s, expr, sc) {
  const scope = Object.assign({ $t: (k) => k, $formatCurrency: (v) => String(v), $router: { push() {} }, $route: { params: {}, query: {} } }, sc.values || {});
  const pathOf = (n) => { const segs = []; let cur = n; for (; cur.type === 'MemberExpression' && !cur.computed && cur.property.type === 'Identifier'; cur = cur.object) segs.unshift(cur.property.name); if (cur.type !== 'Identifier') return null; segs.unshift(cur.name); return segs; };
  const valueFor = (path) => (sc.values && path in sc.values ? sc.values[path] : leaf(s, path.split('.').pop(), sc));
  const arrayFor = (name) => (sc.values && name in sc.values ? sc.values[name] : sc.nonEmptyArrays ? [{ room_id: 'R1', joined: 1, n_players: 8, who: '***12', prize: 'Premio' }] : []);
  (function visit(n, parent) {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'MemberExpression') {
      if (!(parent && parent.type === 'MemberExpression' && parent.object === n)) { // 成员链最外层
        const segs = pathOf(n);
        const calledOn = parent && parent.type === 'CallExpression' && parent.callee === n;
        if (segs && (segs[segs.length - 1] === 'length' || calledOn)) setPath(scope, segs.slice(0, -1), arrayFor(segs[segs.length - 2]));
        else if (segs) setPath(scope, segs, valueFor(segs.join('.')));
        else { const base = pathOf(n.object); if (base) setPath(scope, base, arrayFor(base[base.length - 1])); } // a[0] / a[i]
      }
    } else if (n.type === 'Identifier') {
      const isPropName = parent && ((parent.type === 'MemberExpression' && parent.property === n && !parent.computed) || (parent.type === 'ObjectProperty' && parent.key === n && !parent.computed));
      const isCallee = parent && parent.type === 'CallExpression' && parent.callee === n;
      const isChainRoot = parent && parent.type === 'MemberExpression' && parent.object === n;
      if (isPropName || isChainRoot || n.name in scope) return;
      scope[n.name] = isCallee ? () => undefined : leaf(s, n.name, sc);
    }
    for (const k of Object.keys(n)) {
      if (SKIP.has(k)) continue;
      const v = n[k];
      if (Array.isArray(v)) { for (const c of v) visit(c, n); } else if (v && typeof v.type === 'string') visit(v, n);
    }
  })(babel.parseExpression(expr), null);
  return scope;
}
/** 把脚本里声明的包装名（const x = computed(() => E) / 计算属性 / 布尔常量）内联回模板表达式；字符串字面量不动 */
function expand(s, expr, depth = 0) {
  if (depth >= 4) return expr;
  return expr.split(/('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g).map((part, i) => (i % 2 ? part : part.replace(/(^|[^\w$.])([A-Za-z_$][\w$]*)/g, (m, pre, name) => (Object.prototype.hasOwnProperty.call(s.wrappers, name) ? pre + '(' + expand(s, s.wrappers[name], depth + 1) + ')' : m)))).join('');
}
function truthy(s, expr, sc) {
  const expanded = expand(s, expr);
  try { return !!new Function('__s', `with (__s) { return (${expanded}); }`)(buildScope(s, expanded, sc)); }
  catch (e) { throw new Error(`条件无法静态求值：「${expr}」（展开后「${expanded}」）：${e.message}`); }
}
const renders = (s, el, sc) => conditions(el).map((c) => ({ c, ok: truthy(s, c, sc) }));
function expectRender(s, el, sc, want, why) {
  const parts = renders(s, el, sc);
  const got = parts.every((p) => p.ok);
  assert.strictEqual(got, want, `${why}：条件 ${JSON.stringify(conditions(el))} 在场景 ${JSON.stringify({ login: sc.login, loading: sc.loading, error: sc.error, nonEmptyArrays: !!sc.nonEmptyArrays })} 下求值为 ${got}`);
}
function identifiers(s, expr) {
  const out = new Set();
  try { walk(babel.parseExpression(expr), (n) => { if (n.type === 'Identifier') out.add(n.name); }); }
  catch (e) { throw new Error('无法解析条件表达式「' + expr + '」：' + e.message); }
  return out;
}

// ───────── 脚本行为线索：函数闭包文本 / 路由跳转 / 定时器 / 存储键 ─────────
const stripStrings = (t) => t.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, (m) => "'" + ' '.repeat(Math.max(0, m.length - 2)) + "'");
/** 从入口表达式出发，沿「脚本内定义的函数名」做 hops 跳以内的文本闭包（全部来自去注释脚本）。
 *  入口是裸方法名（@click="goOpen"）时也视为调用 */
function closure(s, entry, hops = 2) {
  let text = entry;
  const seen = new Set();
  if (Object.prototype.hasOwnProperty.call(s.fns, entry.trim())) { seen.add(entry.trim()); text += '\n' + s.fns[entry.trim()]; }
  (function grow(t, left) {
    if (left === 0) return;
    const bare = stripStrings(t);
    for (const [name, src] of Object.entries(s.fns)) {
      if (seen.has(name) || !new RegExp('(^|[^\\w$])(this\\.)?' + esc(name) + '\\s*\\(').test(bare)) continue;
      seen.add(name);
      text += '\n' + src;
      grow(src, left - 1);
    }
  })(entry, hops);
  return text;
}
const ROUTE_NAMES = (() => { // 路由名 → 完整路径（router/index.js 每个路由对象独占一行）
  const names = {};
  let parent = '';
  for (const line of fs.readFileSync(path.join(H5SRC, 'router/index.js'), 'utf8').split('\n')) {
    const p = /^\s*{\s*path:\s*'([^']*)'/.exec(line), n = /\bname:\s*'([\w-]+)'/.exec(line);
    if (!p) continue;
    if (line.length - line.trimStart().length <= 3) { parent = p[1]; if (n) names[n[1]] = p[1]; } // 顶层路由：自身可带 name
    else if (n) names[n[1]] = (parent === '/' ? '' : parent) + '/' + p[1]; // 子路由：父路径 + 自身路径
  }
  return names;
})();
/** 文本里 $router.push(...) 的目标路径（字符串路径，或经路由表还原的 { name }） */
function routesPushed(text) {
  const out = [];
  const re = /\bpush\s*\(\s*(?:\{\s*name\s*:\s*(['"`])([\w-]+)\1|(['"`])([^'"`]+)\3)/g; // 捕获组：1 name 的引号 / 2 name / 3 path 的引号 / 4 path
  let m;
  while ((m = re.exec(text))) out.push(m[2] ? (ROUTE_NAMES[m[2]] || '{name:' + m[2] + '}') : m[4]);
  return out;
}
function setTimeouts(s) {
  const num = (n) => {
    if (!n) return NaN;
    if (n.type === 'NumericLiteral') return n.value;
    if (n.type === 'UnaryExpression' && n.operator === '-') return -num(n.argument);
    if (n.type === 'BinaryExpression' && /^[*/+-]$/.test(n.operator)) { const a = num(n.left), b = num(n.right); return n.operator === '*' ? a * b : n.operator === '/' ? a / b : n.operator === '+' ? a + b : a - b; }
    if (n.type === 'Identifier' && s.consts[n.name]) return num(s.consts[n.name]);
    return NaN;
  };
  const out = [];
  walk(s.ast, (n) => {
    if (n.type === 'CallExpression' && /(^|\.)setTimeout$/.test(calleeName(n.callee))) out.push({ ms: num(n.arguments.length >= 3 ? n.arguments[2] : n.arguments[1]), cb: n.arguments[0] ? s.code.slice(n.arguments[0].start, n.arguments[0].end) : '' });
  });
  return out;
}
function storageCalls(s, method) {
  const out = [];
  walk(s.ast, (n, anc) => {
    if (n.type !== 'CallExpression') return;
    const m = /(^|\.)(localStorage|sessionStorage)\.(getItem|setItem|removeItem)$/.exec(calleeName(n.callee));
    if (m && m[3] === method) out.push({ store: m[2], key: n.arguments[0] && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null, node: n, anc });
  });
  return out;
}
function unmountHooks(s) {
  const out = [];
  walk(s.ast, (n) => {
    const key = (n.type === 'ObjectMethod' || n.type === 'ObjectProperty') && n.key && n.key.type === 'Identifier' ? n.key.name : '';
    if ((key === 'beforeUnmount' || key === 'unmounted') && (n.type === 'ObjectMethod' || isFn(n.value))) out.push(s.code.slice(n.start, n.end));
    if (n.type === 'CallExpression' && /^(onBeforeUnmount|onUnmounted)$/.test(calleeName(n.callee))) out.push(s.code.slice(n.start, n.end));
  });
  return out;
}
/** 卸载钩子是否清理定时器：钩子文本（含其调用的方法）里出现 clearTimeout / clearInterval */
function unmountClearsTimers(s) {
  const hooks = unmountHooks(s);
  return hooks.length > 0 && hooks.some((h) => /\bclear(?:Timeout|Interval)\b/.test(closure(s, h)));
}
/** 入口表达式能否到达某次存储写入：写入就在入口里，或写入所在的函数出现在入口的函数闭包里 */
function writeReachableFrom(s, entry, write) {
  const text = closure(s, entry);
  const fn = enclosingFunction(write.anc);
  return text.includes(fn ? s.code.slice(fn.start, fn.end) : s.code.slice(write.node.start, write.node.end));
}
/** 一次 getItem 调用所喂给的名字：所在对象的键、声明名、赋值目标（if (getItem(..) === '1') this.x = true 也算） */
function namesAround(call) {
  const names = new Set();
  const addTargets = (node) => walk(node, (x) => { if (x.type === 'AssignmentExpression') walk(x.left, (y) => { if (y.type === 'Identifier') names.add(y.name); }); });
  for (let i = call.anc.length - 1; i >= 0; i--) {
    const a = call.anc[i];
    if (isFn(a) || a.type === 'Program') break;
    if (a.type === 'ObjectProperty' && a.key.type === 'Identifier') names.add(a.key.name);
    if (a.type === 'VariableDeclarator' && a.id.type === 'Identifier') names.add(a.id.name);
    if (a.type === 'AssignmentExpression') addTargets(a);
    if (a.type === 'IfStatement' && a.test.start <= call.node.start && call.node.end <= a.test.end) addTargets(a.consequent);
  }
  return [...names];
}
/** 请求是否受登录守卫保护：① 请求所在函数内「未登录即返回」或请求包在「已登录」分支里；② 否则所有调用点都包在登录分支里 */
const LOGINISH = /login|logged|token|auth|sesi/i;
function requestGuarded(s, pathFragment) {
  const req = [];
  walk(s.ast, (n, anc) => { if (n.type === 'CallExpression' && argText(s, n).includes(pathFragment)) req.push({ node: n, anc }); });
  if (!req.length) throw new Error(s.rel + ' 脚本里找不到对 ' + pathFragment + ' 的请求调用');
  const r = req[0];
  const fn = enclosingFunction(r.anc);
  if (!fn) return { ok: false, why: '请求在模块顶层直接发出，无登录守卫' };
  let guard = null;
  walk(fn, (n) => {
    if (guard || n.type !== 'IfStatement' || !LOGINISH.test(s.code.slice(n.test.start, n.test.end))) return;
    const wraps = n.start <= r.node.start && r.node.end <= n.end;
    let returns = false;
    walk(n.consequent, (x) => { if (x.type === 'ReturnStatement') returns = true; });
    if (wraps || (n.end <= r.node.start && returns)) guard = n;
  });
  if (guard) return { ok: true, why: s.code.slice(guard.start, guard.end).split('\n')[0].trim() };
  const name = fnNameOf(fn);
  const calls = [];
  if (name) walk(s.ast, (n, anc) => { if (n.type === 'CallExpression' && new RegExp('(^|\\.)(this\\.)?' + esc(name) + '$').test(calleeName(n.callee))) calls.push({ n, anc }); });
  if (!calls.length) return { ok: false, why: `发出请求的函数 ${name || '(匿名)'} 内无登录守卫，且找不到调用点` };
  for (const c of calls) {
    if (!c.anc.some((a) => a.type === 'IfStatement' && LOGINISH.test(s.code.slice(a.test.start, a.test.end)) && a.start <= c.n.start && c.n.end <= a.end)) return { ok: false, why: `调用 ${name}() 的一处调用点未被登录分支包住：${s.code.slice(c.n.start, c.n.end).split('\n')[0]}` };
  }
  return { ok: true, why: `${name}() 的 ${calls.length} 处调用点都在登录分支内` };
}

// ───────── 颜色与 CSS（仅 C2 关闭按钮用）─────────
function parseRules(css) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css.replace(/\/\*[\s\S]*?\*\//g, '')))) {
    const decls = {};
    for (const part of m[2].split(';')) { const i = part.indexOf(':'); if (i > 0) decls[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
    rules.push({ selector: m[1].trim(), decls });
  }
  return rules;
}
function rootVars(css) {
  const vars = {};
  for (const r of parseRules(css)) { if (!r.selector.split(',').some((x) => x.includes(':root'))) continue; for (const [k, v] of Object.entries(r.decls)) if (k.startsWith('--')) vars[k] = v; }
  return vars;
}
function toRgb(color) {
  if (Array.isArray(color)) return color;
  const c = String(color).trim();
  const h = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(c);
  if (h) { const x = h[1].length === 3 ? h[1].split('').map((y) => y + y).join('') : h[1]; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c);
  if (m && (m[4] === undefined || Number(m[4]) >= 1)) return [Number(m[1]), Number(m[2]), Number(m[3])];
  throw new Error('无法静态解析为不透明纯色：' + color);
}
function luminance([r, g, b]) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
function contrast(fg, bg) { const a = luminance(toRgb(fg)), b = luminance(toRgb(bg)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
const mix = (fg, bg, a) => toRgb(fg).map((v, i) => Math.round(v * a + toRgb(bg)[i] * (1 - a)));
const readCss = (rel) => { try { return fs.readFileSync(path.join(H5SRC, rel), 'utf8'); } catch (e) { return ''; } }; // 文件尚未落地时按「无变量」处理，由 C1 的令牌测试负责报缺
const TOKEN_VARS = Object.assign(rootVars(readCss('styles/tokens.css')), rootVars(readCss('styles/vant-theme.css'))); // 条身背景可能引用任一文件的令牌
function resolveColor(value) { // 支持 var(--x)（经 tokens.css / vant-theme.css 的 :root）
  const v = String(value).trim();
  const m = /^var\(\s*(--[\w-]+)\s*\)$/.exec(v);
  return m ? resolveColor(TOKEN_VARS[m[1]]) : v;
}
/** 某条浮条自身的声明，以及作用于其内 .ob-mini 的声明（无条件 .ob-mini 规则 + 带该条祖先的规则） */
function barDecls(s, barCls) {
  const bar = {}, mini = {};
  const classes = (c) => (c.match(/\.[\w-]+/g) || []).map((x) => x.slice(1));
  for (const r of parseRules(s.css)) {
    for (const sel of r.selector.split(',')) {
      const parts = sel.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean);
      const last = classes(parts[parts.length - 1] || '');
      const ancestors = parts.slice(0, -1).map(classes);
      if (last.includes(barCls)) Object.assign(bar, r.decls);
      if (last.includes('ob-mini') && (ancestors.length === 0 || ancestors.some((a) => a.includes(barCls)))) Object.assign(mini, r.decls);
    }
  }
  return { bar, mini };
}
/** 静态可保证的触控盒下界（px）。全站 * { box-sizing: border-box }，故声明的 width/height 已含内边距 */
function hitBox(d) {
  const px = (v) => { const m = /^(-?[\d.]+)(px|rpx)$/.exec(String(v == null ? '' : v).trim()); return m ? parseFloat(m[1]) * (m[2] === 'rpx' ? 0.5 : 1) : null; }; // rpx→px：本项目 postcss-rpx-to-px 固定 1rpx = 0.5px
  const all = (v) => { const a = String(v).trim().split(/\s+/).map(px); if (!a.length || a.some((x) => x === null)) return [0, 0, 0, 0]; const [t, r = t, b = t, l = r] = a; return [t, r, b, l]; };
  let [pt, pr, pb, pl] = d.padding ? all(d.padding) : [0, 0, 0, 0];
  for (const [k, set] of [['padding-top', (v) => (pt = v)], ['padding-right', (v) => (pr = v)], ['padding-bottom', (v) => (pb = v)], ['padding-left', (v) => (pl = v)]]) if (px(d[k]) !== null) set(px(d[k]));
  const w = Math.max(px(d.width) ?? 0, px(d['min-width']) ?? 0);
  const h = Math.max(px(d.height) ?? 0, px(d['min-height']) ?? 0);
  const fs = px(d['font-size']) ?? 0;
  const lh = px(d['line-height']);
  return { w: w || pl + pr, h: h || pt + pb + (lh ?? fs), detail: `width/min-width=${w}px，height/min-height=${h}px，padding=${pt}/${pr}/${pb}/${pl}px，font-size=${fs}px，line-height=${lh === null ? '未声明' : lh + 'px'}` };
}

// ───────── 纯文本取值（C6）─────────
function closeBrace(src, open) { // 从 open（'{'）起配对扫描，跳过字符串 / 模板串 / 注释 / 正则字面量
  const quotedEnd = (i, q) => { for (i++; i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === q) return i + 1; } return src.length; };
  let depth = 0, i = open;
  while (i < src.length) {
    const ch = src[i], nx = src[i + 1];
    if (ch === '/' && nx === '/') { i = src.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (ch === '/' && nx === '*') { i = src.indexOf('*/', i + 2); if (i < 0) return -1; i += 2; continue; }
    if (ch === "'" || ch === '"') { i = quotedEnd(i, ch); continue; }
    if (ch === '`') { for (i++; i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === '`') break; else if (src[i] === '$' && src[i + 1] === '{') { const end = closeBrace(src, i + 1); if (end < 0) return -1; i = end; } } i++; continue; }
    if (ch === '/' && /[=(:,[!&|?{}\n;]/.test((src.slice(0, i).replace(/\s+$/, '')).slice(-1) || '\n')) { for (i++; i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === '[') { i = src.indexOf(']', i); if (i < 0) return -1; } else if (src[i] === '/') break; } i++; continue; }
    if (ch === '{' || ch === '(' || ch === '[') depth++;
    else if (ch === '}' || ch === ')' || ch === ']') { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}
function objectAfter(src, marker) { // marker 之后第一个 '{' 起的对象字面量求值结果
  const at = src.indexOf(marker);
  if (at < 0) throw new Error('未找到 ' + marker);
  const open = src.indexOf('{', at + marker.length);
  const close = closeBrace(src, open);
  if (open < 0 || close < 0) throw new Error(marker + ' 之后的对象字面量括号不配对');
  return new Function('return (' + src.slice(open, close + 1) + ')')();
}
const CJK = /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;

// ═══════════ C2 诱导浮条（components/onboarding/OnboardingHost.vue）═══════════
const ONBOARDING = 'components/onboarding/OnboardingHost.vue';
const BARS = [['ob-guide', '/'], ['ob-urge', '/pay/mx'], ['ob-boost', '/']];
const bar = (s, cls) => { const el = byClass(s, cls)[0]; assert.ok(el, ONBOARDING + ' 未找到 .' + cls); return el; };
/** 三条浮条各自的显隐标识符，去掉三条共有、不具区分度的（如 st）。
 *  只取该条自己的 v-if / v-else-if 表达式——完整链里含有前序分支取反，会把别的条的标识符也带进来 */
function barIds(s) {
  const each = BARS.map(([cls]) => identifiers(s, ownExpression(bar(s, cls))));
  const common = [...each[0]].filter((id) => each.every((set) => set.has(id)));
  return each.map((set) => [...set].filter((id) => !common.includes(id)));
}
const touches = (ids, extra, text) => { const re = new RegExp(`(^|[^\\w$])(${ids.concat(extra).map(esc).join('|')})(?![\\w$])`); return re.test(text); };

// ───────── C4 场景与查找 ─────────
const GUEST = { login: false, loading: false, error: false };
const USER = { login: true, loading: false, error: false };
const elementLabel = (el) => el.tag + '.' + (((staticAttr(el, 'class') || {}).value || {}).content || '');
/** 未登录引导：van-empty（description 引用 common.login_to_view）及其内文案为 login.title、带点击处理的按钮 */
function loginGuide(s) {
  const empties = elements(s.template).filter((el) => el.tag === 'van-empty' && quoted('common.login_to_view').test(descriptionOf(el)));
  return { empties, buttons: empties.map((el) => elements(el).filter((b) => /^(van-button|button)$/.test(b.tag) && clickOf(b) && refs(b, 'login.title'))) };
}
const emptiesWith = (s, key) => elements(s.template).filter((el) => el.tag === 'van-empty' && quoted(key).test(descriptionOf(el)));
const LENGTHY = /\.length|\[\s*0\s*\]|\.at\(\s*0\s*\)/; // 「数组非空 / 取首条」的写法
/** 公告条：使用 home.notice_top_win 的插值；同时包住公告与音量图标的元素；其中带「数组长度」条件的 */
function noticeParts(s) {
  const notices = [];
  (function w(n) { if (n.type === 5 && /home\.notice_top_win/.test(n.content.content)) notices.push(n); for (const c of n.children || []) w(c); })(s.template);
  const withIcon = [];
  for (let a = (notices[0] || {}).parent; a && a.type === 1; a = a.parent) if (elements(a).some((el) => el.tag === 'van-icon')) withIcon.push(a);
  const conditional = withIcon.filter((a) => conditions(a).some((c) => LENGTHY.test(expand(s, c))));
  return { notices, withIcon, conditional };
}

test('C2 T+0 弹窗按钮「Abrir tu primera caja」跳 / 而不是 /shop', () => {
  const s = sfc(ONBOARDING);
  const splash = byClass(s, 'ob-splash')[0];
  assert.ok(splash, '未找到 .ob-splash（T+0 弹窗）');
  const btn = elements(splash).find((el) => (hasClass(el, 'ob-btn') || /primera caja/i.test(subtree(el))) && clickOf(el));
  assert.ok(btn, 'T+0 弹窗里找不到带点击处理的主按钮');
  const routes = routesPushed(closure(s, clickOf(btn).exp.content));
  assert.ok(routes.includes('/'), `主按钮应跳 /，实际解析到 ${JSON.stringify(routes)}`);
  assert.ok(!routes.includes('/shop'), `主按钮仍在跳 /shop（实物商店）：${JSON.stringify(routes)}`);
});

for (const [cls, route] of BARS) {
  test(`C2 ${cls}：点击条身执行主动作，跳 ${route}`, () => {
    const s = sfc(ONBOARDING);
    const click = clickOf(bar(s, cls));
    assert.ok(click, `.${cls} 条身没有 @click（点击无动作）`);
    const routes = routesPushed(closure(s, click.exp.content));
    assert.ok(routes.includes(route), `.${cls} 点击应跳 ${route}，实际解析到 ${JSON.stringify(routes)}`);
    assert.ok(!routes.includes('/shop'), `.${cls} 点击仍在跳 /shop`);
  });
}

test('C2 关闭按钮 .ob-mini 用 @click.stop：关闭不冒泡到条身主动作', () => {
  // 契约（裁决第 9 条）写明 .ob-mini 须 @click.stop——否则同一次点击既关闭又触发条身跳转
  const s = sfc(ONBOARDING);
  for (const [cls] of BARS) {
    const minis = elements(bar(s, cls)).filter((el) => hasClass(el, 'ob-mini'));
    assert.ok(minis.length >= 1, `.${cls} 内未找到关闭按钮 .ob-mini`);
    for (const m of minis) {
      const click = clickOf(m);
      assert.ok(click, `.${cls} 的 .ob-mini 没有点击处理`);
      assert.ok(modifiersOf(click).includes('stop'), `.${cls} 的 .ob-mini 应写 @click.stop（现修饰符 ${JSON.stringify(modifiersOf(click))}）`);
    }
  }
});

test('C2 三条浮条各有一个 10000ms 的 setTimeout，回调（含其调用的方法）改写该条的显隐状态', (t) => {
  const s = sfc(ONBOARDING);
  const timers = setTimeouts(s);
  const ten = timers.filter((x) => x.ms === 10000);
  t.diagnostic('脚本内定时器：' + (timers.map((x) => `${x.ms}ms`).join('、') || '无'));
  assert.ok(ten.length >= 1, `未见 10000ms 的 setTimeout（现有定时器：${timers.map((x) => x.ms + 'ms').join('、') || '无'}）`);
  const ids = barIds(s);
  const missing = BARS.filter(([cls], i) => !ten.some((x) => touches(ids[i], [cls.slice(3)], closure(s, x.cb)))).map(([cls]) => cls);
  assert.deepStrictEqual(missing, [], `以下浮条没有 10000ms 定时器去改写它的显隐状态：${missing.join('、')}`);
});

test('C2 组件卸载时清理定时器（beforeUnmount / unmounted 里 clearTimeout）', () => {
  const s = sfc(ONBOARDING);
  assert.ok(unmountHooks(s).length >= 1, '未定义 beforeUnmount / unmounted（或 onBeforeUnmount / onUnmounted）钩子');
  assert.ok(unmountClearsTimers(s), '卸载钩子里没有 clearTimeout / clearInterval（含其调用的方法）');
});

test('C2 关闭按钮 .ob-mini 触控区 ≥ 32×32px（三条浮条逐一量）', (t) => {
  const s = sfc(ONBOARDING);
  const bad = [];
  BARS.forEach(([cls]) => {
    const box = hitBox(barDecls(s, cls).mini);
    t.diagnostic(`${cls}：静态可保证 ${box.w}×${box.h}px（${box.detail}）`);
    if (box.w < 32 || box.h < 32) bad.push(`${cls}：静态可保证的触控区仅 ${box.w}×${box.h}px（${box.detail}）`);
  });
  assert.deepStrictEqual(bad, [], '关闭按钮触控区不足：\n  ' + bad.join('\n  '));
});

test('C2 关闭按钮 ✕ 不得靠降低 opacity 弱化：字形对条底的有效对比度 ≥ 4.5（三条浮条逐一算）', (t) => {
  const s = sfc(ONBOARDING);
  const bad = [];
  BARS.forEach(([cls]) => {
    const { bar: barRule, mini } = barDecls(s, cls);
    const bgRaw = barRule['background-color'] || barRule.background;
    const glyphRaw = mini.color && !/^(inherit|currentcolor)$/i.test(mini.color) ? mini.color : barRule.color;
    if (!bgRaw || /gradient|url\(|image/.test(bgRaw)) throw new Error(`.${cls} 的背景不是可静态计算的纯色：${bgRaw}（需真实浏览器度量）`);
    if (!glyphRaw) throw new Error(`.${cls} 的文字色无法确定（.ob-mini 与条身都未声明 color）`);
    const bg = resolveColor(bgRaw);
    const opacity = mini.opacity === undefined ? 1 : Number(mini.opacity);
    const effective = opacity >= 1 ? resolveColor(glyphRaw) : mix(resolveColor(glyphRaw), bg, opacity);
    const ratio = contrast(effective, bg);
    t.diagnostic(`${cls}：✕ ${resolveColor(glyphRaw)} · opacity ${opacity} · 条底 ${bg} → 有效对比度 ${ratio.toFixed(2)}:1`);
    if (ratio < 4.5) bad.push(`.${cls}：✕ 字形 ${resolveColor(glyphRaw)}，opacity ${opacity}，条底 ${bg} → ${ratio.toFixed(2)}:1 < 4.5`);
  });
  assert.deepStrictEqual(bad, [], '关闭按钮字形对比度不达标：\n  ' + bad.join('\n  '));
});

test('C2 boost 持久化：关闭与自动收起都写 ob_dismissed_boost=1，且初始化时读回该键并参与 boost 条显隐', () => {
  const s = sfc(ONBOARDING);
  const KEY = 'ob_dismissed_boost';
  const writes = storageCalls(s, 'setItem').filter((c) => c.key === KEY);
  assert.ok(writes.length >= 1, `脚本里没有 localStorage.setItem('${KEY}', …)`);
  const valueOf = (w) => (w.node.arguments[1] ? s.code.slice(w.node.arguments[1].start, w.node.arguments[1].end) : '');
  assert.ok(writes.some((w) => /^(['"])1\1$/.test(valueOf(w))), `写入值应为字符串 '1'，实际 ${JSON.stringify(writes.map(valueOf))}`);
  // 关闭路径：.ob-boost 内 .ob-mini 的点击处理
  const mini = elements(bar(s, 'ob-boost')).find((el) => hasClass(el, 'ob-mini'));
  const close = mini && clickOf(mini);
  assert.ok(close, '.ob-boost 内未找到带点击处理的 .ob-mini');
  assert.ok(writes.some((w) => writeReachableFrom(s, close.exp.content, w)), '关闭 boost 条的点击处理没有（直接或经其调用的方法）写入 ob_dismissed_boost');
  // 自动收起路径：boost 的 10000ms 定时器
  const ids = barIds(s)[2];
  const auto = setTimeouts(s).filter((x) => x.ms === 10000 && touches(ids, ['boost'], closure(s, x.cb)));
  assert.ok(auto.some((x) => writes.some((w) => writeReachableFrom(s, x.cb, w))), 'boost 条的 10000ms 自动收起没有写入 ob_dismissed_boost');
  // 读回：getItem('ob_dismissed_boost') 喂给的状态须出现在 boost 条的显隐条件里（刷新后才压得住）
  const read = storageCalls(s, 'getItem').find((c) => c.key === KEY);
  assert.ok(read, `脚本里没有读回 localStorage.getItem('${KEY}')（刷新后 boost 条会重现）`);
  const names = namesAround(read);
  assert.ok(names.some((n) => ids.includes(n)), `ob_dismissed_boost 读回后赋给 ${JSON.stringify(names)}，都不在 boost 条的显隐条件 ${JSON.stringify(conditions(bar(s, 'ob-boost')))} 里`);
});

test('C2 guide / urge 不做持久化：除 boost 的 ob_dismissed_boost 与既有 T+0 的 ob_splash_shown 外不写任何存储键', () => {
  const s = sfc(ONBOARDING);
  const PREEXISTING = new Set(['ob_dismissed_boost', 'ob_splash_shown']); // ob_splash_shown 是 T+0 弹窗的既有会话标记，不属于三条浮条
  const bad = storageCalls(s, 'setItem').filter((c) => !PREEXISTING.has(c.key)).map((c) => `${c.store}.setItem(${c.key === null ? '<动态键>' : c.key})`);
  assert.deepStrictEqual(bad, [], `guide / urge 不应写任何持久化键：\n  ${bad.join('\n  ')}`);
});

// ═══════════ C3 充值页占位（views/pay/PayMx.vue）═══════════
test('C3 PayMx.vue：limitText() 无上限时返回空串（不再输出占位符），有上限时仍显示上限', () => {
  const s = sfc('views/pay/PayMx.vue');
  assert.ok(s.fns.limitText, 'PayMx.vue 的 methods 里找不到 limitText()');
  const limitText = new Function(`return ({${s.fns.limitText}}).limitText`)();
  const self = { fmt: (minor) => 'MX$' + minor };
  const leftover = [{}, { max_mx: 0 }, { max_mx: null }, { max_mx: undefined }].map((c) => limitText.call(self, c)).filter((v) => v !== '');
  assert.deepStrictEqual(leftover, [], `无上限时 limitText() 应返回空串，实际返回 ${JSON.stringify(leftover)}`);
  assert.strictEqual(limitText.call(self, { max_mx: 5000000 }), '≤ MX$5000000', '有上限时应仍然显示上限（既有行为不回退）');
  assert.ok(/limitText\s*\(/.test(subtree(s.template)), '模板不再调用 limitText()（通道上限渲染丢失）');
});

// ═══════════ C4 游客 / 空态 ═══════════
test('C4 Welfare.vue：.room-controls 内没有常驻重试按钮，「Crear sala」保留', () => {
  const s = sfc('views/Welfare.vue');
  const bars = byClass(s, 'room-controls');
  assert.strictEqual(bars.length, 1, '.room-controls 应恰好一个');
  assert.ok(refs(bars[0], 'welfare.create_room'), '.room-controls 内未找到「Crear sala」按钮（welfare.create_room）');
  assert.ok(!refs(bars[0], 'common.retry'), '.room-controls 内仍有常驻的重试按钮（common.retry）');
});

test('C4 Welfare.vue：游客看到登录引导，不再落到网络错误空态；登录后的 error 态仍是 network_error + 重试', () => {
  const s = sfc('views/Welfare.vue');
  const { empties, buttons } = loginGuide(s);
  assert.ok(empties.length >= 1 && buttons.some((b) => b.length >= 1), '未找到「van-empty(common.login_to_view) + login.title 登录按钮」的未登录引导');
  const routes = routesPushed(closure(s, clickOf(buttons.flat()[0]).exp.content));
  assert.ok(routes.includes('/login'), `登录按钮应跳 /login，实际解析到 ${JSON.stringify(routes)}`);
  expectRender(s, empties[0], GUEST, true, '游客应看到登录引导');
  expectRender(s, empties[0], USER, false, '登录后不应再显示登录引导');
  const errs = emptiesWith(s, 'common.network_error');
  assert.ok(errs.length >= 1, '未找到 description 引用 common.network_error 的 <van-empty>');
  for (const el of errs) {
    expectRender(s, el, { login: true, loading: false, error: true }, true, '登录后请求失败应显示网络错误空态');
    expectRender(s, el, GUEST, false, '游客不应看到网络错误空态');
    assert.ok(elements(el).some((b) => clickOf(b) && refs(b, 'common.retry')), '网络错误空态内未找到带点击处理的重试按钮（common.retry）');
  }
});

test('C4 Welfare.vue：未登录时不请求 /welfare_room/list', () => {
  const g = requestGuarded(sfc('views/Welfare.vue'), '/welfare_room/list');
  assert.ok(g.ok, '游客态仍可能发出 /welfare_room/list 请求：' + g.why);
});

test('C4 Warehouse.vue：未登录显示同款登录引导，空仓库提示只在登录后出现', () => {
  const s = sfc('views/Warehouse.vue');
  const { empties, buttons } = loginGuide(s);
  assert.ok(empties.length >= 1 && buttons.some((b) => b.length >= 1), '未找到「van-empty(common.login_to_view) + login.title 登录按钮」的未登录引导');
  const routes = routesPushed(closure(s, clickOf(buttons.flat()[0]).exp.content));
  assert.ok(routes.includes('/login'), `登录按钮应跳 /login，实际解析到 ${JSON.stringify(routes)}`);
  expectRender(s, empties[0], GUEST, true, '游客应看到登录引导');
  expectRender(s, empties[0], USER, false, '登录后不应再显示登录引导');
  const warehouseEmpty = emptiesWith(s, 'Warehouse.warehouse_empty');
  assert.ok(warehouseEmpty.length >= 1, '未找到 description 引用 Warehouse.warehouse_empty 的 <van-empty>');
  for (const el of warehouseEmpty) {
    expectRender(s, el, GUEST, false, '游客不应看到「空仓库」提示（应由登录引导替代）');
    expectRender(s, el, USER, true, '登录后仓库为空应显示空仓库提示');
  }
});

test('C4 Home.vue：公告条读 /campaign/leaderboard，受数组长度条件控制，不再引用 home.notice_won', () => {
  const s = sfc('views/Home.vue');
  assert.ok(!/home\.notice_won/.test(s.source), 'Home.vue 仍在引用 home.notice_won');
  const gets = [];
  walk(s.ast, (n) => { if (n.type === 'CallExpression' && /\.get$/.test(calleeName(n.callee)) && /campaign\/leaderboard/.test(argText(s, n))) gets.push(calleeName(n.callee)); });
  assert.ok(gets.length >= 1, 'Home.vue 脚本里没有 api.get(\'/campaign/leaderboard\')');
  const { notices, withIcon, conditional } = noticeParts(s);
  assert.ok(notices.length >= 1, 'Home.vue 模板里没有使用 home.notice_top_win');
  for (const n of notices) {
    const text = expand(s, n.content.content);
    assert.ok(/\bwho\b/.test(text) && /\bprize\b/.test(text), `公告文案须传 who / prize 参数：${n.content.content.trim()}`);
    assert.ok(LENGTHY.test(text), `公告文案的 who / prize 应取自榜单首条（top[0]）：${n.content.content.trim()}`);
  }
  // 整条隐藏的前提：公告文案与音量图标在同一个带「数组长度」条件的元素里
  assert.ok(withIcon.length >= 1, '公告文案之外找不到包含图标的容器元素');
  assert.ok(conditional.length >= 1, `公告条容器 ${withIcon.map(elementLabel).join(' / ')} 的条件里没有数组长度判断：${JSON.stringify(withIcon.map(conditions))}`);
  expectRender(s, conditional[0], { login: true }, false, '榜单为空时整条公告（含图标与容器）应隐藏');
  expectRender(s, conditional[0], { login: true, truthyRefs: true, nonEmptyArrays: true }, true, '榜单有数据时公告条应显示');
});

test('C4 BrLobby.vue：无房间时 hero 区以 br.no_rooms 取代「QUEDAN …」与「Premio actual: …」', () => {
  const s = sfc('views/battle-royale/BrLobby.vue');
  const hero = byClass(s, 'hero')[0];
  assert.ok(hero, '未找到 .hero');
  const noRooms = innermost(s, (el) => elements(hero).includes(el) && refs(el, 'br.no_rooms')); // 最内层：hero 容器本身不含条件，不能拿来断言
  assert.ok(noRooms.length >= 1, 'hero 区未使用 br.no_rooms');
  const quedan = innermost(s, (el) => /QUEDAN/.test(subtree(el)));
  const pot = innermost(s, (el) => /Premio actual/.test(subtree(el)));
  assert.ok(quedan.length >= 1 && pot.length >= 1, '未找到「QUEDAN …」/「Premio actual: …」元素（结构已变，需同步本断言）');
  const EMPTY = { login: true }, FULL = { login: true, nonEmptyArrays: true };
  for (const el of noRooms) { expectRender(s, el, EMPTY, true, '无房间时应显示 br.no_rooms'); expectRender(s, el, FULL, false, '有房间时应隐藏 br.no_rooms'); }
  for (const el of [...quedan, ...pot]) { expectRender(s, el, EMPTY, false, '无房间时不应再显示占位数字'); expectRender(s, el, FULL, true, '有房间时应恢复显示'); }
});

// ═══════════ C6 应用名 ═══════════
test('C6 PWA manifest（vite.config.js）：name / short_name / description / lang 符合契约', () => {
  const manifest = objectAfter(fs.readFileSync(path.join(H5, 'vite.config.js'), 'utf8'), 'manifest:');
  assert.strictEqual(manifest.name, 'Caja Misteriosa MX');
  assert.strictEqual(manifest.short_name, 'Caja MX');
  assert.strictEqual(manifest.lang, 'es-MX');
  const d = manifest.description;
  assert.ok(typeof d === 'string' && d.trim(), 'manifest.description 缺失或为空');
  assert.ok(!CJK.test(d), `manifest.description 仍含中文：${d}`);
  assert.ok(!/v6max/i.test([manifest.name, manifest.short_name, d].join(' ')), 'manifest 仍残留上游代号 V6MAX');
});

test('C6 index.html：<title> 为 Caja Misteriosa MX', () => {
  const html = fs.readFileSync(path.join(H5, 'index.html'), 'utf8');
  const m = /<title>([^<]*)<\/title>/i.exec(html);
  assert.ok(m, 'index.html 没有 <title>');
  assert.strictEqual(m[1].trim(), 'Caja Misteriosa MX');
  const desc = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(html);
  if (desc) assert.ok(!CJK.test(desc[1]), 'index.html 的 description meta 仍含中文：' + desc[1]);
});

test('C6 public/offline.html 不含任何中文字符', () => {
  const html = fs.readFileSync(path.join(H5, 'public/offline.html'), 'utf8');
  const hits = html.match(new RegExp(CJK.source, 'g')) || [];
  assert.deepStrictEqual([...new Set(hits)], [], 'offline.html 仍含中文字符');
});
