// dev-probe（任务卡 C01 / P0 回归包）：P0-2/P0-3 教训的永久机器化回归
// 四种探活组合全 200 才 PASS：直连/经 5173 proxy × 带 Origin/无 Origin
// 用法：node scripts/dev-probe.js（前导 MX_DB_PATH；需 API+Vite 双端已起）
const BASE_API = 'http://127.0.0.1:3000';
const BASE_PROXY = 'http://localhost:5173';
const results = [];

async function probe(label, base, path, withOrigin) {
  const headers = withOrigin ? { Origin: 'http://localhost:5173' } : {};
  try {
    const resp = await fetch(base + path, { headers, signal: AbortSignal.timeout(8000) });
    const ok = resp.ok;
    results.push({ label: `${label} ${withOrigin ? '带Origin' : '无Origin'}`, ok, status: resp.status });
    console.log((ok ? '✔' : '✘') + ` ${label} (${withOrigin ? '带Origin' : '无Origin'}) → ${resp.status}`);
    return ok;
  } catch (e) {
    results.push({ label: `${label} ${withOrigin ? '带Origin' : '无Origin'}`, ok: false, detail: String(e.cause?.code || e.message).slice(0, 60) });
    console.log('✘' + ` ${label} (${withOrigin ? '带Origin' : '无Origin'}) → ${String(e.cause?.code || e.message).slice(0, 60)}`);
    return false;
  }
}

async function main() {
  const paths = ['/health', '/api/fair/list'];
  let allOk = true;
  for (const path of paths) {
    for (const base of [BASE_API, BASE_PROXY]) {
      const label = `${base === BASE_API ? '直连3000' : 'proxy5173'} ${path}`;
      const a = await probe(label, base, path, true);
      const b = await probe(label, base, path, false);
      // fair/list 额外验 12 盒（无 Origin 直连形态，素材链闭环）
      if (path === '/api/fair/list' && a) {
        const j = await fetch(base + path, { headers: { Origin: 'http://localhost:5173' } }).then((r) => r.json()).catch(() => null);
        const n = j && j.data ? (j.data.boxes || []).length : -1;
        results.push({ label: `${label} 盒数=12`, ok: n === 12 });
        console.log((n === 12 ? '✔' : '✘') + ` ${label} 盒数=${n}`);
        if (n !== 12) allOk = false;
      }
      if (!a || !b) allOk = false;
    }
  }
  console.log(`\n[dev-probe] ${results.filter((r) => r.ok).length}/${results.length} PASS`);
  process.exit(allOk ? 0 : 1);
}

main();
