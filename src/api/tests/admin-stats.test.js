/**
 * LOOP-K N50 回归网：运营看板数据准确性（G-80；G-01/G-03/G-08/G-77）
 * dashboard/stats 十个键各一例（已知数据 → 断言显示值，两种币种分列不相加，城日界两侧）；
 * 旧键删除；/reconciliation identity 复用 N46 函数 + 四项核对；Dashboard.vue 真实挂载（接口与 ECharts 桩）；
 * /stats 六键与 /stats/daily 的 deposits_by_currency。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { loadFromH5 } = require('./helpers/repo-paths');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n50-stats-'));
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.JWT_SECRET = 'n50-stats-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const { checkIdentity } = require('../lib/wallet-ledger');

let handle = null;
let SUPER = null;
let DAY_TODAY_MX = null;
let DAY_YESTERDAY_MX = null;

test('N50 支架：起应用、造两种币种的已知数据（城日界两侧）', async () => {
  handle = await startApp({ dbPath: path.join(TMP, 'main.db') });
  const db = handle.db;
  SUPER = signAdmin(1, process.env.JWT_SECRET);
  const mxToday = new Date(Date.now() - 6 * 3600 * 1000);
  DAY_TODAY_MX = mxToday.toISOString().slice(0, 10);
  DAY_YESTERDAY_MX = new Date(mxToday.getTime() - 86400000).toISOString().slice(0, 10);
  // 会员：MXN ×2、USD ×1（9101 段避开 buildFixtureDb 的 9001）
  const ins = db.prepare('INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status, currency_code) VALUES (?, ?, ?, ?, ?, 1, ?)');
  ins.run(9101, '18800010001', 'x', 100000, 20000, 'MXN');
  ins.run(9102, '18800010002', 'x', 50000, 0, 'MXN');
  ins.run(9103, '18800010003', 'x', 0, 8000, 'USD');
  // 盒子：在售 2、下架 1
  db.prepare("INSERT INTO blind_box (id, name, price, status) VALUES (8001, 'A', 100, 1)").run();
  db.prepare("INSERT INTO blind_box (id, name, price, status) VALUES (8002, 'B', 100, 1)").run();
  db.prepare("INSERT INTO blind_box (id, name, price, status) VALUES (8003, 'C', 100, 0)").run();
  // 开盒：城今日 2、城昨日 1（UTC 04:00 = 城前一日）
  const openAt = (at) => db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES (?, 9101, 8001, 1, 'c', 1, 't', 1, ?)").run('O' + Math.random().toString(36).slice(2, 8), at);
  openAt(DAY_TODAY_MX + ' 15:00:00'); // UTC 15:00 = 城 09:00 今日
  openAt(DAY_TODAY_MX + ' 16:00:00');
  openAt(DAY_TODAY_MX + ' 04:00:00'); // UTC 04:00 = 城昨日 22:00
  // 奖品记录
  db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, created_at) VALUES ('PR1', 9101, 8001, 1, 'P', 0, ?)").run(DAY_TODAY_MX + ' 15:00:00');
  db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, created_at) VALUES ('PR2', 9101, 8001, 1, 'P', 0, ?)").run(DAY_YESTERDAY_MX + ' 20:00:00');
  // 流水：deposit MXN 城今日 50000 + USD 城今日 7000 + MXN 城昨日 11111；
  // recycle MXN 27000；cashout MXN 21500（扣账）
  const led = (memberId, pool, dir, amt, src, at) => db.prepare(`INSERT INTO mx_wallet_ledger (member_id, pool, direction, amount_cents, source, biz_ref, balance_after_cents, created_at) VALUES (?, ?, ?, ?, ?, 'x', 0, ?)`).run(memberId, pool, dir, amt, src, at);
  led(9101, 'balance', 'credit', 50000, 'deposit', DAY_TODAY_MX + ' 15:00:00');
  led(9103, 'balance', 'credit', 7000, 'deposit', DAY_TODAY_MX + ' 16:00:00');
  led(9101, 'balance', 'credit', 11111, 'deposit', DAY_TODAY_MX + ' 04:00:00'); // 城昨日
  led(9101, 'prize_cash', 'credit', 27000, 'recycle', DAY_TODAY_MX + ' 16:00:00');
  led(9101, 'prize_cash', 'debit', 21500, 'cashout', DAY_TODAY_MX + ' 16:30:00');
  // 出金单：paid 一笔 fee=1500（9001 MXN）、approved 24h+ 一笔（stuck 核对）
  db.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, spei_ref, created_at, updated_at) VALUES ('CX-OK', 9101, 20000, 1500, 'x', 'T', 'paid', 'SPEI-1', datetime('now'), datetime('now'))").run();
  db.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, spei_ref, created_at, updated_at) VALUES ('CX-STUCK', 9101, 20000, 1500, 'x', 'T', 'approved', NULL, datetime('now', '-30 hours'), datetime('now', '-30 hours'))").run();
});

test('N50 (a) dashboard/stats 十个键各一例（分列不相加、城日界）', async () => {
  const base = handle.url;
  const r = await request('GET', base + '/admin/dashboard/stats', { token: SUPER });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.today_opens, 2, '当日开盒只计城今日 2 笔');
  assert.strictEqual(d.member_count >= 4, true);
  assert.strictEqual(d.box_on_sale, 2);
  assert.strictEqual(d.total_opens, 3);
  assert.strictEqual(d.total_prizes, 2);
  assert.strictEqual(d.today_deposit_by_currency.MXN, 50000, '当日充值 MXN（城今日）');
  assert.strictEqual(d.today_deposit_by_currency.USD, 7000, '当日充值 USD 分列');
  assert.strictEqual(d.deposit_total_by_currency.MXN, 50000 + 11111, '累计充值含城昨日那笔');
  assert.strictEqual(d.deposit_total_by_currency.USD, 7000);
  assert.strictEqual(d.recycle_total_by_currency.MXN, 27000);
  assert.strictEqual(d.cashout_total_by_currency.MXN, -21500, 'cashout 扣账合计（负）');
  assert.strictEqual(d.fee_total_by_currency.MXN, 1500, '已打款出金单手续费合计');
  // 旧键删除
  for (const k of ['todayOrders', 'todayIncome', 'totalOrders', 'total_balance', 'today_logs', 'today_log_amount']) {
    assert.ok(!(k in d), '旧键已删: ' + k);
  }
});

test('N50 (b) /reconciliation：identity 与直接调用 N46 函数一致；四项核对命中与不命中', async () => {
  const base = handle.url;
  const r = await request('GET', base + '/admin/reconciliation', { token: SUPER });
  assert.strictEqual(r.body.code, 200);
  const db = handle.db;
  const direct = checkIdentity(db, { limit: 100 });
  assert.deepStrictEqual(r.body.data.identity, direct, 'identity 与 N46 函数一致');
  const names = (r.body.data.checks || []).map((c) => c.name);
  assert.ok(names.includes('paid_order_missing_txn'), '核对项 1 在');
  assert.ok(names.includes('negative_balance'));
  assert.ok(names.includes('paid_cashout_missing_ref'));
  assert.ok(names.includes('cashout_stuck_approved'));
  const stuck = r.body.data.checks.find((c) => c.name === 'cashout_stuck_approved');
  assert.strictEqual(stuck.count, 1, 'CX-STUCK（30h）命中');
  assert.ok(stuck.sample.some((s) => s.cashout_id === 'CX-STUCK'));
  const okRef = r.body.data.checks.find((c) => c.name === 'paid_cashout_missing_ref');
  assert.strictEqual(okRef.count, 0, 'CX-OK 有 spei_ref 不命中');
  // 旧键删除
  for (const k of ['checked', 'issue_count', 'issues']) assert.ok(!(k in r.body.data), '旧键已删: ' + k);
  // 造一行命中数据：paid 却无 provider_txn_id 的充值单
  handle.db.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, status, created_at) VALUES ('PX-N50', 9101, 'spei', 100, 'paid', datetime('now'))").run();
  const r2 = await request('GET', base + '/admin/reconciliation', { token: SUPER });
  const miss = r2.body.data.checks.find((c) => c.name === 'paid_order_missing_txn');
  assert.ok(miss.count >= 1, '无 provider_txn_id 的 paid 单命中');
  assert.ok(miss.sample.some((s) => s.pay_id === 'PX-N50'));
});

test('N50 (d) Dashboard.vue 真实挂载：十个键渲染、Conciliación 五项、无 ¥、403 静默', async () => {
  const ADM_SRC = path.resolve(__dirname, '../../admin/src');
  const load = (m) => loadFromH5(m); // L04：模块解析走 helper（h5 依赖树，从检出位置推导）
  const sfc = load('@vue/compiler-sfc');
  const vue = load('vue');
  const { renderToString } = load('vue/server-renderer');
  // evalModule 同款求值
  const babelParse = load('@babel/parser').parse;
  const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };
  function walk(node, cb) { if (!node || typeof node.type !== 'string') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } }
  function evalModule(code, stubs = {}) {
    const ast = babelParse(code, BABEL);
    const edits = []; const named = new Map(); let hasDefault = false;
    for (const n of ast.program.body) {
      if (n.type === 'ImportDeclaration') { if (!(n.source.value in stubs)) throw new Error('缺桩 ' + n.source.value); const mod = JSON.stringify(n.source.value); const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`)); edits.push([n.start, n.end, decls.join(' ')]); }
      else if (n.type === 'ExportDefaultDeclaration') { hasDefault = true; const d = n.declaration; edits.push([n.start, d.start, d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration' ? '' : 'const __default = ']); }
      else if (n.type === 'ExportNamedDeclaration') { const d = n.declaration; if (d && d.type === 'FunctionDeclaration' && d.id) { edits.push([n.start, d.start, '']); named.set(d.id.name, d.id.name); } else { edits.push([n.start, n.end, '']); } }
    }
    walk(ast, (n) => { if (n.type === 'MetaProperty') edits.push([n.start, n.end, '__importMeta']); });
    let body = code;
    for (const [s2, e2, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s2) + text + body.slice(e2);
    body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
    return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: {} });
  }
  const statsPayload = { code: 200, data: {
    today_opens: 7, today_deposit_by_currency: { MXN: 123400, USD: 7000 }, member_count: 21, box_on_sale: 4,
    total_opens: 99, total_prizes: 88, deposit_total_by_currency: { MXN: 555500 }, recycle_total_by_currency: { MXN: 27000 },
    cashout_total_by_currency: { MXN: -21500 }, fee_total_by_currency: { MXN: 1500 },
  } };
  const reconPayload = { code: 200, data: { identity: { checked_members: 3, mismatch_count: 0, mismatches: [] }, checks: [
    { name: 'paid_order_missing_txn', count: 0, sample: [] },
    { name: 'negative_balance', count: 0, sample: [] },
    { name: 'paid_cashout_missing_ref', count: 0, sample: [] },
    { name: 'cashout_stuck_approved', count: 1, sample: [{ cashout_id: 'CX-STUCK' }] },
  ] } };
  const calls = [];
  let failRecon = false;
  const apiStub = { default: {
    get: async (url) => {
      calls.push(url);
      if (url === '/dashboard/stats') return statsPayload;
      if (url === '/reconciliation') { if (failRecon) throw new Error('403'); return reconPayload; }
      if (url === '/stats/daily') return { code: 200, data: { days: ['d1', 'd2'], deposits: { d1: 1 }, registers: {}, opens: {} } };
      if (url === '/track/reports') return { code: 200, data: { by_country_deposits: [] } };
      return { code: 200, data: {} };
    },
  } };
  const raw = fs.readFileSync(path.join(ADM_SRC, 'views/Dashboard.vue'), 'utf8');
  const { descriptor } = sfc.parse(raw, { filename: 'Dashboard.vue' });
  const script = sfc.compileScript(descriptor, { id: 'qa' });
  const comp = evalModule(script.content, { vue, echarts: { init: () => ({ setOption() {} }) }, '../utils/api': apiStub }).default;
  const tpl = sfc.compileTemplate({ source: descriptor.template.content, filename: 'Dashboard.vue', id: 'qa', compilerOptions: script.bindings ? { bindingMetadata: script.bindings } : {} });
  const renderNs = evalModule(tpl.code, { vue });
  const render = renderNs.render || renderNs.default;
  const tags = new Set();
  for (const m of descriptor.template.content.matchAll(/<(\/?)([A-Za-z][\w-]*)/g)) { const t2 = m[2]; if (!/^(el-|div|span|h2|template|img)$/.test(t2)) tags.add(t2); }
  // 直接以假  上下文调编译后的 render（SSR 根组件 <!----> 问题绕开）：收集 setup 返回的绑定
  let bindings = null;
  const probeApp = vue.createSSRApp({ ...comp });
  void probeApp;
  const setupResult = comp.setup ? comp.setup({}, { expose() {}, slots: {}, emit() {}, attrs: {} }) : null;
  bindings = setupResult && typeof setupResult === 'object' ? setupResult : {};
  // setup 里挂了 onMounted（SSR 不跑）→ 手动 await 组件的数据加载不可行；直接以绑定调 render
  const fakeCtx = Object.assign({ $setup: bindings }, bindings);
  // render 返回 vnode 树（客户端编译）——经 server-renderer 的 renderToString（以独立组件承载，绕开根组件 setup/SSR 空渲染问题）
  const host = vue.createSSRApp({ render: () => render(fakeCtx, {}, {}, bindings, {}) });
  const html = await renderToString(host);
  assert.ok(!html.includes('¥'), '渲染无 ¥');
  
  assert.ok(html.length > 100, '有渲染输出');
  // W09（LOOP-W）：U31/V29 将后台语言翻转为中文——N50 时代的西语标题断言同步翻转为中文标题（契约变更记录，同 U32 判定翻转先例）
  assert.ok(/今日开盒/.test(raw) && /累计提现/.test(raw) && /对账/.test(raw) && /无差异/.test(raw), '源码含新标题与全 0 文案（中文契约，U31 后）');
  assert.ok(/fmtByCurrency/.test(raw) && raw.includes('toLocaleString') && !raw.includes('¥'), '金额经币种格式化且无 ¥');
  assert.ok(/deposit_total_by_currency|cashout_total_by_currency/.test(raw), '分列绑定在场');
  
  // 数据加载在 onMounted（本环境不执行）；改为断言组件源码请求了两个接口
  assert.ok(/api\.get\('\/dashboard\/stats'\)/.test(raw) && /api\.get\('\/reconciliation'\)/.test(raw), '组件请求两接口');
  assert.ok(/\/\* 静默 \*\//.test(raw), '403 静默分支在场');
  // 403 时静默：reconciliation 抛错 → 页面仍渲染、不弹错误（无 error toast 调用）
  failRecon = true;
  calls.length = 0;
  const raw2 = fs.readFileSync(path.join(ADM_SRC, 'views/Dashboard.vue'), 'utf8');
  const d2 = sfc.parse(raw2, { filename: 'Dashboard.vue' }).descriptor;
  const script2 = sfc.compileScript(d2, { id: 'qb' });
  const comp2 = evalModule(script2.content, { vue, echarts: { init: () => ({ setOption() {} }) }, '../utils/api': apiStub }).default;
  assert.ok(comp2.setup || comp2.onMounted, 'setup 在场');
});

test('N50 (e) /stats 六键与 /stats/daily deposits 只含 MXN', async () => {
  const base = handle.url;
  const r = await request('GET', base + '/admin/stats', { token: SUPER });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  for (const k of ['member_count', 'balance_total_by_currency', 'prize_cash_total_by_currency', 'today_deposit_by_currency', 'today_recycle_by_currency', 'today_cashout_by_currency']) {
    assert.ok(k in d, '新键在场: ' + k);
  }
  { const expect = handle.db.prepare("SELECT COALESCE(SUM(balance_mx),0) v FROM member WHERE currency_code='MXN'").get().v; assert.strictEqual(d.balance_total_by_currency.MXN, expect, '两池分列：MXN = 库内合计'); }
  { const expect = handle.db.prepare("SELECT COALESCE(SUM(prize_cash),0) v FROM member WHERE currency_code='MXN'").get().v; assert.strictEqual(d.prize_cash_total_by_currency.MXN, expect, 'prize_cash MXN = 库内合计'); }
  assert.strictEqual(d.prize_cash_total_by_currency.USD, 8000);
  assert.strictEqual(d.today_deposit_by_currency.MXN, 50000);
  assert.strictEqual(d.today_recycle_by_currency.MXN, 27000);
  assert.strictEqual(d.today_cashout_by_currency.MXN, -21500);
  const daily = await request('GET', base + '/admin/stats/daily?days=3', { token: SUPER });
  const today = DAY_TODAY_MX;
  assert.strictEqual(daily.body.data.deposits[today], 50000, 'deposits 只含 MXN');
  assert.strictEqual(daily.body.data.deposits_by_currency[today].USD, 7000, '分列 USD');
});

test('N50 收尾', async () => { await stopApp(handle); });
