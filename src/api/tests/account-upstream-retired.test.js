// LOOP-K N22：上游账户功能处置 —— 行为级测试
// ① 关闭接口逐前缀 410 且不动数据（含 /api/member/money_log 的两处定义、/api/compliance/age_confirm）
// ② 被移除的路由不在路由表、保留的入口仍在 ③ My.vue 无积分行、指向已删页面的入口清零
// ④ 余额页流水列表：三行渲染、正负号、加载更多带下一页参数、游客不发请求
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.MX_DB_PATH = path.resolve(__dirname, 'fixtures', 'account-upstream-retired.db');
process.env.JWT_SECRET = 'account-retired-test-secret-16+;';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');
const H5SRC = path.resolve(__dirname, '../../h5/src');
const read = (abs) => fs.readFileSync(abs, 'utf8');

test('N22 ① 关闭接口逐前缀 410 且数据不变（money_log 双定义、balance_records、get_day_money、age_confirm）', async (t) => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'account-upstream-retired-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const token = signMember(9001, process.env.JWT_SECRET);
    const entries = [
      ['GET', '/api/member/money_log'], // member.js 定义（生效的那份）
      ['GET', '/api/member/balance_records'],
      ['GET', '/api/member/get_day_money'],
      ['POST', '/api/compliance/age_confirm'],
      ['GET', '/api/member/message/list'],
      ['GET', '/api/member/get_user_info'],
      ['POST', '/api/member/change_info'],
      ['GET', '/api/member/get_my_coupon'],
      ['GET', '/api/member/get_my_team'],
      ['GET', '/api/task/center'],
      ['GET', '/api/integral_points_goods/get_categories'],
      ['GET', '/api/integral_points_goods/goods_list'],
      ['GET', '/api/integral_points_goods/goods_detail'],
      ['GET', '/api/integral_points_coupon/detail'],
      ['GET', '/api/integral_points_coupon/index'],
      ['GET', '/api/common/get_member_level'],
      ['GET', '/api/common/get_member_consumption_level'],
    ];
    const lines = [];
    for (const [method, p] of entries) {
      const before = db.prepare('SELECT count(*) c FROM money_log').get().c;
      const r = await request(method, base + p, { token, body: method === 'POST' ? {} : undefined });
      const after = db.prepare('SELECT count(*) c FROM money_log').get().c;
      assert.strictEqual(r.body && r.body.code, 410, `${method} ${p} 应 410，实际 ${r.body && r.body.code}/${r.body && r.body.msg}`);
      assert.ok(String(r.body.msg || '').startsWith('ERR_FEATURE_RETIRED'), `${p} msg 应 ERR_FEATURE_RETIRED 前缀`);
      assert.strictEqual(before, after, `${p} 调用前后 money_log 行数不变`);
      assert.ok(!/[\u4e00-\u9fff]/.test(String(r.body.msg)), `${p} msg 无中文`);
      lines.push(`${method} ${p} -> ${r.body.code}`);
    }
    t.diagnostic(lines.join('\n'));

    // money_log 被遮蔽的第二处定义（member-ext.js）：直调路由栈验证
    const memberExt = require('../routes/member-ext');
    const layer = memberExt.stack.find((l) => l.route && l.route.path === '/money_log' && l.route.methods.get);
    assert.ok(layer, 'member-ext.js 仍有 /money_log 路由定义');
    let out = null;
    layer.route.stack[layer.route.stack.length - 1].handle({ headers: {} }, { json: (b) => { out = b; } });
    assert.strictEqual(out && out.code, 410, 'member-ext.js 被遮蔽的 /money_log 定义也返回 410（防回归）');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'account-upstream-retired-1.db')); } catch { /* 清理 */ } }
});

test('N22 ②③ 路由表：被移除的路径不在、保留的入口仍在；My.vue 无积分行与已删入口；SiteSelector 引用清零', () => {
  const routerSrc = read(path.join(H5SRC, 'router/index.js'));
  const removed = ['/coupon', '/vip', '/features/taskCenter', '/features/exchange', '/features/balance', '/features/recharge', '/features/recharge/detail/:id', '/features/message', '/pages/home/codeBonus/index', '/pages/home/dailyBenefits/index', '/pages/home/hotBox/index', '/pages/home/newsContent/index', '/pages/home/webView/index', '/pages/home/weekLimit/index', '/pages/my/complaint/index', '/pages/my/gift/index', '/pages/my/login', '/pages/my/points/index', '/pages/my/team/index', '/pages/my/userInfo/index', '/pages/my/vip/pointsMall', '/pages/my/xyb/index'];
  for (const p of removed) assert.ok(!routerSrc.includes(`path: '${p}'`), `路由 ${p} 应已移除`);
  const kept = ['/balance', "/order", '/address', '/campaign/signin', '/invite', '/features/accountSecurity', '/pages/payment/result', '/pages/shop/goodsDetails'];
  for (const p of kept) assert.ok(routerSrc.includes(`path: '${p}'`), `路由 ${p} 应保留`);
  assert.ok(/path: 'my', name: 'my'/.test(routerSrc), '路由 my 应保留');
  // needAuth 名单不再含已删路由名
  for (const n of ['coupon', 'taskCenter', 'exchangeCenter', 'balanceIndex', 'rechargeIndex', 'messageIndex', 'codeBonus', 'myLogin', 'points', 'team', 'userInfo', 'vipPointsMall', 'xyb']) {
    assert.ok(!new RegExp(`'${n}',`).test(routerSrc) && !new RegExp(`'${n}'`).test(routerSrc.split('const needAuth')[1].split(']')[0]), `needAuth 不应再含 ${n}`);
  }
  const mySrc = read(path.join(H5SRC, 'views/My.vue'));
  assert.ok(!/My\.points/.test(mySrc), 'My.vue 不应有积分行');
  assert.ok(!/to="\/coupon"|to="\/vip"/.test(mySrc), 'My.vue 不应指向已删页面');
  assert.ok(/to="\/balance"/.test(mySrc) && /to="\/features\/accountSecurity"/.test(mySrc), 'My.vue 保留余额与账户安全入口');
  assert.ok(!fs.existsSync(path.join(H5SRC, 'components/SiteSelector.vue')), 'SiteSelector.vue 已删除');
  const mainSrc = read(path.join(H5SRC, 'main.js'));
  assert.ok(!/SiteSelector/.test(mainSrc), 'main.js 不再引用 SiteSelector');
});

// ───────── 余额页组件用例（真实 Balance.vue + 桩接口/Vant） ─────────
const load = (m) => require(require.resolve(m, { paths: [path.resolve(H5SRC, '..')] }));
const sfc = load('@vue/compiler-sfc');
const vue = load('vue');
const { h } = load('@vue/runtime-core');
const { renderToString } = load('vue/server-renderer');
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(read(path.join(H5SRC, 'locales', name + '.json')).replace(/^\uFEFF/, ''));

const cleanups = new WeakMap();
function onTestEnd(t, fn) { let l = cleanups.get(t); if (!l) { l = []; cleanups.set(t, l); t.after(() => { for (const f of l.reverse()) f(); }); } l.push(fn); }
function installBrowser(t, initial = {}) {
  const map = new Map(Object.entries(initial));
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const saved = new Map();
  for (const [k, v] of Object.entries({ localStorage: storage })) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  onTestEnd(t, () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
  return { map };
}
function evalModule(code, stubs = {}) {
  const { parse } = load('@babel/parser');
  const ast = parse(code, BABEL);
  const edits = []; const named = new Map(); let hasDefault = false;
  const walk = (node, cb) => { if (!node || typeof node.type !== 'string') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } };
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') {
      if (!(n.source.value in stubs)) throw new Error('evalModule：未提供模块桩 ' + n.source.value);
      const mod = JSON.stringify(n.source.value);
      const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`));
      edits.push([n.start, n.end, decls.join(' ')]);
    } else if (n.type === 'ExportDefaultDeclaration') { hasDefault = true; const d = n.declaration; edits.push([n.start, d.start, 'const __default = ']); }
    else if (n.type === 'ExportNamedDeclaration') { const d = n.declaration; if (d) { edits.push([n.start, d.start, '']); if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) named.set(d.id.name, d.id.name); else if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name); } }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty' && n.meta.name === 'import') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: {} });
}

async function mountBalance({ ledgerPages, token }) {
  const calls = [];
  const api = { get: async (url, cfg) => { calls.push({ url, params: cfg && cfg.params }); if (url === '/member/wallet') return { code: 200, data: { balance: 5000, prize_cash: 1200, currency: 'MXN' } }; if (url === '/member/wallet_ledger') { const p = (cfg && cfg.params && cfg.params.page) || 1; const data = ledgerPages[p - 1] || { list: [], total: 0 }; return { code: 200, data }; } return { code: 200, data: null }; }, post: async () => ({ code: 200, data: null }) };
  const i18nT = (k) => (typeof lookup(loadPack('es-MX'), k) === 'string' ? lookup(loadPack('es-MX'), k) : k);
  const source = read(path.join(H5SRC, 'views/Balance.vue'));
  const { descriptor, errors } = sfc.parse(source, { filename: 'Balance.vue' });
  if (errors.length) throw new Error('SFC 解析失败');
  const script = sfc.compileScript(descriptor, { id: 'qa' });
  const mounted = [];
  const vueM = { ...vue, onMounted: (fn) => { mounted.push(fn); } };
  const comp = evalModule(script.content, { vue: vueM, 'vue-router': { useRouter: () => ({ push() {}, back() {} }) }, vant: { showToast() {} }, '../utils/api': { default: api }, '../utils/money': { fmtMinor: (c) => String(c), setActiveCurrency() {} }, '../stores/user': { useUserStore: () => ({ isLoggedIn: !!token }) } }).default;
  const r = sfc.compileTemplate({ source: descriptor.template.content, filename: 'Balance.vue', id: 'qa', compilerOptions: { bindingMetadata: script.bindings } });
  const render = evalModule(r.code, { vue }).render;
  const Comp = { ...comp, render };
  let cachedBindings = null;
  const Wrapped = { ...Comp, setup(props, ctx) { const b = Comp.setup(props, ctx); cachedBindings = b; return b; } };
  const app = vue.createSSRApp(Wrapped);
  app.config.globalProperties.$t = i18nT;
  app.config.globalProperties.$router = { push() {}, back() {} };
  const html = await renderToString(app);
  for (const fn of mounted) await fn(); // SSR 不跑 onMounted
  await new Promise((res) => setImmediate(res));
  const app2 = vue.createSSRApp({ setup: () => cachedBindings, render });
  app2.config.globalProperties.$t = i18nT;
  app2.config.globalProperties.$router = { push() {}, back() {} };
  const html2 = await renderToString(app2);
  return { html: html2, calls, source, loadLedger: cachedBindings ? cachedBindings.loadLedger : null, hasMore: cachedBindings ? cachedBindings.hasMore : null };
}

test('N22 ④ 余额页流水：三行渲染、正负号、加载更多带下一页参数；游客不发请求', async (t) => {
  installBrowser(t, { token: 'tok-x' });
  const pages = [
    { total: 3, list: [
      { id: 3, pool: 'balance', direction: 'credit', amount_cents: 20000, source: 'deposit', biz_ref: '', balance_after_cents: 20000, created_at: '2026-11-27T10:00:00' },
      { id: 2, pool: 'balance', direction: 'debit', amount_cents: 12000, source: 'fair_open', biz_ref: '', balance_after_cents: 8000, created_at: '2026-11-27T09:00:00' },
      { id: 1, pool: 'prize_cash', direction: 'credit', amount_cents: 9200, source: 'recycle', biz_ref: '', balance_after_cents: 9200, created_at: '2026-11-27T08:00:00' },
    ] },
  ];
  const { html, calls } = await mountBalance({ ledgerPages: pages, token: 'tok-x' });
  assert.ok(html.includes('Movimientos recientes'), '有「最近流水」标题');
  assert.ok(html.includes('Depósito') && html.includes('Apertura de caja') && html.includes('Recompra de premio'), '来源说明经语言包渲染');
  assert.ok(html.includes('+20000'), '入账带 + 号');
  assert.ok(html.includes('−12000'), '扣账带 − 号');
  assert.ok(html.includes('2026-11-27T10:00'.slice(0, 10)), '有时间');
  assert.strictEqual(calls.filter((c) => c.url === '/member/wallet_ledger').length, 1, '只请求一次');
  assert.deepStrictEqual(calls.find((c) => c.url === '/member/wallet_ledger').params, { page: 1, limit: 20 });

  // 加载更多：第一页满 20 行（一整页）→ 显示「加载更多」；第二页 4 行后按钮消失（total 已拉满）
  const mkRow = (id, at) => ({ id, pool: 'balance', direction: 'credit', amount_cents: 100, source: 'campaign_grant', biz_ref: '', balance_after_cents: 100, created_at: at });
  const pages2 = [
    { total: 24, list: Array.from({ length: 20 }, (_, i) => mkRow(100 - i, '2026-11-26T00:00:00')) },
    { total: 24, list: Array.from({ length: 4 }, (_, i) => mkRow(80 - i, '2026-11-25T00:00:00')) },
  ];
  const m2 = await mountBalance({ ledgerPages: pages2, token: 'tok-x' });
  assert.strictEqual(m2.calls.filter((c) => c.url === '/member/wallet_ledger').length, 1, '挂载只请求第一页');
  assert.ok(m2.html.includes('Cargar más'), '第一页满 20 行时显示「加载更多」');
  // 手动再拉一页：page=2
  await m2.loadLedger();
  assert.strictEqual(m2.calls.filter((c) => c.url === '/member/wallet_ledger').length, 2, '点加载更多再请求一次');
  const ledgerCalls = m2.calls.filter((c) => c.url === '/member/wallet_ledger');
  assert.deepStrictEqual(ledgerCalls[1].params, { page: 2, limit: 20 }, '第二页带 page=2 参数');
  assert.ok(!m2.hasMore.value, '第二页后 total 已拉满，hasMore=false');

  // 游客：不发出流水请求
  installBrowser(t, {});
  const g = await mountBalance({ ledgerPages: pages, token: null });
  assert.deepStrictEqual(g.calls.filter((c) => c.url === '/member/wallet_ledger'), [], '游客不发流水请求');
});

after(() => {
  try { fs.rmSync(path.resolve(__dirname, 'fixtures'), { force: true }); } catch { /* 不存在则跳过 */ }
});
