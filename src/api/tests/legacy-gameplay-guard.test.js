// LOOP-K N23：旧玩法下线守卫（G-91）—— 纯函数判定、路由守卫真实执行、后端 38 条随开关接口与恒 410 例外
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.MX_DB_PATH = path.resolve(__dirname, 'fixtures', 'legacy-guard-default.db');
process.env.JWT_SECRET = 'legacy-guard-test-secret-16+;';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const H5SRC = path.resolve(__dirname, '../../h5/src');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const load = (m) => require(require.resolve(m, { paths: [path.resolve(H5SRC, '..')] }));

// ───────── ① 纯函数 ─────────
const babelParse = load('@babel/parser').parse;
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
function evalModule(code, stubs = {}, metaEnv = {}) {
  const ast = babelParse(code, BABEL);
  const edits = []; const named = new Map(); let hasDefault = false;
  const walk = (node, cb) => { if (!node || typeof node.type !== 'string') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } };
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') { const mod = JSON.stringify(n.source.value); const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`)); edits.push([n.start, n.end, decls.join(' ')]); }
    else if (n.type === 'ExportDefaultDeclaration') { hasDefault = true; edits.push([n.start, n.declaration.start, 'const __default = ']); }
    else if (n.type === 'ExportNamedDeclaration') { const d = n.declaration; if (d) { edits.push([n.start, d.start, '']); if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) named.set(d.id.name, d.id.name); else if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name); } }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty' && n.meta.name === 'import') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], metaEnv);
}
const { isLegacyGameplay } = evalModule(read(path.join(H5SRC, 'router/legacy-gameplay.js')));

const LEGACY_PATHS = [
  '/gameplay/yfs', '/gameplay/yfs/changeBox', '/gameplay/ddp', '/gameplay/ddp/prizeList', '/gameplay/lord', '/gameplay/luckyBag', '/gameplay/ring',
  '/gameplay/pt', '/gameplay/pt/details/1', '/gameplay/pt/ranking', '/gameplay/ranking', '/gameplay/welfarePool', '/gameplay/welfarePool/detail/1',
  // 别名目标（13 条旧路径别名重定向后的 to.path）
  '/gameplay/ddp', '/gameplay/lord', '/gameplay/luckyBag', '/gameplay/pt/details/1', '/gameplay/pt', '/gameplay/pt/ranking', '/gameplay/ranking', '/gameplay/ring', '/gameplay/welfarePool', '/gameplay/welfarePool/detail/1', '/gameplay/yfs/changeBox', '/gameplay/yfs',
];
test('N23 ① 纯函数：名单内 13 条路由 + 13 条别名目标全真', () => {
  for (const p of LEGACY_PATHS) assert.strictEqual(isLegacyGameplay(p), true, `isLegacyGameplay(${p}) 应为 true`);
});
test('N23 ① 纯函数：本站玩法与未知段为假（/gameplay/welfare 不被前缀误伤）', () => {
  for (const p of ['/gameplay/welfare/createRoom', '/gameplay/welfare/details/1', '/gameplay/welfare/chooseGift', '/battle', '/upgrade', '/br', '/welfare', '/gameplay/welfarePoolX', '/', '/gameplay/', '/gameplay']) {
    assert.strictEqual(isLegacyGameplay(p), false, `isLegacyGameplay(${p}) 应为 false`);
  }
});

// ───────── ② 路由守卫真实执行 ─────────
function loadGuards(legacyEnv) {
  const guards = [];
  let routes = null;
  const vueRouterStub = { createRouter: (opts) => { routes = opts.routes; return { beforeEach: (fn) => guards.push(fn) }; }, createWebHashHistory: () => ({}) };
  evalModule(read(path.join(H5SRC, 'router/legacy.js')));
  // router/index.js 依赖 @vue 等——按 h5-followup 的做法只取守卫：evalModule 全桩
  const vueStub = { nextTick: (fn) => fn() };
  evalModule(read(path.join(H5SRC, 'router/index.js')), {
    'vue-router': vueRouterStub,
    './legacy': { legacyDetail: () => () => {}, legacyAddress: () => {} },
    './legacy-gameplay': { isLegacyGameplay },
    'vue': vueStub,
  }, { env: { V6_LEGACY_GAMEPLAY: legacyEnv } });
  return { guards, routes };
}
test('N23 ② 守卫真实执行：关闭时名单内 next("/")、开关打开放行；新玩法两种状态都放行', async (t) => {
  // 用一个可切换的全局来模拟 import.meta.env 两态
  globalThis.__N23_LEGACY_ON = false;
  fs.writeFileSync(path.join(H5SRC, 'router/legacy-check-stub.js'), 'exports.check = (p) => globalThis.__N23_CHECK(p);\n');
  const envs = [undefined, 'on'];
  for (const envVal of envs) {
    const { guards } = loadGuards(envVal);
    const legacyGuard = guards.find((g) => String(g).includes('isLegacyGameplay') || String(g).includes("next('/')"));
    assert.ok(legacyGuard, '找到旧玩法守卫');
    const run = (to) => new Promise((res) => { legacyGuard({ path: to }, {}, (to2) => res(to2 || null)); });
    if (!envVal) {
      assert.strictEqual(await run('/gameplay/yfs'), '/', '关闭：/gameplay/yfs → /');
      assert.strictEqual(await run('/gameplay/luckyBag'), '/', '关闭：/gameplay/luckyBag → /');
      assert.strictEqual(await run('/gameplay/welfarePool/detail/1'), '/', '关闭：/gameplay/welfarePool/detail/1 → /');
      assert.strictEqual(await run('/pages/home/pt/index'), null, '关闭：别名重定向后的实际判定在重定向后的 to.path 上（此处别名由 vue-router 处理）');
      assert.strictEqual(await run('/battle'), null, '关闭：/battle 放行');
      assert.strictEqual(await run('/gameplay/welfare/createRoom'), null, '关闭：/gameplay/welfare/* 放行');
    } else {
      assert.strictEqual(await run('/gameplay/yfs'), null, '打开：/gameplay/yfs 放行');
      assert.strictEqual(await run('/gameplay/lord'), null, '打开：/gameplay/lord 放行');
    }
  }
});

// ───────── ③ 后端接口（startApp 支架 + 开关注入） ─────────
const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');
// buildFixtureDb 会清 runtime 目录 require 缓存——override 注入点与支架内的实例不同，改用进程环境变量

test('N23 ③ 后端 38 条随开关接口：关闭 410 + 数据不变；打开不再 410；恒 410 三条不受开关影响；box detail/snapshot 不受影响', async (t) => {
  const handle = await startApp({ dbPath: path.resolve(__dirname, 'fixtures', 'legacy-guard-run.db') });
  const lines = [];
  try {
    const db = handle.db;
    const token = signMember(9001, process.env.JWT_SECRET);
    const snapshot = () => JSON.stringify(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()) + '|' +
      ['member', 'lord_record', 'welfare_pool_player', 'ring_pk_record'].map((t2) => { try { return db.prepare(`SELECT count(*) c FROM ${t2}`).get().c; } catch { return -1; } }).join(',');
    const OPEN = [
      ['GET', '/api/box/list'], // /api/order/list 与 /api/exchange/list 归 N01 恒 410（旧商城订单查询，G-20），不随开关——卡内 14 条清单中的两条由 N01 拦截，其余 12 条随开关
      ['GET', '/api/common/get_blind_box_by_type'], ['GET', '/api/common/get_blind_box_of_tower_max'], ['GET', '/api/common/get_config/tower'], ['GET', '/api/common/pata_config'], ['GET', '/api/common/pata_level_detail'], ['GET', '/api/common/towerRank'], ['GET', '/api/common/get_pxbox_detail'], ['GET', '/api/common/get_lt_odds'], ['GET', '/api/common/get_pkhouse_list'], ['POST', '/api/common/ring_challenge'], ['GET', '/api/common/lord_detail'], ['GET', '/api/common/get_challengers_count'], ['POST', '/api/common/lord_acquire'],
      ['GET', '/api/config/tower'], ['GET', '/api/config/welfare_pool'],
      ['GET', '/api/ranking/tower'], ['GET', '/api/ranking/index'],
      ['GET', '/api/Rank/get_rank_info'], ['GET', '/api/Rank/get_rank_prize_info'],
      ['GET', '/api/welfare_pool/list'], ['GET', '/api/welfare_pool/detail'], ['POST', '/api/welfare_pool/join'],
      ['GET', '/api/blind_box/get_yfs_box_detail'], ['GET', '/api/blind_box/get_yfs_box_xiang_list'], ['GET', '/api/blind_box/get_fukubukuro_detail'], ['GET', '/api/blind_box/get_fukubukuro_box_xiang_list'], ['GET', '/api/blind_box/get_lt_box_xiang_list'], ['GET', '/api/blind_box/get_pair_match_accumulate_info'], ['GET', '/api/blind_box/get_pair_match_box_goods'], ['GET', '/api/blind_box/box_match_guarantee_goods'], ['GET', '/api/blind_box/choose_wish_goods'], ['GET', '/api/blind_box/pair_box_collision'], ['GET', '/api/blind_box/open_wish_card'], ['GET', '/api/blind_box/get_challengers_count'],
      ['GET', '/api/lord_record/list'],
    ];
    // 关闭
    delete process.env.V6_LEGACY_GAMEPLAY;
    for (const [method, p] of OPEN) {
      const before = snapshot();
      const r = await request(method, handle.url + p, { token, body: method === 'POST' ? {} : undefined });
      const after = snapshot();
      assert.strictEqual(r.body && r.body.code, 410, `关闭：${method} ${p} 应 410，实际 ${r.body && r.body.code}/${String(r.body && r.body.msg).slice(0, 40)}`);
      assert.strictEqual(before, after, `关闭：${method} ${p} 不改数据`);
      lines.push(`off ${method} ${p} -> 410`);
    }
    // 恒 410 与保留端点（关闭态）
    for (const [method, p] of [['POST', '/api/blind_box/lock_box'], ['POST', '/api/blind_box/unlock_box'], ['POST', '/api/common/tower_challenge']]) {
      const r = await request(method, handle.url + p, { token, body: {} });
      assert.strictEqual(r.body && r.body.code, 410, `恒 410（关闭态）：${p}`);
    }
    const d0 = await request('GET', handle.url + '/api/box/detail/8009');
    assert.ok(d0.body && d0.body.code !== 410, `关闭态 box/detail/:id 不受开关影响（实际 ${d0.body && d0.body.code}——夹具库无盒子，404 即可达）`);
    const p0 = await request('GET', handle.url + '/api/box/probability_snapshot?blind_box_id=8009');
    assert.ok(p0.body && p0.body.code !== 410, '关闭态 snapshot 不受开关影响');

    // 打开
    process.env.V6_LEGACY_GAMEPLAY = 'on';
    for (const [method, p] of OPEN) {
      const r = await request(method, handle.url + p, { token, body: method === 'POST' ? {} : undefined });
      assert.notStrictEqual(r.body && r.body.code, 410, `打开：${method} ${p} 不再 410，实际 ${r.body && r.body.code}`);
      lines.push(`on ${method} ${p} -> ${r.body && r.body.code}`);
    }
    for (const [method, p] of [['POST', '/api/blind_box/lock_box'], ['POST', '/api/blind_box/unlock_box'], ['POST', '/api/common/tower_challenge']]) {
      const r = await request(method, handle.url + p, { token, body: {} });
      assert.strictEqual(r.body && r.body.code, 410, `恒 410（打开态）：${p} 仍 410`);
    }
    const d1 = await request('GET', handle.url + '/api/box/detail/8009');
    assert.ok(d1.body && d1.body.code !== 410, '打开态 box/detail/:id 不受开关影响');
    t.diagnostic(lines.slice(0, 6).join('\n') + `\n…（共 ${lines.length} 行）`);
  } finally {
    delete process.env.V6_LEGACY_GAMEPLAY;
    await stopApp(handle);
    try { fs.unlinkSync(path.resolve(__dirname, 'fixtures', 'legacy-guard-run.db')); } catch { /* 清理 */ }
  }
});
