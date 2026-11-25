// h5-undef-check 自测：脚本未导入引用 / 模板未注册组件 / Options API 实例属性 / 死文件降级
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { check, checkFile } = require('../scripts/h5-undef-check');

function tmpDir(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'undef-'));
  for (const [name, src] of Object.entries(files)) {
    const p = path.join(root, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, src);
  }
  return root;
}
const rm = (root) => fs.rmSync(root, { recursive: true, force: true });

test('script setup 用了未导入的标识符（fmtMinor / computed / $t）→ 脚本未定义', () => {
  const r = checkFile(`<template><div>{{ fmtMinor(1) }}</div></template>
<script setup>
import { ref } from 'vue'
const a = ref(1)
const b = computed(() => a.value)
const c = $t('x.y')
void fmtMinor; void b; void c
</script>`, 'Bad.vue');
  assert.deepStrictEqual(r.undef.map((x) => x.split('@')[0]).sort(), ['$t', 'computed', 'fmtMinor']);
});

test('模板引用了 script setup 未定义的变量 → 模板引用未定义', () => {
  const r = checkFile(`<template><div>{{ mxDialog.show }}</div></template>
<script setup>
import { ref } from 'vue'
const ok = ref(1)
void ok
</script>`, 'Bad2.vue');
  assert.deepStrictEqual(r.ctxUnknown, ['mxDialog']);
});

test('script setup 模板里未引入的自定义组件 → 未注册组件；已引入/全局/van-/内置不报', () => {
  const r = checkFile(`<template><div><RecycleDialog /><WelcomeStack /><PwaInstallPrompt /><van-button /><router-view /></div></template>
<script setup>
import RecycleDialog from './RecycleDialog.vue'
void RecycleDialog
</script>`, 'Bad3.vue');
  assert.deepStrictEqual(r.unregistered, ['WelcomeStack']);
});

test('Options API：props/data/computed/methods 与 components 注册均不报；未定义的报', () => {
  const good = checkFile(`<template><div :title="expiredText">{{ mmss }}<countdown /></div></template>
<script>
import Countdown from './Countdown.vue'
export default {
  components: { Countdown },
  props: { until: Number, expiredText: { type: String, default: 'x' } },
  data() { return { now: 1 } },
  computed: { mmss() { return String(this.now) } },
  methods: { onError() { this.$t('a.b') } },
}
</script>`, 'Good.vue');
  assert.deepStrictEqual(good.ctxUnknown, []);
  assert.deepStrictEqual(good.unregistered, []);
  const bad = checkFile(`<template><div>{{ notDefined }}<el-button /></div></template>
<script>
export default { props: ['a'], data() { return { b: 1 } } }
</script>`, 'Bad4.vue');
  assert.deepStrictEqual(bad.ctxUnknown, ['notDefined']);
  assert.deepStrictEqual(bad.unregistered, ['el-button']);
});

test('模板里 $t/$router/$formatCurrency 与 mxMoney 全局属性 → 不报（脚本里 $t 才报）', () => {
  const r = checkFile(`<template><button @click="$router.push('/')">{{ $t('a.b') }}{{ $formatCurrency(1) }}{{ mxMoney(2) }}</button></template>
<script setup>
</script>`, 'Globals.vue');
  assert.deepStrictEqual(r.ctxUnknown, []);
  assert.deepStrictEqual(r.undef, []);
});

test('自身无法编译：被引用 → 判失败；全站零引用 → 降级为死文件提示', () => {
  const broken = `<script setup>export function useThing() {}</script><template><div /></template>`;
  const dead = tmpDir({ 'Broken.vue': broken, 'Other.vue': `<template><div /></template><script setup>const a = 1; void a</script>` });
  try {
    const r1 = check(dead);
    assert.strictEqual(r1.bad.length, 0);
    assert.strictEqual(r1.dead.length, 1);
  } finally { rm(dead); }
  const used = tmpDir({ 'Broken.vue': broken, 'Other.vue': `<template><Broken /></template><script setup>import Broken from './Broken.vue'; void Broken</script>` });
  try {
    const r2 = check(used);
    assert.strictEqual(r2.bad.length, 1);
    assert.ok(r2.bad[0].parseErrors.length > 0);
  } finally { rm(used); }
});

test('两段 script 并存：setup 段引用普通段顶层声明不报', () => {
  const r = checkFile(`<template><div /></template>
<script>
export const KEY = 'k'
</script>
<script setup>
const k = KEY
void k
</script>`, 'Both.vue');
  assert.deepStrictEqual(r.undef, []);
});
