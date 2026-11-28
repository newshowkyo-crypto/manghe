// LOOP-N N03：/myOrders 错误深链静默空渲染闭合——未匹配路径 404 兜底行为测试。
// 卡面：为错误深链 /myOrders 增加明确 404 行为；不能改变 /order 正确路由和登录守卫。
// 做法：解析 router/index.js 与 NotFound.vue（官方编译器），用 vue-router 真实例解析求值
//       （内存 history），断言 /myOrders → NotFound、/order → MyOrders、needAuth 不受影响。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const H5SRC = path.join(H5, 'src');
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfcParse = load('@vue/compiler-sfc').parse;
const babelParse = load('@babel/parser').parse;

// ───────── 内存 router 工厂：真实 vue-router 求值（不走 app 挂载） ─────────
// token: 传字符串时 localStorage.getItem('token') 返回它（登录态，通过守卫）；null 模拟游客。
function buildRouter(initialPath, token = null) {
  const src = fs.readFileSync(path.join(H5SRC, 'router/index.js'), 'utf8');
  // 剥 import 语句（3 条），把名字声明成 mock
  const stripped = src
    .replace(/import \{ createRouter, createWebHashHistory \} from 'vue-router'/, "const { createRouter } = __vr;")
    .replace(/import \{ legacyDetail, legacyAddress \} from '\.\/legacy'/, "const { legacyDetail, legacyAddress } = __legacy;")
    .replace(/import \{ isLegacyGameplay \} from '\.\/legacy-gameplay'/, "const { isLegacyGameplay } = __legacyGp;");
  assert.ok(!/from 'vue-router'/.test(stripped), 'import 剥离完成');
  // createWebHashHistory → createMemoryHistory（内存求值）；import.meta.env（守卫读的开关）→ undefined 形态；
  // 懒加载组件 () => import('…') → 立即 resolved 的 stub（Node 无 Vite，解析只看 matched 形状）；
  // export default router → 捕获
  const patched = stripped
    .replace('createWebHashHistory()', '__vr.createMemoryHistory()')
    .replace('import.meta.env.V6_LEGACY_GAMEPLAY', '__legacyEnv')
    .replace(/\(\) => import\(([^)]+)\)/g, '(__stubComponent)')
    .replace('export default router', '__exported = router;');
  const ctx = { __vr: load('vue-router'), __exported: null, __legacyEnv: undefined };
  ctx.__stubComponent = () => Promise.resolve({ __stub: true, name: (arguments[0] || '').replace(/.*\/(\w+)\.vue.*/, '$1') });
  // legacy.js 与 legacy-gameplay.js 也是 ESM——转 CJS 形态求值
  ctx.__legacy = evalEsmFile(path.join(H5SRC, 'router/legacy.js'));
  ctx.__legacyGp = evalEsmFile(path.join(H5SRC, 'router/legacy-gameplay.js'));
  const fn = new Function('__vr', '__legacy', '__legacyGp', '__legacyEnv', '__stubComponent', '__localStorage', `
    let __exported;
    const localStorage = __localStorage;
    const window = { location: { search: '' }, dispatchEvent() {} };
    ${patched};
    return __exported;
  `);
  ctx.__exported = fn(ctx.__vr, ctx.__legacy, ctx.__legacyGp, ctx.__legacyEnv, ctx.__stubComponent, { getItem: (k) => (k === 'token' ? token : null), setItem() {}, removeItem() {} });
  return ctx.__exported;
}

/** ESM 文件 → { exports }（剥 export 关键字求值；无 import 依赖的纯函数文件） */
function evalEsmFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const patched = src.replace(/export function/g, 'function').replace(/export default (\w+);?/, '').replace(/export const/g, 'const');
  const fn = new Function(patched + `; return { ${[...patched.matchAll(/function (\w+)/g)].map((m) => m[1]).join(', ')} };`);
  return fn();
}

test('N03 (a) 真实 vue-router 解析：/myOrders（错误深链）命中 404 兜底路由（不再静默空渲染）', async () => {
  const router = buildRouter('/myOrders');
  // 注册守卫——模拟 push 失败即断言
  await router.push('/myOrders');
  await router.isReady();
  assert.strictEqual(router.currentRoute.value.name, 'notFound', `/myOrders 应解析到 notFound（实际 ${router.currentRoute.value.name}）`);
  assert.strictEqual(router.currentRoute.value.matched.length, 1, '命中 catch-all');
  assert.ok(router.currentRoute.value.matched[0].components.default, '404 路由绑定组件');
});

test('N03 (b) 正确路由不受影响：/order 登录态仍解析 MyOrders；游客被守卫重定向 login（原行为不变）', async () => {
  const router = buildRouter('/order', 'tok-n03');
  await router.push('/order');
  await router.isReady();
  assert.strictEqual(router.currentRoute.value.name, 'myOrders', '/order 登录态仍是 myOrders');
  const src = fs.readFileSync(path.join(H5SRC, 'router/index.js'), 'utf8');
  const needAuth = src.split('const needAuth')[1].split(']')[0];
  assert.ok(/'myOrders'/.test(needAuth), 'needAuth 保留 myOrders（登录守卫不变）');
  assert.ok(/\{ path: '\/order', name: 'myOrders', component: \(\) => import\('\.\.\/views\/MyOrders\.vue'\) \}/.test(src), '/order 路由定义原样');
  // 游客态：/order → login（守卫行为原样）
  const guest = buildRouter('/order', null);
  await guest.push('/order');
  await guest.isReady();
  assert.strictEqual(guest.currentRoute.value.name, 'login', '游客 /order → login（守卫原样）');
});

test('N03 (c) catch-all 不劫持既有路由与 legacy 重定向：抽查 5 条正常路径 + 1 条 legacy 深链（登录态）', async () => {
  const router = buildRouter('/', 'tok-n03');
  const expectations = [
    ['/', 'home'], ['/order', 'myOrders'], ['/balance', 'balance'],
    ['/pages/my/myOrder/index', 'myOrders'], // legacy 重定向到 /order
    ['/info/faq', 'faqIndex'],
  ];
  for (const [p, name] of expectations) {
    await router.push(p);
    await router.isReady();
    assert.strictEqual(router.currentRoute.value.name, name, `${p} → ${name}（实际 ${router.currentRoute.value.name}）`);
  }
  await router.push('/totally/unknown/deep/link');
  await router.isReady();
  assert.strictEqual(router.currentRoute.value.name, 'notFound', '任意未知深链 → notFound');
});

test('N03 (d) NotFound 视图组件形态：西语文案 + 返回首页按钮（van-empty/error 页而非空白）', () => {
  const file = path.join(H5SRC, 'views/NotFound.vue');
  assert.ok(fs.existsSync(file), 'views/NotFound.vue 存在');
  const source = fs.readFileSync(file, 'utf8');
  const { descriptor, errors } = sfcParse(source, { filename: 'NotFound.vue' });
  assert.deepStrictEqual(errors, [], 'SFC 解析零错误');
  const tpl = descriptor.template.content;
  assert.ok(tpl.includes('van-empty'), '空态组件（非空白 div）');
  assert.ok(/\$t\('notFound\./.test(tpl) || /\$t\("notFound\./.test(tpl), '文案走 i18n notFound.* 键');
  assert.ok(/to="\/"|router\.push\('\/'\)|\$router\.push\(\{[^}]*path[^}]*'\/'/.test(tpl + source), '有回首页入口');
  // i18n 键三包齐备
  for (const pack of ['es-MX', 'es-419', 'en-US']) {
    const j = JSON.parse(fs.readFileSync(path.join(H5SRC, 'locales', pack + '.json'), 'utf8'));
    assert.ok(j.notFound && j.notFound.title && j.notFound.description && j.notFound.go_home, `${pack} notFound.* 三键齐备非空`);
    assert.ok(typeof j.notFound.title === 'string' && j.notFound.title.trim(), `${pack} notFound.title 非空`);
  }
});

test('N03 (e) catch-all 定义在 needAuth 语义之外：notFound 不在 needAuth 名单（游客可直接看到 404 页）', async () => {
  const router = buildRouter('/');
  const src = fs.readFileSync(path.join(H5SRC, 'router/index.js'), 'utf8');
  const needAuth = src.split('const needAuth')[1].split(']')[0];
  assert.ok(!needAuth.includes('notFound'), 'notFound 不需要登录');
  // 游客态（无 token）访问未知路径不被守卫重定向到 login
  await router.push('/unknown/path');
  await router.isReady();
  assert.strictEqual(router.currentRoute.value.name, 'notFound', '游客未知路径 → notFound 而非 login');
});
