// 语言包按需加载（上线前性能优化）：utils/i18n.js 的 import.meta.glob 不带 eager，每个语言包是独立 chunk，
// 启动只加载「当前语言 + 回退语言 en-US」，其余语言在用户切换时才下载。
// 本文件覆盖懒加载形态（glob 返回加载器函数）；h5-locale-trim.test.js 覆盖的是同步形态
//（glob 直接给出语言包对象），两份并存：实现两种形态都支持，契约（13 包全注册 / 回退链 / 别名归一）不变。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const H5SRC = path.resolve(__dirname, '..', '..', 'h5', 'src');
const LOCALES_DIR = path.join(H5SRC, 'locales');
const PACKS = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();
const loadPack = (name) => JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));

/** 求值真实 utils/i18n.js：glob 桩返回懒加载形态（每个语言包一个加载器函数） */
function loadI18n({ storage = new Map(), failFor = new Set(), delay = 0 } = {}) {
  const globCalls = [];
  const loaderCalls = [];
  const setLocaleMessage = [];
  const vantImports = [];
  const attrs = [];
  const i18n = {
    opts: null,
    global: {
      locale: { value: null },
      messages: null,
      setLocaleMessage(locale, pack) { setLocaleMessage.push([locale, pack]); i18n.global.messages[locale] = pack; },
    },
  };
  const body = fs.readFileSync(path.join(H5SRC, 'utils', 'i18n.js'), 'utf8')
    .replace(/^import \{ createI18n \} from 'vue-i18n'\s*$/m, '')
    .replace(/export\s+/g, '')
    .replace(/import\.meta\.glob\(/g, '__glob(')
    .replace(/import\('\.\/vant-locale'\)/g, '__vantImport()');
  const factory = new Function('createI18n', '__glob', '__vantImport', 'localStorage', 'document', 'console',
    body + '\nreturn { i18n, LOCALES, localeForCountry, setLocale, getLocale, ensureLocaleLoaded, ensureBootLocales, isLocaleLoaded };');
  const mod = factory(
    (opts) => { i18n.opts = opts; i18n.global.locale.value = opts.locale; i18n.global.messages = opts.messages; return i18n; },
    (pattern, opts) => {
      globCalls.push({ pattern, opts });
      const out = {};
      for (const name of PACKS) {
        out['../locales/' + name + '.json'] = () => {
          loaderCalls.push(name);
          if (failFor.has(name)) return Promise.reject(new Error('chunk load failed: ' + name));
          const pack = loadPack(name);
          return delay ? new Promise((resolve) => setTimeout(() => resolve(pack), delay)) : Promise.resolve(pack);
        };
      }
      return out;
    },
    () => { vantImports.push(1); return Promise.resolve({ initVantLocale() {} }); },
    { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)) },
    { documentElement: { setAttribute: (k, v) => attrs.push([k, v]) } },
    { error() { /* 加载失败分支会打日志，测试里静默 */ } },
  );
  return { mod, i18n, globCalls, loaderCalls, setLocaleMessage, vantImports, attrs, storage };
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lastAttr = (attrs, name) => [...attrs].reverse().find((a) => a[0] === name);

test('① glob 为懒加载形态：不带 eager，模块求值后不注册任何语言包', () => {
  const { globCalls, i18n } = loadI18n();
  assert.ok(PACKS.length >= 13, '磁盘至少 13 个语言包');
  assert.strictEqual(globCalls.length, 1, '只调用一次 glob');
  assert.ok(/\*/.test(globCalls[0].pattern), '通配覆盖全部语言包');
  assert.notStrictEqual(globCalls[0].opts && globCalls[0].opts.eager, true, '不得 eager（13 包不再全量进入口 chunk）');
  assert.strictEqual(globCalls[0].opts.import, 'default');
  assert.deepStrictEqual(Object.keys(i18n.global.messages), [], '模块求值后 messages 为空');
  assert.strictEqual(i18n.opts.fallbackLocale, 'en-US', '回退语言仍是 en-US');
  assert.strictEqual(i18n.global.locale.value, 'es-MX', '无偏好时默认 es-MX（契约不变）');
});

test('② 启动就绪：只加载当前语言 + 回退语言 en-US，并登记到 i18n', async () => {
  const { mod, i18n, loaderCalls, setLocaleMessage } = loadI18n({ storage: new Map([['v6_locale', 'ko-KR']]) });
  assert.strictEqual(i18n.global.locale.value, 'ko-KR', '已保存偏好优先');
  assert.strictEqual(mod.isLocaleLoaded('ko-KR'), false);
  assert.strictEqual(await mod.ensureBootLocales(), true);
  assert.deepStrictEqual(loaderCalls.slice().sort(), ['en-US', 'ko-KR'], '只下载两个语言包');
  assert.deepStrictEqual(Object.keys(i18n.global.messages).sort(), ['en-US', 'ko-KR']);
  assert.deepStrictEqual(setLocaleMessage.map((c) => c[0]).sort(), ['en-US', 'ko-KR']);
  assert.strictEqual(mod.isLocaleLoaded('ko-KR'), true);
  // 再调一次不重复下载
  await mod.ensureBootLocales();
  assert.strictEqual(loaderCalls.length, 2);
});

test('③ 首次切到未加载语言：语言包下载完成后才切换，途中保持原语言；lang / dir / storage 同步', async () => {
  const { mod, attrs, storage, vantImports } = loadI18n({ delay: 5 });
  await mod.ensureBootLocales();
  assert.strictEqual(mod.setLocale('ar-AE'), true);
  assert.strictEqual(mod.getLocale(), 'es-MX', '语言包未就绪前不切换');
  await wait(40);
  assert.strictEqual(mod.getLocale(), 'ar-AE');
  assert.strictEqual(lastAttr(attrs, 'lang')[1], 'ar-AE');
  assert.strictEqual(lastAttr(attrs, 'dir')[1], 'rtl', 'ar-AE 全局 dir=rtl');
  assert.strictEqual(storage.get('v6_locale'), 'ar-AE');
  assert.strictEqual(vantImports.length, 1, 'Vant locale 随切换同步一次');
});

test('④ 已加载语言同步切换（无异步间隙）', async () => {
  const { mod } = loadI18n();
  await mod.ensureBootLocales();
  assert.strictEqual(mod.setLocale('en-US'), true);
  assert.strictEqual(mod.getLocale(), 'en-US', '已加载语言立即生效');
});

test('⑤ 别名归一与未注册语言：es-AR → es-419；xx-YY 返回 false', async () => {
  const { mod } = loadI18n();
  await mod.ensureBootLocales();
  assert.strictEqual(mod.setLocale('xx-YY'), false, '未注册语言拒绝');
  assert.strictEqual(mod.setLocale('es-AR'), true);
  await wait(20);
  assert.strictEqual(mod.getLocale(), 'es-419', '别名条目回落到 es-419');
});

test('⑥ 连续切换只认最后一次：先 ja-JP 再 ko-KR，最终是 ko-KR', async () => {
  const { mod } = loadI18n({ delay: 5 });
  await mod.ensureBootLocales();
  mod.setLocale('ja-JP');
  mod.setLocale('ko-KR');
  await wait(60);
  assert.strictEqual(mod.getLocale(), 'ko-KR');
});

test('⑦ 加载失败：不切换、不缓存失败结果，下一次调用重试', async () => {
  const failFor = new Set(['ja-JP']);
  const { mod, loaderCalls } = loadI18n({ failFor });
  await mod.ensureBootLocales();
  assert.strictEqual(await mod.ensureLocaleLoaded('ja-JP'), false);
  assert.strictEqual(mod.isLocaleLoaded('ja-JP'), false);
  assert.strictEqual(mod.setLocale('ja-JP'), true);
  await wait(10);
  assert.strictEqual(mod.getLocale(), 'es-MX', '语言包加载失败时不切换');
  failFor.clear();
  assert.strictEqual(await mod.ensureLocaleLoaded('ja-JP'), true, '重试成功');
  // 共三次下载：ensure 失败一次、setLocale 触发失败一次、清除故障后重试成功一次
  assert.strictEqual(loaderCalls.filter((n) => n === 'ja-JP').length, 3, '失败不缓存，每次调用都重新下载');
});

test('⑧ 并发去重：同一语言的并发加载只下载一次', async () => {
  const { mod, loaderCalls } = loadI18n({ delay: 5 });
  const results = await Promise.all([mod.ensureLocaleLoaded('pt-BR'), mod.ensureLocaleLoaded('pt-BR'), mod.ensureLocaleLoaded('pt-BR')]);
  assert.deepStrictEqual(results, [true, true, true]);
  assert.strictEqual(loaderCalls.filter((n) => n === 'pt-BR').length, 1);
  assert.strictEqual(await mod.ensureLocaleLoaded('not-a-locale'), false, '未注册语言返回 false');
});

test('⑨ 接线：main.js 等首屏语言包就绪 + 首次导航完成后才挂载（挂载前再查一次，防区域守卫改写语言）', () => {
  const mainSrc = fs.readFileSync(path.join(H5SRC, 'main.js'), 'utf8');
  const boot = mainSrc.indexOf('ensureBootLocales()');
  const ready = mainSrc.indexOf('router.isReady()');
  const boot2 = mainSrc.indexOf('ensureBootLocales()', boot + 1);
  const mount = mainSrc.indexOf("app.mount('#app')");
  assert.ok(boot >= 0 && ready > boot, '先 ensureBootLocales 再 router.isReady');
  assert.ok(boot2 > ready, '导航完成后再次 ensureBootLocales');
  assert.ok(mount > boot2, '最后才挂载');
  assert.match(mainSrc, /initVantLocale\(i18n\.global\.locale\.value\)/, 'Vant locale 启动初始化保持不变');
});
