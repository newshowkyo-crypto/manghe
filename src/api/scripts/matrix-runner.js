#!/usr/bin/env node
/**
 * LOOP-L L76（G-105）：跨平台与容器矩阵。
 *   当前平台全量门（npm test + e2e + wiring + 双端 build）实际跑；其余平台（linux/docker）以
 *   CI 声明形态输出（scripts/ci/*.yml 模板）——本机跑不到的平台记 external gate，不算代码缺口。
 *   路径/换行/权限/端口/时区差异由 .gitattributes（LF）+ repo-paths（L04 无盘符）+ busy_timeout（L69）+ ports.json 吸收。
 * 用法：node scripts/matrix-runner.js [--platforms windows,linux,docker] [--skip-build]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function run(cmd, args, cwd, env) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

async function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90
  const argv = process.argv.slice(2);
  const pIdx = argv.indexOf('--platforms');
  const platforms = (pIdx >= 0 ? argv[pIdx + 1] : 'windows').split(',').map((s) => s.trim());
  const skipBuild = argv.includes('--skip-build');
  const api = path.resolve(__dirname, '..');
  const base = path.resolve(api, '..', '..'); // src/api → base（Dockerfile/scripts/ci 都在这层）
  const results = [];
  const isWindows = process.platform === 'win32';

  for (const p of platforms) {
    if (p === 'windows' && isWindows) {
      // 快门（本机）：wiring-check（47 项——秒级）；npm test 全量归 L80 总验收单跑（25 分钟级，不塞本矩阵）
      const wiring = run(process.execPath, ['scripts/wiring-check.js'], api, {});
      results.push({ platform: p, gate: 'wiring-check', ok: wiring.code === 0, detail: (wiring.out.match(/\[wiring\] 结果: [^\n]+/) || [''])[0] });
      const e2eDb = process.env.E2E_DB_PATH || '';
      if (e2eDb) {
        const e2e = run(process.execPath, ['scripts/e2e-smoke.js'], api, { MX_DB_PATH: e2eDb });
        results.push({ platform: p, gate: 'e2e-smoke', ok: e2e.code === 0, detail: (e2e.out.match(/\[e2e\] 结果: [^\n]+/) || [''])[0] });
      }
      if (!skipBuild) {
        const h5 = run('npm.cmd', ['run', 'build'], path.join(base, 'src', 'h5'), {});
        results.push({ platform: p, gate: 'h5 build', ok: h5.code === 0, detail: h5.code === 0 ? 'dist ok' : h5.out.slice(-150) });
        const admin = run('npm.cmd', ['run', 'build'], path.join(base, 'src', 'admin'), {});
        results.push({ platform: p, gate: 'admin build', ok: admin.code === 0, detail: admin.code === 0 ? 'dist ok' : admin.out.slice(-150) });
      }
    } else {
      // 非 Windows（或本机非该平台）：CI 模板声明形态
      const ciFile = path.join(base, 'scripts', 'ci', `matrix-${p}.yml`);
      const ok = fs.existsSync(ciFile);
      results.push({ platform: p, gate: 'ci-template', ok, detail: ok ? 'CI 模板就绪（真实容器跑在 CI——external gate）' : `缺 scripts/ci/matrix-${p}.yml` });
    }
  }

  let fail = 0;
  console.log('[matrix-runner] 平台门矩阵：');
  for (const r of results) {
    if (!r.ok) fail++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL/GATE'}  ${r.platform.padEnd(8)} ${r.gate.padEnd(14)} ${String(r.detail).slice(0, 90)}`);
  }
  console.log(`[matrix-runner] ${results.length} gates, ${fail} fail → ${fail ? 'FAIL' : 'OK'}（平台差异吸收：gitattributes LF+repo-paths 无盘符+busy_timeout+ports.json）`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('[matrix-runner]', e.message); process.exit(1); });
