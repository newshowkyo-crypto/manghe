// smoke-render（任务卡 C10 / P0 教训固化）：双端起服务 → 无 Origin 探活 → 逐页 vite transform 200 → 崩溃词扫描 → 素材闭环
// 用法：node scripts/smoke-render.js（前导 MX_DB_PATH；自动杀残留 node）
const { spawn, execSync } = require('child_process');
process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';
require('../lib/prod-db-guard').guard(require('../lib/db').getDB(), 'smoke-render'); // I02：主库保护

const results = [];
let apiProc = null, h5Proc = null;

function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  console.log((cond ? '✔' : '✘') + ' ' + name + (cond ? '' : ' → ' + (detail || '')));
}

const PAGES = [
  '/src/views/Home.vue', '/src/views/Shop.vue', '/src/views/BoxDetail.vue',
  '/src/views/Balance.vue', '/src/views/Warehouse.vue', '/src/views/My.vue', '/src/views/Login.vue',
  '/src/views/fair/BoxOdds.vue', '/src/views/fair/Verify.vue', '/src/views/fair/FairOpen.vue', '/src/views/fair/MaintenanceBr.vue',
  '/src/views/pay/PayMx.vue', '/src/views/my/Cashout.vue', '/src/views/my/CashoutLog.vue',
  '/src/views/battle-royale/BrLobby.vue', '/src/views/battle-royale/BrRoom.vue', '/src/views/battle-royale/BrTournament.vue',
  '/src/views/gameplay/BattleIndex.vue', '/src/views/gameplay/BattleRoom.vue', '/src/views/gameplay/UpgradeIndex.vue', '/src/views/gameplay/PvpRoom.vue',
  '/src/views/campaign/SigninLadder.vue', '/src/views/campaign/BoxRain.vue', '/src/views/campaign/Leaderboard.vue',
  '/src/components/popup/WelcomeStack.vue', '/src/components/onboarding/OnboardingHost.vue', '/src/components/home/FlashAlert.vue',
  '/src/components/home/MxBoxCard.vue', '/src/components/home/ActivityBanner.vue', '/src/components/home/TopWinners.vue', '/src/components/home/DailyFreeTimer.vue',
  '/src/components/common/ImgFallback.vue', '/src/components/push/PushOptIn.vue',
  '/src/views/store/index.vue',
];

const CRASH_WORDS = ['process is not defined', 'ReferenceError', 'Cannot read propert'];

async function waitFor(url, timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* not ready */ }
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

async function main() {
  // 清残留：只杀占 3000/5173 端口的进程（不能 taskkill /IM node.exe——那会杀掉自己）
  try {
    const out = execSync('netstat -ano | findstr "LISTENING" | findstr ":3000 :5173"', { stdio: 'pipe', shell: 'cmd.exe' }).toString();
    const pids = new Set(out.split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((p) => p && /^\d+$/.test(p)));
    for (const pid of pids) { try { process.kill(Number(pid)); console.log('[smoke-render] killed stale PID', pid); } catch { /* already dead */ } }
  } catch { /* no listeners */ }
  await new Promise((r) => setTimeout(r, 1500));
  // 中文 cwd：spawn 需 inherit 模式（子进程继承父 cwd/stdio；detached 会丢中文 env）
  apiProc = spawn(process.execPath, ['index.js'], { cwd: path.dirname(__dirname), stdio: 'inherit', env: process.env });
  const viteBin = path.join(path.dirname(__dirname), '..', 'h5', 'node_modules', 'vite', 'bin', 'vite.js');
  h5Proc = spawn(process.execPath, [viteBin, '--port', '5173'], { cwd: path.join(path.dirname(__dirname), '..', 'h5'), stdio: 'inherit', env: process.env });
  check('双端启动', await waitFor('http://127.0.0.1:3000/health') && await waitFor('http://localhost:5173/'));

  // 1. 无 Origin 探活（P0-3 形态）
  const fl = await fetch('http://localhost:5173/api/fair/list').then((r) => r.json()).catch(() => null);
  check('无Origin fair/list 12盒', fl && fl.data && fl.data.boxes.length === 12, JSON.stringify(fl && { n: fl.data.boxes.length }));
  const coversOk = fl && fl.data.boxes.every((b) => b.cover && !b.cover.includes('null'));
  check('fair/list cover 全非 null（素材闭环）', coversOk);
  // F06：ctry=CO 国别价形态（MX 默认无 currency 字段=MXN 语义；CO 显带 currency=COP）
  const flCO = await fetch('http://localhost:5173/api/fair/list?ctry=CO').then((r) => r.json()).catch(() => null);
  const coBox = flCO && flCO.data && (flCO.data.boxes || []).find((b) => b.id === 8001);
  check('F06 fair/list?ctry=CO 国别价', coBox && coBox.currency === 'COP' && coBox.price_cents === 64000, JSON.stringify(coBox && { currency: coBox.currency, price: coBox.price_cents }));

  // 2. 逐页 vite transform
  let okPages = 0;
  for (const page of PAGES) {
    try {
      const resp = await fetch('http://localhost:5173' + page);
      const text = await resp.text();
      const hasCrash = CRASH_WORDS.some((w) => text.includes(w));
      const ok = resp.status === 200 && !hasCrash;
      if (ok) okPages++; else check('页 ' + page, false, `status=${resp.status} crash=${hasCrash}`);
    } catch (e) { check('页 ' + page, false, String(e.message).slice(0, 60)); }
  }
  check(`逐页 transform ${okPages}/${PAGES.length}`, okPages === PAGES.length);

  // 3. 素材文件服务抽查
  for (const asset of ['/assets/mx/box/8001.svg', '/assets/mx/goods/10000.webp', '/assets/mx/banner/banner-1.svg']) {
    try {
      const resp = await fetch('http://localhost:5173' + asset);
      check('素材 ' + asset, resp.ok);
    } catch (e) { check('素材 ' + asset, false, e.message); }
  }

  const fs = require('fs');
  const outDir = path.join(__dirname, '..', '..', '..', '..', 'docs', 'reports', 'LOOP-C');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'smoke-render.txt'),
    `# smoke-render ${new Date().toISOString()}\n` + results.map((r) => (r.pass ? 'PASS' : 'FAIL') + ' ' + r.name + (r.detail ? ' — ' + r.detail : '')).join('\n'));
  console.log(`\n[smoke-render] ${results.filter((r) => r.pass).length}/${results.length} PASS`);
  const allOk = results.every((r) => r.pass);
  try { apiProc.kill(); h5Proc.kill(); } catch { /* ignore */ }
  process.exit(allOk ? 0 : 1);
}

const path = require('path');
main().catch((e) => { console.error('[smoke-render] FATAL', e.message); process.exit(1); });
