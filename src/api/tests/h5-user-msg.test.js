// LOOP-K N28（G-83）：H5 直弹后端 msg 的静态扫描。
// 命中 = 对名为 msg 的属性的成员访问出现在弹窗族实参或模板插值/属性绑定里，且不在
// userFacingMsg(…) / smsErrMsg(…) 的实参里。用语法树做，不用正则。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5SRC = path.resolve(__dirname, '../../h5/src');
const load = (m) => require(require.resolve(m, { paths: [path.resolve(__dirname, '../../h5')] }));
const sfc = load('@vue/compiler-sfc');
const babelParse = load('@babel/parser').parse;
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport', 'jsx'] };

const POPUP_FNS = new Set(['showToast', 'showSuccessToast', 'showFailToast', 'showDialog', 'showConfirmDialog', 'notify', '$toast', 'Toast']);

function walk(node, cb, parentProp = null) {
  if (!node || typeof node !== 'object') return;
  cb(node, parentProp);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, cb, k)); else if (v && typeof v.type === 'string') walk(v, cb, k);
  }
}

// 是否处于 userFacingMsg(...) / smsErrMsg(...) 的实参里
function insideWhitelistedCall(node) {
  // 通过父链判断：walk 时无法直接拿父节点——用替代法：先收集白名单调用的实参节点集合
  return null;
}

function collectWhitelistArgs(ast) {
  const set = new Set();
  walk(ast, (n) => {
    if (n.type !== 'CallExpression') return;
    const callee = n.callee;
    const name = callee.type === 'Identifier' ? callee.name
      : callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier' ? callee.property.name
      : null;
    if (name === 'userFacingMsg' || name === 'smsErrMsg') {
      for (const a of n.arguments) walk(a, (x) => set.add(x));
    }
  });
  return set;
}

function scanScript(src) {
  const ast = babelParse(src, BABEL);
  const whitelist = collectWhitelistArgs(ast);
  const hits = [];
  const isMsgMember = (n) => n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && n.property.name === 'msg';
  walk(ast, (n, parentProp) => {
    if (n.type !== 'CallExpression') return;
    const callee = n.callee;
    const name = callee.type === 'Identifier' ? callee.name
      : callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier' && callee.property.name === '$toast' ? '$toast'
      : callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier' ? callee.property.name
      : null;
    if (!POPUP_FNS.has(name)) return;
    for (const a of n.arguments) {
      walk(a, (x) => {
        if (isMsgMember(x) && !whitelist.has(x)) hits.push(x);
      });
    }
  });
  return hits;
}

function scanTemplate(templateSrc) {
  // 模板插值 {{ expr }} 与属性绑定 :x="expr" 里的 .msg 成员访问
  const hits = [];
  // {{ ... }} 插值
  for (const m of templateSrc.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
    if (/\.msg\b/.test(m[1]) && !/userFacingMsg\s*\(/.test(m[1]) && !/smsErrMsg\s*\(/.test(m[1])) hits.push({ kind: 'interp', snippet: m[1].trim().slice(0, 60) });
  }
  // :prop="expr" 绑定（含 :message=）
  for (const m of templateSrc.matchAll(/:[\w-]+="([^"]*)"/g)) {
    if (/\.msg\b/.test(m[1]) && !/userFacingMsg\s*\(/.test(m[1]) && !/smsErrMsg\s*\(/.test(m[1])) hits.push({ kind: 'bind', snippet: m[1].slice(0, 60) });
  }
  return hits;
}

function listFiles(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) listFiles(full, out);
    else if (name.endsWith('.vue') || name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('N28 ① 扫描真实 src/h5/src：直弹 .msg 与模板 .msg 命中数为 0', () => {
  const files = listFiles(H5SRC);
  const all = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    if (f.endsWith('.vue')) {
      const { descriptor, errors } = sfc.parse(src, { filename: path.basename(f) });
      if (!errors.length) {
        if (descriptor.script) for (const h of scanScript(descriptor.script.content)) all.push({ file: path.relative(H5SRC, f), kind: 'script', line: src.slice(0, h.start).split('\n').length });
        if (descriptor.scriptSetup) for (const h of scanScript(descriptor.scriptSetup.content)) all.push({ file: path.relative(H5SRC, f), kind: 'script', line: src.slice(0, h.start).split('\n').length });
        for (const h of scanTemplate(descriptor.template ? descriptor.template.content : '')) all.push({ file: path.relative(H5SRC, f), ...h });
      } else {
        // 解析失败的 .vue 跳过语法树路径，退回模板正则
        for (const h of scanTemplate(src)) all.push({ file: path.relative(H5SRC, f), ...h });
      }
    } else {
      for (const h of scanScript(src)) all.push({ file: path.relative(H5SRC, f), kind: 'script', line: src.slice(0, h.start).split('\n').length });
    }
  }
  assert.deepStrictEqual(all, [], '直弹 .msg 应为 0，实际：' + JSON.stringify(all.slice(0, 8)));
});

// ───────── 夹具双向自测（内联） ─────────
const MUST_HIT = [
  { name: '单行 showToast(r.msg)', src: `import { showToast } from 'vant'\nexport function f(r) { showToast(r.msg) }`, expect: 1 },
  { name: 'showToast(res.msg || t(x))', src: `import { showToast } from 'vant'\nexport function f(res, t) { showToast(res.msg || t('x')) }`, expect: 1 },
  { name: '跨行 showDialog({ title, message: r.msg })', src: `import { showDialog } from 'vant'\nexport function f(r, t) {\n  showDialog({\n    title: t('x'),\n    message: r.msg,\n  })\n}`, expect: 1 },
  { name: 'this.$toast(e.response.data.msg)', src: `import { Toast } from 'vant'\nexport default { methods: { f(e) { this.$toast(e.response.data.msg) } } }`, expect: 1 },
  { name: '模板插值 {{ item.msg }}', template: `<div>{{ item.msg }}</div>`, expect: 1 },
  { name: '<van-dialog :message="res.msg">', template: `<van-dialog :message="res.msg"></van-dialog>`, expect: 1 },
];
const MUST_NOT_HIT = [
  { name: 'showToast(userFacingMsg(r.msg))', src: `import { showToast } from 'vant'\nexport function f(r) { showToast(userFacingMsg(r.msg)) }` },
  { name: 'showToast(smsErrMsg(r.msg))', src: `import { showToast } from 'vant'\nexport function f(r) { showToast(smsErrMsg(r.msg)) }` },
  { name: 'showToast(userFacingMsg(error.response?.data?.msg))', src: `import { showToast } from 'vant'\nexport function f(error) { showToast(userFacingMsg(error.response?.data?.msg)) }` },
  { name: 'showToast(r.message)', src: `import { showToast } from 'vant'\nexport function f(r) { showToast(r.message) }` },
  { name: 'showToast(r.msg_count)', src: `import { showToast } from 'vant'\nexport function f(r) { showToast(r.msg_count) }` },
  { name: 'const m = r.msg（只赋值不外显）', src: `import { showToast } from 'vant'\nexport function f(r) { const m = r.msg; showToast('x') }` },
];

for (const c of MUST_HIT) {
  test('N28 ② 必须报出：' + c.name, () => {
    if (c.template !== undefined) {
      assert.strictEqual(scanTemplate(c.template).length, c.expect, JSON.stringify(scanTemplate(c.template)));
    } else {
      assert.strictEqual(scanScript(c.src).length, c.expect, JSON.stringify(scanScript(c.src)));
    }
  });
}
for (const c of MUST_NOT_HIT) {
  test('N28 ② 不得报：' + c.name, () => {
    if (c.template !== undefined) {
      assert.strictEqual(scanTemplate(c.template).length, 0);
    } else {
      assert.strictEqual(scanScript(c.src).length, 0);
    }
  });
}
