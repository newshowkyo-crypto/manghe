// L01：h5-ref-check 回归网自测
// 覆盖：未导入必报 / 正常 import 不报 / 动态解构导入不报 / 模板全局不报 / 模板裸调必报
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { check } = require('../scripts/h5-ref-check');

function mkTmp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'h5ref-'));
  fs.mkdirSync(path.join(root, 'utils'), { recursive: true });
  fs.mkdirSync(path.join(root, 'views'), { recursive: true });
  fs.writeFileSync(path.join(root, 'utils', 'money.js'),
    'export function fmtMinor(cents) { return String(cents) }\nexport function toMinor(v) { return v }\n');
  fs.writeFileSync(path.join(root, 'utils', 'i18n.js'),
    'export function localeForCountry(c) { return c }\n');
  return root;
}

test('h5-ref-check：未导入的 script 调用 → 1 条 script 类问题', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'Bad.vue'),
    '<template><div>{{ fmt(cents) }}</div></template>\n<script>\nexport default { methods: { fmt(cents) { return fmtMinor(cents) } } }\n</script>\n');
  const { problems } = check(root);
  assert.strictEqual(problems.length, 1, JSON.stringify(problems));
  assert.ok(problems[0].includes('script 调用 fmtMinor()'));
  fs.rmSync(root, { recursive: true, force: true });
});

test('h5-ref-check：正确 import 后不报', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'Good.vue'),
    '<template><div>{{ fmt(cents) }}</div></template>\n<script>\nimport { fmtMinor } from \'../../utils/money\'\nexport default { methods: { fmt(cents) { return fmtMinor(cents) } } }\n</script>\n');
  const { problems } = check(root);
  assert.deepStrictEqual(problems, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('h5-ref-check：混合导入（默认导入 + 具名导入写在一句）不报（Login.vue `import api, { userFacingMsg }` 误报回归）', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'Mixed.vue'),
    '<template><div>{{ fmt(cents) }}</div></template>\n<script>\nimport api, { fmtMinor } from \'../../utils/money\'\nexport default { methods: { fmt(cents) { return fmtMinor(cents) } } }\n</script>\n');
  const ns = mkTmp();
  fs.writeFileSync(path.join(ns, 'views', 'Ns.vue'),
    '<template><div>{{ fmt(cents) }}</div></template>\n<script setup>\nimport * as money, { fmtMinor as fm } from \'../../utils/money\'\nconst fmt = (cents) => fm(cents)\n</script>\n');
  assert.deepStrictEqual(check(root).problems, []);
  assert.deepStrictEqual(check(ns).problems, []);
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(ns, { recursive: true, force: true });
});

test('h5-ref-check：混合导入里没有这个名字时仍然报（放宽规则不能放过真没导入的调用）', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'MixedBad.vue'),
    '<template><div>{{ fmt(cents) }}</div></template>\n<script>\nimport api, { toMinor } from \'../../utils/money\'\nexport default { methods: { fmt(cents) { return fmtMinor(cents) } } }\n</script>\n');
  const { problems } = check(root);
  assert.strictEqual(problems.length, 1, JSON.stringify(problems));
  assert.ok(problems[0].includes('script 调用 fmtMinor()'));
  fs.rmSync(root, { recursive: true, force: true });
});

test('h5-ref-check：动态解构导入（const {x} = await import()）不报（router 误报回归）', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'lazy.js'),
    'const { localeForCountry, i18n } = await import(\'../utils/i18n\')\nexport function pick(c) { return localeForCountry(c) }\n');
  const { problems } = check(root);
  assert.deepStrictEqual(problems, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('h5-ref-check：行注释含 /* 的 URL 不吞后续 import（PayMx 误报回归）', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'Cmt.vue'),
    '<template><div>{{ fmt(c) }}</div></template>\n<script>\n'
    + "// MX 支付页：状态轮询（/api/pay/mx/*，J13 契约）\n"
    + "import { fmtMinor } from '../../utils/money'\n"
    + "export default { methods: { fmt(c) { return fmtMinor(c) }, x() { /* interceptor */ } } }\n"
    + '</script>\n');
  const { problems } = check(root);
  assert.deepStrictEqual(problems, [], JSON.stringify(problems));
  fs.rmSync(root, { recursive: true, force: true });
});

test('h5-ref-check：模板全局注入（mxMoney）不报；模板裸调未导入 → template 类问题', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'Tpl.vue'),
    '<template><div>{{ mxMoney(x) }} {{ fmtMinor(y) }}</div></template>\n<script>\nexport default { data() { return { x: 1, y: 2 } } }\n</script>\n');
  const { problems } = check(root);
  assert.strictEqual(problems.length, 1, JSON.stringify(problems));
  assert.ok(problems[0].includes('template 调用 fmtMinor()'));
  assert.ok(!problems.some((p) => p.includes('mxMoney')));
  fs.rmSync(root, { recursive: true, force: true });
});

test('h5-ref-check：方法值标识符简写 methods: { fmtMinor, } 不报（N33 回归）；移除简写行仍报', () => {
  const root = mkTmp();
  fs.writeFileSync(path.join(root, 'views', 'Shorthand.vue'),
    '<template><div>{{ fmtMinor(cents) }}</div></template>\n<script>\nimport { fmtMinor } from \'../../utils/money\'\nexport default { methods: { fmtMinor, } }\n</script>\n');
  assert.deepStrictEqual(check(root).problems, [], '标识符简写 methods 不报：' + JSON.stringify(check(root).problems));
  // 移除简写行（真没导入支撑）仍必须报——放宽规则不能放过真问题
  fs.writeFileSync(path.join(root, 'views', 'Shorthand.vue'),
    '<template><div>{{ fmtMinor(cents) }}</div></template>\n<script>\nexport default { methods: { other() {} } }\n</script>\n');
  const { problems } = check(root);
  assert.strictEqual(problems.length, 1, JSON.stringify(problems));
  assert.ok(problems[0].includes('template 调用 fmtMinor()'));
  fs.rmSync(root, { recursive: true, force: true });
});
