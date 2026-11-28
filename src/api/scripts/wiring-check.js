// P0 接线冒烟（任务卡 K06）：静态断言（前端接线 grep）+ 动态契约（起 API 验端点）+ 双端 build
// 用法：node scripts/wiring-check.js（前导 MX_DB_PATH + node PATH）
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
// G-90 与 I02 检查在 main() 开头执行（tests/ 只取 staticAssertions，不触发连库）

const REPO = path.resolve(__dirname, '../../../..');
const H5_SRC = path.join(REPO, 'base/src/h5/src');
const results = [];
let exitCode = 0;

function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  console.log((cond ? '✔' : '✘') + ' ' + name + (cond ? '' : ' → ' + (detail || '')));
  if (!cond) exitCode = 1;
}

function readFile(rel) { return fs.readFileSync(path.join(H5_SRC, rel), 'utf-8'); }
function has(rel, needle) { return readFile(rel).includes(needle); }

// N53：静态断言的纯判定版（可测）——传入「读文件函数」，无副作用，供反向验证用：
// 临时副本里去掉被断言的接线 → 对应断言必须变红（tests/wiring-static-assertions.test.js）。
function staticAssertions(readRel) {
  const hasR = (rel, needle) => { try { return readRel(rel).includes(needle); } catch { return false; } };
  const out = [];
  const add = (name, cond) => out.push({ name, pass: !!cond });
  add('Home→fair/list', hasR('views/Home.vue', 'fair/list'));
  add('Home→paid_today(组件)', hasR('components/home/ActivityBanner.vue', 'paid_today'));
  add('Home→leaderboard(组件)', hasR('components/home/TopWinners.vue', 'leaderboard'));
  add('Home→campaign/signin(组件)', hasR('components/home/ActivityBanner.vue', '/campaign/signin'));
  add('Home→fair/box 公示链接', hasR('views/Home.vue', '/fair/box/'));
  add('Home→freebox join', hasR('components/home/DailyFreeTimer.vue', "key: 'freebox'"));
  add('Home→daily_free_box', hasR('components/home/DailyFreeTimer.vue', 'daily_free_box'));
  add('BoxDetail→fair/open', hasR('views/BoxDetail.vue', 'fair/open'));
  add('BoxDetail→wallet', hasR('views/BoxDetail.vue', 'member/wallet'));
  add('BoxDetail→/pay/mx', hasR('views/BoxDetail.vue', '/pay/mx'));
  add('BoxDetail→公示链接', hasR('views/BoxDetail.vue', '/fair/box/'));
  add('Warehouse→recycle(对话框)', hasR('components/warehouse/RecycleDialog.vue', '/recycle'));
  add('Warehouse→redeem(对话框)', hasR('components/warehouse/RedeemDialog.vue', 'redeem_digital'));
  add('Warehouse→shipping(对话框)', hasR('components/warehouse/ShipDialog.vue', 'shipping_request'));
  add('Balance→wallet', hasR('views/Balance.vue', 'member/wallet'));
  add('Cashout→quote', hasR('views/my/Cashout.vue', 'cashout_quote'));
  add('Cashout→submit', hasR('views/my/Cashout.vue', '/user/cashout'));
  add('router→/cashout', hasR('router/index.js', "path: '/cashout'"));
  add('router→/pay/mx', hasR('router/index.js', "path: '/pay/mx'"));
  add('router→/campaign/signin', hasR('router/index.js', '/campaign/signin'));
  add('Invite→invite_summary', hasR('views/Invite.vue', 'invite_summary'));
  add('UI审计 拦截器 401 不得整页跳转', !hasR('utils/api.js', "window.location.href = '/login'"));
  add('UI审计 区域策略请求路径', hasR('router/index.js', "api.get('/track/region-policy'") && !hasR('router/index.js', "'/api/track/region-policy'"));
  add('UI审计 根组件全局宿主已引入', ['WelcomeStack', 'OnboardingHost', 'FlashAlert'].every((c) => hasR('App.vue', 'import ' + c + ' from')));
  add('UI审计 仓库页对话框接线', ['RecycleDialog', 'RedeemDialog', 'ShipDialog'].every((c) => hasR('views/Warehouse.vue', 'import ' + c)));
  return out;
}

function run(cmd, cwd) {
  // N09：shell 不写死 bash——命令为 npm/node 形态，平台默认 shell 即可
  try { execSync(cmd, { cwd, stdio: 'pipe' }); return 0; } catch (e) { return e.status || 1; }
}

async function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
  require('../lib/prod-db-guard').guard(require('../lib/db').getDB(), 'wiring-check'); // I02：测试库防线
  console.log('[wiring] 1. h5 build…');
  check('h5 build', run('npm run build', path.join(REPO, 'base/src/h5')) === 0);
  console.log('[wiring] 2. admin build…');
  check('admin build', run('npm run build', path.join(REPO, 'base/src/admin')) === 0);

  console.log('[wiring] 3. 静态接线断言…');
  for (const a of staticAssertions(readFile)) check(a.name, a.pass);

  console.log('[wiring] 3.5 L01 h5-ref-check…');
  const ref = require('./h5-ref-check').check();
  check('L01 h5 未导入引用 = 0', ref.problems.length === 0, ref.problems.slice(0, 5).join('; '));

  // ---- 3.6 UI 审计回归（2026-11-25 全站真实渲染实测抓到的缺陷，逐条固化为断言） ----
  console.log('[wiring] 3.6 UI 审计回归…');
  try {
    const undef = require('./h5-undef-check').check(H5_SRC);
    check('UI审计 SFC 未定义引用/未注册组件 = 0', undef.bad.length === 0, undef.bad.slice(0, 4).map((b) => b.file + ':' + [...b.undef, ...b.ctxUnknown, ...b.unregistered].join(',')).join(' ; '));
  } catch (e) { check('UI审计 SFC 未定义引用/未注册组件 = 0', false, e.message); }
  // hash 路由项目：401 处理禁止整页跳 pathname '/login'（会丢弃投放参数，游客态首页接口 401 → 无限刷新循环）
  check('UI审计 拦截器 401 不得整页跳转', !has('utils/api.js', "window.location.href = '/login'") && !has('utils/originalApi.js', "window.location.href = '/login'"));
  // api 实例 baseURL 已含 /api：路由守卫里再写 '/api/track/…' 实际请求 /api/api/… → 404 → 区域策略从未生效
  check('UI审计 区域策略请求路径', has('router/index.js', "api.get('/track/region-policy'") && !has('router/index.js', "'/api/track/region-policy'"));
  check('UI审计 根组件全局宿主已引入', ['WelcomeStack', 'OnboardingHost', 'FlashAlert'].every((c) => has('App.vue', 'import ' + c + ' from')));
  check('UI审计 仓库页对话框与 MX 元数据接线', ['RecycleDialog', 'RedeemDialog', 'ShipDialog'].every((c) => has('views/Warehouse.vue', 'import ' + c)) && has('views/Warehouse.vue', 'const attachMxMeta') && has('views/Warehouse.vue', 'const confirmReceipt')); // N04：applyDeliver 退役，改钉 confirmReceipt
  // 金额：blind_box.price / prize_record.prize_value 以「比索」存储，$formatCurrency 默认除以 100 → 调用必须显式给 divideBy100
  const moneyOffenders = [];
  const rawKeyOffenders = [];
  (function walkVue(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'utils') walkVue(p); continue; }
      if (!e.name.endsWith('.vue')) continue;
      const src = fs.readFileSync(p, 'utf8');
      for (const m of src.matchAll(/formatCurrency\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) if (!/divideBy100/.test(m[1])) moneyOffenders.push(path.relative(H5_SRC, p) + ': ' + m[0].slice(0, 60));
      if (/\{\{\s*\(?\s*['"][a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+['"]\s*\)?\s*\}\}/.test(src)) rawKeyOffenders.push(path.relative(H5_SRC, p));
    }
  })(H5_SRC);
  check('UI审计 $formatCurrency 调用均显式 divideBy100', moneyOffenders.length === 0, moneyOffenders.slice(0, 4).join(' ; '));
  check('UI审计 模板不得残留裸 i18n 键名', rawKeyOffenders.length === 0, rawKeyOffenders.join(', '));

  console.log('[wiring] 4. 动态契约（起 API）…');
  const proc = spawn('node', ['index.js'], { cwd: path.join(REPO, 'base/src/api'), stdio: 'ignore', env: process.env });
  await new Promise((r) => setTimeout(r, 5000));
  let up = false;
  try { up = (await fetch('http://localhost:3000/health', { headers: { Origin: 'http://localhost:5173' } })).ok; } catch { /* down */ }
  check('API health', up);
  if (up) {
    const fl = await fetch('http://localhost:3000/api/fair/list', { headers: { Origin: 'http://localhost:5173' } }).then((r) => r.json()).catch(() => null);
    check('GET /api/fair/list 12 盒', fl && fl.data && fl.data.boxes && fl.data.boxes.length === 12, JSON.stringify(fl && { n: fl.data.boxes.length }));
    const tk = await fetch('http://localhost:3000/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: JSON.stringify({ mobile: '18800009999', password: 'test123456' }) }).then((r) => r.json()).catch(() => null);
    if (tk && tk.data && tk.data.token) {
      const cl = await fetch('http://localhost:3000/api/campaign/list', { headers: { Origin: 'http://localhost:5173', Authorization: 'Bearer ' + tk.data.token } }).then((r) => r.json()).catch(() => null);
      check('GET /api/campaign/list 15 项', cl && cl.data && cl.data.campaigns && cl.data.campaigns.length === 15, JSON.stringify(cl && { n: cl.data.campaigns.length }));
      const pt = await fetch('http://localhost:3000/api/campaign/paid_today', { headers: { Origin: 'http://localhost:5173', Authorization: 'Bearer ' + tk.data.token } }).then((r) => r.json()).catch(() => null);
      check('GET /api/campaign/paid_today', pt && pt.data && typeof pt.data.paid_today_mx === 'number');
    } else {
      check('登录契约', false, 'login 失败');
    }
  }
  // ---- E11 多国接线扩项（静态+活体） ----
  try {
    const gateway = require('../services/psp-gateway');
    check('E11 psp-gateway 四国通道注册', ['MX','CO','CL','PE'].every((c) => (gateway.CHANNELS_BY_COUNTRY[c] || []).length === 4));
    check('E11 psp-gateway BR/AR 未开放', !gateway.PROVIDERS_BY_COUNTRY.BR && !gateway.PROVIDERS_BY_COUNTRY.AR);
    const dlocal = require('../services/psp-gateway/dlocal');
    check('E11 dLocal MOCK 态缺省', dlocal.config().mock === true);
    const cur = require('../lib/currency');
    check('E11 currency 四国映射', cur.currencyForCountry('CO') === 'COP' && cur.currencyForCountry('CL') === 'CLP' && cur.currencyForCountry('PE') === 'PEN' && cur.currencyForCountry('AR') === null);
    const pricing = require('../lib/pricing');
    check('E11 pricing 模块加载', typeof pricing.applyBox === 'function' && typeof pricing.countryOf === 'function');
    check('E11 callback-dlocal 挂载', fs.existsSync(path.join(__dirname, '../routes/callback-dlocal.js')));
    check('E11 migrations 018-022 齐', ['018_attribution_country','019_mxpay_currency','020_member_currency','021_country_price','022_commission_currency'].every((m) => fs.existsSync(path.join(__dirname, '../migrations', m + '.js'))));
    check('E11 country_price seed（当前库）', (() => { try { const { getDB } = require('../lib/db'); const n = getDB().prepare('SELECT count(*) c FROM country_price').get().c; return n >= 36; } catch (e) { return false; } })());
  } catch (e) {
    check('E11 多国接线扩项', false, e.message);
  }
  try { proc.kill(); } catch { /* ignore */ }

  fs.writeFileSync(path.join(REPO, 'docs/reports/LOOP-B/wiring-check.txt'),
    `# wiring-check ${new Date().toISOString()}\n` + results.map((r) => (r.pass ? 'PASS' : 'FAIL') + ' ' + r.name + (r.detail ? ' — ' + r.detail : '')).join('\n'));
  console.log(`\n[wiring] 结果: ${results.filter((r) => r.pass).length}/${results.length} PASS → docs/reports/LOOP-B/wiring-check.txt`);
  process.exit(exitCode);
}

main().catch((e) => { console.error('[wiring] FATAL', e.message); process.exit(1); });
module.exports = { staticAssertions };
