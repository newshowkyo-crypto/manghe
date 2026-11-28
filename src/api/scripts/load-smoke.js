#!/usr/bin/env node
/**
 * LOOP-L L69（G-100b）：并发与容量边界——load-smoke（本地 mock 态，无真实 provider 流量）。
 *   阶梯并发打本地 API（/api/fair/list 读 + /api/campaign/list 读），输出 p50/p95/错误率与容量建议；
 *   收口决策：不向真实 provider 发压测流量——只打本进程只读端点（fair/list 为公开只读）。
 * 用法：node scripts/load-smoke.js --profile preprod（需 MX_DB_PATH；V6_ISOLATED_TEST=1 起 3801 端口）
 *   profile: quick(20 req) | preprod(120 req, 阶梯 3 档)
 */
'use strict';
const { spawn } = require('child_process');
const path = require('path');

const PROFILES = {
  quick: { total: 20, steps: [5, 10, 20], port: 3801 },
  preprod: { total: 120, steps: [10, 40, 120], port: 3801 },
};

async function hit(base, n, concurrency) {
  const lat = [];
  let errors = 0;
  const worker = async (k) => {
    for (let i = k; i < n; i += concurrency) {
      const t0 = Date.now();
      try {
        const r = await fetch(base + '/api/fair/list', { signal: AbortSignal.timeout(8000) });
        if (!r.ok) errors++;
        else await r.json();
      } catch { errors++; }
      lat.push(Date.now() - t0);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, n) }, (_, k) => worker(k)));
  lat.sort((a, b) => a - b);
  const pct = (p) => lat[Math.min(lat.length - 1, Math.floor(lat.length * p))] || 0;
  return { n: lat.length, errors, p50: pct(0.5), p95: pct(0.95), max: lat[lat.length - 1] || 0 };
}

async function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90
  const argv = process.argv.slice(2);
  const profIdx = argv.indexOf('--profile');
  const profile = profIdx >= 0 ? argv[profIdx + 1] : 'quick';
  const cfg = PROFILES[profile];
  if (!cfg) { console.error('[load-smoke] 未知 profile：' + profile); process.exit(2); }

  // 子进程按当前 env 起隔离服务（mock 态——无真实 provider 流量）；JWT_SECRET 缺省兜底（本地压测）
  const child = spawn(process.execPath, ['index.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, JWT_SECRET: process.env.JWT_SECRET || 'load-smoke-local-secret-16+;', NODE_ENV: process.env.NODE_ENV === 'production' ? 'production' : 'staging', PORT: String(cfg.port), HOST: '127.0.0.1', V6_ISOLATED_TEST: '1' },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${cfg.port}`;
  // 等就绪
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try { const r = await fetch(base + '/health', { signal: AbortSignal.timeout(1000) }); up = r.ok; } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  if (!up) { try { child.kill(); } catch { /* */ } console.error('[load-smoke] 服务未就绪'); process.exit(2); }

  console.log(`[load-smoke] profile=${profile} 目标=${base}（只读端点 fair/list——不向真实 provider 发压测流量）`);
  const results = [];
  for (const n of cfg.steps) {
    const r = await hit(base, n, Math.min(20, n));
    results.push({ step: n, ...r });
    const errRate = r.n ? (r.errors / r.n * 100).toFixed(1) : '0.0';
    console.log(`  阶梯 n=${n}: p50=${r.p50}ms p95=${r.p95}ms max=${r.max}ms 错误率=${errRate}%`);
  }
  try { child.kill(); } catch { /* */ }
  const last = results[results.length - 1];
  const errRate = last.n ? last.errors / last.n : 0;
  const advice = last.p95 < 800 && errRate < 0.02
    ? '容量建议：当前单实例可承载该阶梯；上线前按 L72 阈值配置告警'
    : '容量建议：p95 或错误率超阈——检查 SQLite busy/限流参数（L13）后再扩容';
  console.log('[load-smoke] ' + advice);
  const ok = errRate < 0.05 && last.p95 < 2000;
  console.log(`[load-smoke] ${ok ? 'PASS' : 'FAIL'}（p95=${last.p95}ms 错误率=${(errRate * 100).toFixed(1)}%）`);
  process.exit(ok ? 0 : 1);
}

if (require.main === module) main();
module.exports = { PROFILES, hit };
