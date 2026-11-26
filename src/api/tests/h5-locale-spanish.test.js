// F5 / C5：西语包英文残留检测 + 新增键齐备与字面值 + 内部值标签（utils/labels.js）；另含 F6 在语言包里的残留
// 英文检测口径（契约 C5，按架构师裁决第 5 条修订；不自行加豁免，疑似误报写进报告交架构师裁决）：
//   对象 = 可达文件引用到的 i18n 键（外加本次新增的十个键）在 es-MX/es-419/es-CO/es-CL/es-PE 中的值；
//   先剔除 {…} 占位符 → 再剔除白名单命中的片段（整词匹配，不区分大小写；"provably fair"、"Last One" 按短语）
//   → 小写化 → 按整词匹配英文词表；有命中即判不通过。
//   （原口径是「值里含白名单子串就整条免检」，会让 "ID de Tarjeta" 这类含 id 的西语值整条免检，已废止。）
// 边界：只读被测文件，不改任何实现。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');
const H5SRC = path.join(H5, 'src');
const LOCALES = path.join(H5SRC, 'locales');
// 解析器取法同 scripts/h5-undef-check.js：从 H5 的 node_modules 取官方编译器（API 包自身不依赖它们）
const load = (m) => require(require.resolve(m, { paths: [H5] }));
const sfcParse = load('@vue/compiler-sfc').parse;
const tplParse = load('@vue/compiler-dom').parse;
const babelParse = load('@babel/parser').parse;
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'classPrivateProperties', 'classPrivateMethods', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport'] };

// ───────── 契约 C5 冻结口径 ─────────
const SPANISH = ['es-MX', 'es-419']; // N20（G-04）：三语收窄
const SIX_PACKS = [...SPANISH, 'en-US']; // = ['es-MX','es-419','en-US']（N20 收窄后）
const REACHABLE_DIRS = ['components/home', 'components/popup', 'components/onboarding', 'components/warehouse'];
const REACHABLE_FILES = [ // 相对 src/h5/src，共 40 个点名文件（另加四个目录下全部 .vue；N01 删 Withdraw、N02 删 SignIn/OpenBox、N04 删 OrderDetails/ConfirmOrder/PaySuccess/PickOrder）
  'App.vue', 'layouts/TabBar.vue', 'components/Countdown.vue',
  ...['Home', 'Shop', 'Welfare', 'Warehouse', 'My', 'Login', 'BoxDetail', 'Balance', 'Invite', 'MyOrders', 'Address'].map((n) => `views/${n}.vue`), // N22：Coupon/Vip.vue 已删
  ...['SigninLadder', 'BoxRain', 'Leaderboard'].map((n) => `views/campaign/${n}.vue`),
  ...['Cashout', 'CashoutLog'].map((n) => `views/my/${n}.vue`), // N04：OrderDetails.vue 已删
  ...['BrLobby', 'BrTournament', 'BrRoom'].map((n) => `views/battle-royale/${n}.vue`),
  ...['UpgradeIndex', 'BattleIndex', 'PvpRoom', 'BattleRoom', 'WelfareCreateRoom', 'WelfareDetails', 'WelfareChooseGift'].map((n) => `views/gameplay/${n}.vue`),
  'views/pay/PayMx.vue',
  ...['FairOpen', 'BoxOdds', 'Verify', 'MaintenanceBr'].map((n) => `views/fair/${n}.vue`),
  ...['GoodsDetails'].map((n) => `views/shop/${n}.vue`), // N04：ConfirmOrder/PaySuccess.vue 已删
  ...['OnlineService', 'AddressEdit'].map((n) => `views/features/${n}.vue`),
  // N04：views/warehouse/PickOrder.vue 已删
];
const NEW_KEYS = ['common.login_to_view', 'br.no_rooms', 'home.notice_top_win', 'labels.physical', 'labels.digital', 'labels.dropship', 'labels.cash', 'labels.waiting', 'labels.running', 'labels.settled'];
const EXTRACT_RE = /(?:\$?\bt|i18n\.global\.t)\(\s*['"`]([a-zA-Z0-9_.]+)['"`]/g;
const ENGLISH_WORDS = [
  'the', 'and', 'with', 'your', 'you', 'sign', 'shipping', 'coupon', 'coupons', 'level', 'levels', 'member', 'members', 'benefit', 'benefits',
  'point', 'points', 'today', 'now', 'please', 'address', 'order', 'orders', 'invite', 'friend', 'friends', 'withdraw', 'balance', 'record', 'calendar',
  'daily', 'free', 'first', 'add', 'new', 'list', 'detail', 'details', 'pending', 'available', 'loading', 'search', 'settings', 'account', 'security',
  'phone', 'password', 'nickname', 'save', 'delete', 'edit', 'all', 'none', 'yes', 'close', 'next', 'previous', 'welcome', 'success', 'failed', 'history',
  'cash', 'stock', 'dropship', 'waiting', 'running', 'settled', 'every', 'get', 'open', 'box', 'win', 'reward', 'prize', 'claim', 'deposit',
  // 架构师裁决补充的 11 个整词（均为纯英文、非西语词）：签到页 Signed / Signed In / Signing in...，VIP 页 Current / Spend over，
  // 地址页 Default / Deleted successfully，优惠券页 Unused / Used / Expired / Unknown
  'signed', 'signing', 'current', 'spend', 'default', 'deleted', 'successfully', 'unused', 'used', 'expired', 'unknown',
];
const WHITELIST = ['provably fair', 'PWA', 'VIP', 'SPEI', 'OXXO', 'CLABE', 'Last One', 'USDT', 'TRC20', 'PVP', 'H5', 'Google', 'Apple', 'WhatsApp', 'Twitter', 'ID', 'RUT', 'CCI', 'Nequi', 'Yape', 'Plin', 'WebPay', 'PSE', 'SKU', 'KYC', 'ETA', 'CAPI', 'URL'];
const WORD_RE = new RegExp('\\b(' + ENGLISH_WORDS.join('|') + ')\\b', 'g');

// ───────── 口径实现 ─────────
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o != null && typeof o === 'object' ? o[k] : undefined), obj);
const loadPack = (name) => JSON.parse(fs.readFileSync(path.join(LOCALES, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
/** 白名单整词（不区分大小写；多词条按短语，词间空白不限） */
const WHITELIST_RE = new RegExp('\\b(?:' + WHITELIST.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|') + ')\\b', 'gi');
/** 剔除 {…} 占位符 → 剔除白名单片段 → 小写 → 整词匹配英文词表，返回命中的英文词（去重） */
const englishHits = (value) => [...new Set(value.replace(/\{[^}]*\}/g, ' ').replace(WHITELIST_RE, ' ').toLowerCase().match(WORD_RE) || [])];
function findEnglish(pack, keys) {
  const out = [];
  for (const key of keys) {
    const value = lookup(pack, key);
    if (typeof value !== 'string') continue; // 缺键由「新增键齐备」与既有语言包一致性脚本负责
    const words = englishHits(value);
    if (words.length) out.push({ key, value, words });
  }
  return out;
}

function walkVue(absDir, relDir) {
  const out = [];
  for (const e of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...walkVue(path.join(absDir, e.name), relDir + '/' + e.name));
    else if (e.name.endsWith('.vue')) out.push(relDir + '/' + e.name);
  }
  return out;
}
let reachCache = null;
/** 可达文件与它们引用到的 i18n 键：{ files, usedIn: Map(key → [file]) } */
function reachable() {
  if (reachCache) return reachCache;
  const dirFiles = REACHABLE_DIRS.flatMap((d) => walkVue(path.join(H5SRC, d), d));
  const files = [...REACHABLE_FILES, ...dirFiles];
  const missing = files.filter((f) => !fs.existsSync(path.join(H5SRC, f)));
  if (missing.length) throw new Error('可达文件缺失（契约清单需同步）：' + missing.join('、'));
  const usedIn = new Map();
  for (const f of files) {
    for (const m of fs.readFileSync(path.join(H5SRC, f), 'utf8').matchAll(EXTRACT_RE)) usedIn.set(m[1], (usedIn.get(m[1]) || []).concat(f));
  }
  reachCache = { files, dirFiles, usedIn };
  return reachCache;
}
/** 受检键 = 可达键 ∪ 本次新增十个键（labels.* 只在 utils/labels.js 里被引用，不在 62 个 .vue 的提取范围内，须显式并入） */
const checkedKeys = () => [...new Set([...reachable().usedIn.keys(), ...NEW_KEYS])];

/** 把 utils/labels.js 当模块求值：抹掉 import / export 关键字，导入的 i18n 换成记录调用的桩。返回 { api, exported, calls } */
function loadLabels() {
  const file = path.join(H5SRC, 'utils/labels.js');
  if (!fs.existsSync(file)) throw new Error('缺文件 src/h5/src/utils/labels.js');
  const src = fs.readFileSync(file, 'utf8');
  const ast = babelParse(src, BABEL);
  const calls = [];
  const i18nStub = { global: { t: (...args) => { calls.push(args); return '@' + args[0]; } } };
  const edits = []; // [start, end, 替换文本]
  const stubs = {}; // 导入的本地名 → 桩
  const exported = new Set();
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') {
      edits.push([n.start, n.end, '']);
      for (const sp of n.specifiers) {
        const imported = sp.type === 'ImportNamespaceSpecifier' ? '*' : sp.type === 'ImportDefaultSpecifier' ? 'default' : sp.imported.name;
        stubs[sp.local.name] = imported === 'i18n' || imported === 'default' ? i18nStub : imported === '*' ? { i18n: i18nStub } : undefined;
      }
    } else if (n.type === 'ExportNamedDeclaration') {
      const d = n.declaration;
      if (d) {
        edits.push([n.start, d.start, '']);
        if (d.type === 'FunctionDeclaration' && d.id) exported.add(d.id.name);
        if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') exported.add(v.id.name);
      } else {
        edits.push([n.start, n.end, '']);
        for (const sp of n.specifiers) exported.add(sp.local.name);
      }
    } else if (n.type === 'ExportDefaultDeclaration') {
      const d = n.declaration;
      edits.push([n.start, d.start, d.type === 'FunctionDeclaration' ? '' : 'const __default = ']);
      if (d.type === 'FunctionDeclaration' && d.id) exported.add(d.id.name);
      else if (d.type === 'Identifier') exported.add(d.name);
      else if (d.type === 'ObjectExpression') for (const p of d.properties) {
        if (p.type === 'ObjectProperty' && p.value.type === 'Identifier') exported.add(p.value.name);
        else if (p.type === 'ObjectMethod' && p.key.type === 'Identifier') exported.add(p.key.name);
      }
    }
  }
  let body = src;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += `\n;return {${[...exported].map((n) => `${JSON.stringify(n)}: ${n}`).join(',')}}`;
  return { api: new Function(...Object.keys(stubs), body)(...Object.values(stubs)), exported, calls };
}

const LABEL_TARGETS = { // 契约点名的七个文件 → 该文件里不许再裸输出的内部字段（N02 删 OpenBox.vue）
  'views/fair/BoxOdds.vue': ['fulfill_type'],
  'views/BoxDetail.vue': ['goods_level'],
  'views/fair/FairOpen.vue': ['fulfill_type', 'goods_level'],
  'views/gameplay/BattleRoom.vue': ['status'],
  'views/gameplay/WelfareChooseGift.vue': ['goods_level'],
  'views/Warehouse.vue': ['goods_level'],
  'components/home/MxBoxCard.vue': ['fulfill_type', 'goods_level'],
};
/** 仍在裸输出内部字段的位置：{{ it.fulfill_type }}、{{ g.goods_level || 'N' }}、{{ st.status }}，或文本类属性的 :xxx 绑定 */
function rawOutputs() {
  const TEXT_PROPS = ['title', 'label', 'text', 'description', 'placeholder', 'content', 'alt', 'subtitle'];
  const bare = (field) => new RegExp(`^[\\w$]+(?:\\??\\.[\\w$]+)*\\.${field}(?:\\s*\\|\\|\\s*(?:'[^']*'|"[^"]*"|\`[^\`]*\`|true|1))?\\s*$`);
  const raw = [];
  for (const [rel, fields] of Object.entries(LABEL_TARGETS)) {
    const { descriptor, errors } = sfcParse(fs.readFileSync(path.join(H5SRC, rel), 'utf8'), { filename: path.basename(rel) });
    if (errors.length) throw new Error(rel + ' SFC 解析失败：' + errors.map((e) => e.message).join('；'));
    const tpl = tplParse(descriptor.template.content, { comments: false });
    (function visit(n) { // 模板 AST 的 type 是数字（0 根 / 1 元素 / 2 文本 / 5 插值 / 7 指令）
      if (!n || typeof n.type !== 'number') return;
      const exprs = [];
      if (n.type === 5) exprs.push(n.content.content.trim());
      if (n.type === 7 && n.name === 'bind' && n.arg && TEXT_PROPS.includes(n.arg.content) && n.exp) exprs.push(n.exp.content.trim());
      for (const e of exprs) for (const f of fields) if (bare(f).test(e)) raw.push(`${rel}: {{ ${e} }}`);
      for (const k of Object.keys(n)) { if (k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v.type === 'string') visit(v); }
    })(tpl);
  }
  return raw;
}
/** 八个点名文件里实际被调用的标签函数名 */
const usedLabelFns = () => new Set(Object.keys(LABEL_TARGETS).flatMap((rel) => fs.readFileSync(path.join(H5SRC, rel), 'utf8').match(/\b(?:fulfillLabel|levelLabel|roomStatusLabel)\s*\(/g) || []).map((m) => m.trim().replace(/\($/, '')));
/** 曾因含 "Stock"（西语合法词）被英文词表误判的五个键（裁决第 1 条：改写，不加白名单） */
const STOCK_KEYS = ['Warehouse.tab_in_stock', 'Warehouse.status_in_stock', 'boxDetails.stock_status', 'boxDetails.stock_insufficient', 'goodsDetails.stock_label'];
/** 全部语言包文件名（不含 .json） */
const allPacks = () => fs.readdirSync(LOCALES).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();

test('C5 口径自检：提取正则与英文判定在合成样例上按预期命中 / 放行', () => {
  assert.strictEqual(ENGLISH_WORDS.length, 87, '英文词表应为 87 个整词（任务书 76 + 裁决补充 11）');
  assert.strictEqual(WHITELIST.length, 28, '白名单抄录长度应为 28');
  const src = `$t('a.one') $t("a.two") t(\`a.three\`) i18n.global.t('a.four') split('nope') getItem('nope') $t(dynamicKey) $t('has space')`;
  assert.deepStrictEqual([...src.matchAll(EXTRACT_RE)].map((m) => m[1]), ['a.one', 'a.two', 'a.three', 'a.four'], '只提取 $t / t / i18n.global.t 的字符串字面量首参');
  assert.deepStrictEqual(englishHits('Delete Address'), ['delete', 'address'], '整词匹配，多个命中去重');
  assert.deepStrictEqual(englishHits('Sign-in Records'), ['sign'], '整词匹配：词表只有 record，不匹配 records');
  assert.deepStrictEqual(englishHits('Dirección de envío'), [], '纯西语不命中');
  assert.deepStrictEqual(englishHits('{count} cajas disponibles'), [], '{…} 占位符先剔除，且 disponible ≠ available（整词匹配）');
  assert.deepStrictEqual(englishHits('Available over {amount}'), ['available']);
  assert.deepStrictEqual(findEnglish({ a: { b: 'Today\'s Sign-in' } }, ['a.b', 'a.missing']), [{ key: 'a.b', value: 'Today\'s Sign-in', words: ['today', 'sign'] }], '缺键跳过，不当作英文');
  // 白名单按整词剔除命中片段，其余文字照常检测
  assert.deepStrictEqual(englishHits('Retiro en USDT (TRC20)'), [], '白名单词条（整词）剔除后无英文');
  assert.deepStrictEqual(englishHits('Last One · Provably Fair Reward'), ['reward'], '多词条按短语剔除，短语之外的英文照常命中');
  assert.deepStrictEqual(englishHits('Order ID'), ['order'], '白名单词条只剔除自身，不再让整条值免检');
  assert.deepStrictEqual(englishHits('valid Orders'), ['orders'], '白名单是整词匹配：valid 里的 id 不算 ID');
  // 裁决补充的 11 个整词：此前漏报的纯英文（over 未入表，Spend over 只命中 spend）
  assert.deepStrictEqual(englishHits('Signed In · Signing in... · Current · Spend over {amount} · Default · Deleted successfully · Unused · Used · Expired · Unknown'), ['signed', 'signing', 'current', 'spend', 'default', 'deleted', 'successfully', 'unused', 'used', 'expired', 'unknown']);
});

test('C5 可达清单：40 个点名文件齐全、四个目录都有 .vue、提取到的键数不低于下限', (t) => {
  const { files, dirFiles, usedIn } = reachable();
  assert.strictEqual(REACHABLE_FILES.length, 37, '点名文件数应为 37（N08 退役 AddressIndex.vue；N22 删 Coupon/Vip.vue）');
  assert.strictEqual(files.length, REACHABLE_FILES.length + dirFiles.length);
  assert.strictEqual(new Set(files).size, files.length, '可达文件不得重复');
  for (const d of REACHABLE_DIRS) assert.ok(dirFiles.some((f) => f.startsWith(d + '/')), d + ' 下未找到任何 .vue');
  // 提取器若静默失效（正则被改坏、文件读成空），英文数会假性归零——用键数下限兜底（2026-11-25 基线：62 文件 / 466 键）
  assert.ok(usedIn.size >= 330, `提取到的 i18n 键仅 ${usedIn.size} 个（N04 实测 360；N22 又删了 Coupon/Vip 等 27 个上游页面），疑似提取器失效`);
  t.diagnostic(`可达文件 ${files.length}（点名 ${REACHABLE_FILES.length} + 目录 ${dirFiles.length}），引用键 ${usedIn.size}，受检键 ${checkedKeys().length}`);
});

for (const name of SPANISH) {
  test(`C5 ${name}：受检键的疑似英文数 = 0`, (t) => {
    const flagged = findEnglish(loadPack(name), checkedKeys());
    t.diagnostic(`${name}：受检键 ${checkedKeys().length}，疑似英文 ${flagged.length}`);
    assert.deepStrictEqual(flagged, [], `${name} 仍有 ${flagged.length} 条疑似英文：\n` + flagged.map((f) => `  ${f.key} = ${JSON.stringify(f.value)}  [${f.words.join(', ')}]  用于 ${[...new Set(reachable().usedIn.get(f.key) || ['utils/labels.js（新增键）'])].join('、')}`).join('\n'));
  });
}

test('C5 十个新增键在三个在维护语言包中都存在且非空（N20 收窄）', () => {
  const missing = [];
  for (const pack of SIX_PACKS) {
    const data = loadPack(pack);
    for (const key of NEW_KEYS) {
      const v = lookup(data, key);
      if (typeof v !== 'string' || !v.trim()) missing.push(`${pack}:${key} → ${v === undefined ? '缺键' : JSON.stringify(v)}`);
    }
  }
  assert.deepStrictEqual(missing, [], '新增键缺失或为空：\n  ' + missing.join('\n  '));
});

test('C5 十个新增键的字面值与契约一致（三个页面键 + 七个标签键）；home.notice_top_win 六包都保留 {who} {prize} 占位符', () => {
  const ES = { // es 值适用于五个西语包（任务书 C5 + 裁决第 9 条）
    'common.login_to_view': 'Inicia sesión para ver esta sección',
    'br.no_rooms': 'Aún no hay salas abiertas. Crea la primera y espera a tus rivales.',
    'home.notice_top_win': '¡{who} acaba de ganar {prize}!',
    'labels.physical': 'Físico',
    'labels.digital': 'Digital',
    'labels.dropship': 'Envío directo',
    'labels.cash': 'Efectivo',
    'labels.waiting': 'Esperando',
    'labels.running': 'En curso',
    'labels.settled': 'Finalizada',
  };
  const EN = {
    'common.login_to_view': 'Log in to view this section',
    'br.no_rooms': 'No open rooms yet. Create the first one and wait for your rivals.',
    'home.notice_top_win': '{who} just won {prize}!',
    'labels.physical': 'Physical',
    'labels.digital': 'Digital',
    'labels.dropship': 'Dropship',
    'labels.cash': 'Cash',
    'labels.waiting': 'Waiting',
    'labels.running': 'Running',
    'labels.settled': 'Settled',
  };
  const bad = [];
  for (const pack of SIX_PACKS) {
    const data = loadPack(pack);
    const expect = pack === 'en-US' ? EN : ES;
    for (const [key, text] of Object.entries(expect)) {
      const v = lookup(data, key);
      if (typeof v !== 'string' || v.trim() !== text) bad.push(`${pack}:${key} 应为 ${JSON.stringify(text)}，现为 ${JSON.stringify(v)}`);
    }
    const notice = lookup(data, 'home.notice_top_win');
    for (const ph of ['{who}', '{prize}']) if (typeof notice !== 'string' || !notice.includes(ph)) bad.push(`${pack}:home.notice_top_win 缺占位符 ${ph}`);
  }
  assert.deepStrictEqual(bad, [], '与契约字面值不符：\n  ' + bad.join('\n  '));
});

test('C5 五个曾因 "Stock" 被误判的键：五个西语包都已改写，不再含 stock', () => {
  // "Stock" 是西语合法词，原会被英文词表命中；裁决为改写文案、不加白名单，判据「疑似英文 = 0」不变
  const bad = [];
  for (const pack of SPANISH) {
    const data = loadPack(pack);
    for (const key of STOCK_KEYS) {
      const v = lookup(data, key);
      if (typeof v !== 'string' || !v.trim()) bad.push(`${pack}:${key} 缺键或为空`);
      else if (/stock/i.test(v)) bad.push(`${pack}:${key} 仍含 stock：${JSON.stringify(v)}`);
    }
  }
  assert.deepStrictEqual(bad, [], '以下值仍含 stock（应改写为 Inventario / Disponible 一类西语）：\n  ' + bad.join('\n  '));
});

test('F6 语言包残留：13 个语言包的 pwa.install_title / pwa.install_message 不再含 V6MAX，改用 Caja Misteriosa MX', () => {
  const packs = allPacks();
  assert.strictEqual(packs.length, 13, '语言包数量应为 13：' + packs.join('、'));
  const bad = [];
  for (const pack of packs) {
    const data = loadPack(pack);
    for (const key of ['pwa.install_title', 'pwa.install_message']) {
      const v = lookup(data, key);
      if (typeof v !== 'string' || !v.trim()) bad.push(`${pack}:${key} 缺键或为空`);
      else if (/v6max/i.test(v)) bad.push(`${pack}:${key} 仍含上游代号 V6MAX：${JSON.stringify(v)}`);
      else if (!v.includes('Caja Misteriosa MX')) bad.push(`${pack}:${key} 未使用替换后的应用名 Caja Misteriosa MX：${JSON.stringify(v)}`);
    }
  }
  assert.deepStrictEqual(bad, [], '安装引导文案的应用名不符：\n  ' + bad.join('\n  '));
});

test('C5 utils/labels.js：三个标签函数都经 i18n.global.t 映射到 labels.* 键', () => {
  const { api, exported, calls } = loadLabels();
  const need = ['fulfillLabel', 'levelLabel', 'roomStatusLabel'];
  const absent = need.filter((n) => !exported.has(n));
  assert.deepStrictEqual(absent, [], 'utils/labels.js 未导出：' + absent.join('、'));
  const cases = [
    ['fulfillLabel', 'stock', 'labels.physical'], ['fulfillLabel', 'digital', 'labels.digital'], ['fulfillLabel', 'dropship', 'labels.dropship'],
    ['levelLabel', 'CASH', 'labels.cash'],
    ['roomStatusLabel', 'waiting', 'labels.waiting'], ['roomStatusLabel', 'running', 'labels.running'], ['roomStatusLabel', 'settled', 'labels.settled'],
  ];
  const bad = [];
  for (const [fnName, input, key] of cases) {
    calls.length = 0;
    const out = api[fnName](input);
    const called = calls.map((a) => a[0]);
    if (called.length !== 1 || called[0] !== key) bad.push(`${fnName}(${JSON.stringify(input)}) 应恰好调用一次 i18n.global.t('${key}')，实际调用 ${JSON.stringify(called)}`);
    if (out !== '@' + key) bad.push(`${fnName}(${JSON.stringify(input)}) 应返回 t() 的结果，实际返回 ${JSON.stringify(out)}`);
  }
  assert.deepStrictEqual(bad, [], '标签函数映射不符：\n  ' + bad.join('\n  '));
});

test('C5 内部值直出清零：八个点名文件不再裸输出履约类型 / 奖品等级 / 房间状态', () => {
  const raw = rawOutputs();
  assert.deepStrictEqual(raw, [], '仍在裸输出内部值：\n  ' + raw.join('\n  '));
  const used = usedLabelFns();
  const unused = ['fulfillLabel', 'levelLabel', 'roomStatusLabel'].filter((fn) => !used.has(fn));
  assert.deepStrictEqual(unused, [], '以下标签函数落地了却没接进上述任何文件：' + unused.join('、'));
});

// ═══════════ 阶段 C 追加修复 9：本阶段新增的语言包键 ═══════════
// 契约范围：英文 + 五个西语包（SIX_PACKS）。其余七个语言包不在本阶段契约内——只记录进诊断、写进报告，不作判据。
const FOLLOWUP_KEYS = ['home.flash_bar', 'login.code_wrong', 'login.code_expired', 'login.code_locked', 'login.not_registered', 'login.sms_cooldown', 'login.sms_daily_limit'];
const MISSING = (v) => (v === undefined ? '缺键' : JSON.stringify(v));
const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;

test('C5 追加修复 9｜七个新增键（home.flash_bar + 六个 login.* 错误提示键）在 en-US 与五个西语包齐备且非空', (t) => {
  const missing = [];
  for (const pack of SIX_PACKS) {
    const data = loadPack(pack);
    for (const key of FOLLOWUP_KEYS) {
      const v = lookup(data, key);
      if (typeof v !== 'string' || !v.trim()) missing.push(`${pack}:${key} → ${MISSING(v)}`);
    }
  }
  // 其余语言包的现状（不计入判据）
  const others = allPacks().filter((p) => !SIX_PACKS.includes(p));
  const gaps = others.map((p) => `${p} 缺 ${FOLLOWUP_KEYS.filter((key) => typeof lookup(loadPack(p), key) !== 'string').length} 个`);
  t.diagnostic(`受检 ${SIX_PACKS.length} 包 × ${FOLLOWUP_KEYS.length} 键；契约外的 ${others.length} 个包：${gaps.join('，')}`);
  assert.deepStrictEqual(missing, [], '本阶段新增键缺失或为空：\n  ' + missing.join('\n  '));
});

test('C5 追加修复 9｜home.flash_bar 六包都保留 {time} 占位符（闪电条以 { time: mmss } 传参），且不含中文', () => {
  const bad = [];
  for (const pack of SIX_PACKS) {
    const v = lookup(loadPack(pack), 'home.flash_bar');
    if (typeof v !== 'string') continue; // 缺键由上一条报
    if (!v.includes('{time}')) bad.push(`${pack}:home.flash_bar 缺 {time} 占位符：${JSON.stringify(v)}（倒计时不会显示）`);
    if (CJK_RE.test(v)) bad.push(`${pack}:home.flash_bar 含中文：${JSON.stringify(v)}`);
  }
  assert.deepStrictEqual(bad, [], 'home.flash_bar 不符：\n  ' + bad.join('\n  '));
});

test('C5 追加修复 9｜新增键在五个西语包里没有英文残留、没有中文、不裸含 ERR_ 技术码；六个 login.* 键的西语取值确为译文', (t) => {
  const en = loadPack('en-US');
  const bad = [];
  for (const pack of SPANISH) {
    const data = loadPack(pack);
    for (const key of FOLLOWUP_KEYS) {
      const v = lookup(data, key);
      if (typeof v !== 'string') continue; // 缺键由「齐备」那条报
      const words = englishHits(v);
      if (words.length) bad.push(`${pack}:${key} 疑似英文 ${JSON.stringify(words)}：${JSON.stringify(v)}`);
      if (CJK_RE.test(v)) bad.push(`${pack}:${key} 含中文：${JSON.stringify(v)}`);
      if (/ERR_/.test(v)) bad.push(`${pack}:${key} 裸含技术码：${JSON.stringify(v)}`);
      // 登录 / 短信失败的提示是按码翻译的：西语值不应原样照搬英文
      if (key.startsWith('login.') && v === lookup(en, key)) bad.push(`${pack}:${key} 的西语取值与 en-US 完全相同（未翻译）：${JSON.stringify(v)}`);
    }
  }
  t.diagnostic(`受检 ${SPANISH.length} 包 × ${FOLLOWUP_KEYS.length} 键`);
  assert.deepStrictEqual(bad, [], '新增键的西语文案不符：\n  ' + bad.join('\n  '));
});

// scan-missing-keys.js 只认 t('key') 单参形式；本阶段的 home.flash_bar 是带参数调用（$t('home.flash_bar', { time })），
// 既有扫描器看不到它——这里把「带第二参数的调用」一并纳入存在性检查（判据同契约：英文 + 五个西语包）。
const PARAM_CALL_RE = /(?<![a-zA-Z_$\-.])[\$]?t\(\s*['"`]([a-zA-Z][\w.]*)['"`]\s*,/g;
function sourceFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'locales') sourceFiles(p, out); } else if (/\.vue$|\.js$/.test(e.name)) out.push(p);
  }
  return out;
}

test('C5 追加修复 9｜扫描器盲区：带参数的 t(\'key\', {…}) 调用引用到的键（含 home.flash_bar）在 en-US 与五个西语包齐备', (t) => {
  const usedIn = new Map();
  for (const f of sourceFiles(H5SRC)) for (const m of fs.readFileSync(f, 'utf8').matchAll(PARAM_CALL_RE)) usedIn.set(m[1], (usedIn.get(m[1]) || []).concat(path.relative(H5SRC, f).split(path.sep).join('/')));
  // 提取器若静默失效（正则被改坏），键数会假性归零——用下限兜底（2026-11-26 基线：55 键）
  assert.ok(usedIn.size >= 35, `带参数调用的键仅 ${usedIn.size} 个（N04 实测 49；N22 删页后剩 39），疑似提取器失效`);
  assert.ok(usedIn.has('home.flash_bar'), '提取自检：应能提取到 FlashAlert.vue 里的 home.flash_bar，实际用于 ' + JSON.stringify(usedIn.get('home.flash_bar')));
  const missing = [];
  for (const pack of SIX_PACKS) {
    const data = loadPack(pack);
    for (const [key, where] of usedIn) { const v = lookup(data, key); if (typeof v !== 'string' || !v.trim()) missing.push(`${pack}:${key} → ${MISSING(v)}（用于 ${where[0]}）`); }
  }
  t.diagnostic(`带参数调用的键 ${usedIn.size} 个 × ${SIX_PACKS.length} 包`);
  assert.deepStrictEqual(missing, [], '带参数调用的 i18n 键缺失或为空：\n  ' + missing.join('\n  '));
});
