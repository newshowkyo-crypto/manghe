#!/usr/bin/env node
/**
 * load-test.mjs — 零依赖 API 压测工具（Node >= 20，仅用内置模块 + 全局 fetch）
 *
 * 用法（示例见 scripts/perf/README.md）：
 *   node scripts/perf/load-test.mjs --target http://127.0.0.1:3999 \
 *     --scenario public-read --stages 10:30,25:30,50:30,100:30,200:30,400:30 \
 *     --out docs/perf/results/load-baseline-public-read.json \
 *     --server-pid <被测实例PID> --db-path <被测库路径> \
 *     --rate-max 10000000 --rate-window 60000
 *
 * 场景：public-read / member-read / admin-read / member-write / mixed / single-probe
 * 令牌：从环境变量 MEMBER_TOKEN / ADMIN_TOKEN 读取（多个会员令牌用逗号分隔）。
 *       令牌只在进程内存中流转，绝不写入任何文件。
 * 排除：支付/资金接口（/api/pay*、/api/wallet*、/api/member/wallet、/api/cashout*、
 *       /api/recycle*、/api/callback/*、/admin/pay*、/admin/cashout*、/admin/wallet*）
 *       一律不进任何场景（编队安全红线 §1.1 / §0）。
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* ----------------------------- CLI ----------------------------- */
function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++; }
      else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

/* --------------------------- 场景定义 ---------------------------
 * 端点清单以 H5 真实调用为准（src/h5/src/views/Home.vue / BoxDetail.vue / Shop.vue、
 * src/h5/src/router/index.js）与后台只读 GET（统计/列表类）。
 * {{box}} / {{goods}} 由主线程在启动时从目标实例探测真实 id 后填充。
 */
function buildScenarios(ids) {
  const box = ids.box_id;
  const goods = ids.goods_id;
  const S = {
    'public-read': [
      { name: 'GET /api/fair/list', method: 'GET', path: '/api/fair/list', weight: 3 },
      { name: 'GET /api/box/detail/:id', method: 'GET', path: `/api/box/detail/${box}`, weight: 3 },
      { name: 'GET /api/fair/box/:id', method: 'GET', path: `/api/fair/box/${box}`, weight: 2 },
      { name: 'GET /api/goods/list', method: 'GET', path: '/api/goods/list?limit=100&page=1', weight: 2 },
      { name: 'GET /api/goods/boxes/:id', method: 'GET', path: `/api/goods/boxes/${goods}`, weight: 2, expectCodes: [200, 404] },
      { name: 'GET /api/config/banners', method: 'GET', path: '/api/config/banners', weight: 2 },
      { name: 'GET /api/config/system', method: 'GET', path: '/api/config/system', weight: 1 },
      { name: 'GET /api/track/region-policy', method: 'GET', path: '/api/track/region-policy', weight: 2 },
      { name: 'GET /api/popup/config', method: 'GET', path: '/api/popup/config', weight: 1 },
    ],
    'member-read': [
      { name: 'GET /api/member/balance', method: 'GET', path: '/api/member/balance', weight: 2, auth: 'member' },
      { name: 'GET /api/member/address/list', method: 'GET', path: '/api/member/address/list', weight: 2, auth: 'member' },
      { name: 'GET /api/member/security', method: 'GET', path: '/api/member/security', weight: 1, auth: 'member' },
      { name: 'GET /api/fair/opens', method: 'GET', path: '/api/fair/opens?limit=20&page=1', weight: 2, auth: 'member' },
      { name: 'GET /api/campaign/leaderboard', method: 'GET', path: '/api/campaign/leaderboard', weight: 1, auth: 'member' },
      { name: 'GET /api/complaint_api/my_list', method: 'GET', path: '/api/complaint_api/my_list?page=1&limit=10', weight: 1, auth: 'member' },
      { name: 'GET /api/track/region-policy(auth)', method: 'GET', path: '/api/track/region-policy', weight: 1, auth: 'member' },
    ],
    'admin-read': [
      { name: 'GET /admin/stats/daily', method: 'GET', path: '/admin/stats/daily', weight: 2, auth: 'admin' },
      { name: 'GET /admin/boxes_lite', method: 'GET', path: '/admin/boxes_lite', weight: 2, auth: 'admin' },
      { name: 'GET /admin/opens/list', method: 'GET', path: '/admin/opens/list?limit=20&page=1', weight: 2, auth: 'admin' },
      { name: 'GET /admin/kyc/queue', method: 'GET', path: '/admin/kyc/queue', weight: 1, auth: 'admin' },
      { name: 'GET /admin/mx/service_config', method: 'GET', path: '/admin/mx/service_config', weight: 1, auth: 'admin' },
      { name: 'GET /admin/region/config', method: 'GET', path: '/admin/region/config', weight: 1, auth: 'admin' },
    ],
    // member-write：非支付/非资金/非下单的会员写接口 —— 收货地址增改删（自清理循环，不产生任何扣款/订单）。
    // 走 scripts 式固定序列：create → update → delete →（循环），update/delete 使用本 VU 上一步 create 的 id。
    'member-write': [
      { name: 'POST /api/address (create)', method: 'POST', path: '/api/address/create', auth: 'member', scripted: 'create',
        body: { name: 'Perf Tester', phone: '5512345678', province: 'CDMX', city: 'Coyoacan', district: 'Del Valle', detail: 'Av Insurgentes Sur 1234 Int 5', postcode: '03100', is_default: 0 } },
      { name: 'PUT /api/address/update/:id', method: 'PUT', path: '/api/address/update/{{addrId}}', auth: 'member', scripted: 'update',
        body: { name: 'Perf Tester 2', phone: '5512345678', province: 'CDMX', city: 'Coyoacan', district: 'Del Valle', detail: 'Av Insurgentes Sur 5678 Int 3', postcode: '03100', is_default: 0 } },
      { name: 'DELETE /api/address/delete/:id', method: 'DELETE', path: '/api/address/delete/{{addrId}}', auth: 'member', scripted: 'delete' },
    ],
    'single-probe': [],
  };
  // mixed：按浏览比例混合（public 70% / member-read 20% / admin-read 4%；不含写操作）
  const mix = (specs, totalWeight) => specs.map(s => ({ ...s, weight: s.weight * totalWeight }));
  S['mixed'] = [
    ...mix(S['public-read'], 7),
    ...mix(S['member-read'], 2),
    ...mix(S['admin-read'], 0.4),
  ];
  return S;
}

/* --------------------------- 工具函数 --------------------------- */
function percentile(sortedArr, p) {
  const n = sortedArr.length;
  if (!n) return null;
  if (n === 1) return sortedArr[0];
  const idx = Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1));
  return sortedArr[idx];
}
function summarizeLat(arr) {
  if (!arr.length) return null;
  const sorted = Float64Array.from(arr).sort();
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n: sorted.length,
    mean: +(sum / sorted.length).toFixed(3),
    min: +sorted[0].toFixed(3),
    p50: +percentile(sorted, 50).toFixed(3),
    p90: +percentile(sorted, 90).toFixed(3),
    p95: +percentile(sorted, 95).toFixed(3),
    p99: +percentile(sorted, 99).toFixed(3),
    max: +sorted[sorted.length - 1].toFixed(3),
  };
}

/* =========================== 主线程 =========================== */
async function main() {
  const args = parseArgs(process.argv.slice(2));
  const target = (args.target || 'http://127.0.0.1:3999').replace(/\/+$/, '');
  const scenario = args.scenario || 'public-read';
  const workers = Math.max(1, Math.min(6, Number(args.workers || 6))); // 发压线程 ≤ 6（客户机与服务端同机）
  const timeoutMs = Number(args.timeout || 15000);
  const out = args.out || null;
  const rateMax = args['rate-max'] ? Number(args['rate-max']) : null;
  const rateWindow = args['rate-window'] ? Number(args['rate-window']) : null;
  const serverPid = args['server-pid'] ? Number(args['server-pid']) : null;
  const dbPath = args['db-path'] ? String(args['db-path']) : null;
  const warmupMs = args['no-warmup'] ? 0 : (args.warmup ? Number(args.warmup) : 3000);

  // 模式
  const isSpike = !!args.spike;
  const soakSec = args.soak ? Math.min(300, Number(args.soak)) : null; // 稳态上限 5 分钟
  const singleProbe = scenario === 'single-probe';
  const cleanupAddresses = !!args['cleanup-addresses'];

  let stagesSpec;
  if (isSpike) {
    const peak = Number(args['spike-peak'] || 400);
    const pre = Math.max(2, Math.min(10, Number(args['spike-pre'] || 5)));
    const hold = Number(args['spike-hold'] || 30);
    const post = Number(args['spike-post'] || 45);
    stagesSpec = `${pre}:${pre},${peak}:${hold},${Math.max(2, pre)}:${post}`;
  } else if (soakSec) {
    stagesSpec = `${Number(args.vus || 50)}:${soakSec}`;
  } else if (args.stages) {
    stagesSpec = String(args.stages);
  } else {
    stagesSpec = '10:30,25:30,50:30,100:30,200:30,400:30';
  }
  const stages = stagesSpec.split(',').map(s => {
    const [c, d] = s.split(':').map(Number);
    if (!Number.isFinite(c) || !Number.isFinite(d) || c < 1 || d < 1) throw new Error(`bad stage "${s}"`);
    return { vus: c, durationS: d };
  });

  const memberTokens = (process.env.MEMBER_TOKEN || '').split(',').map(s => s.trim()).filter(Boolean);
  const adminToken = (process.env.ADMIN_TOKEN || '').trim();

  // ---- 目标健康检查 + id 探测 ----
  const health = await fetch(target + '/health', { signal: AbortSignal.timeout(5000) });
  if (!health.ok) throw new Error(`target ${target} /health not ok: ${health.status}`);

  const ids = { box_id: null, goods_id: null };
  try {
    const fair = await (await fetch(target + '/api/fair/list', { signal: AbortSignal.timeout(timeoutMs) })).json();
    const boxes = fair?.data?.boxes || [];
    if (boxes.length) ids.box_id = boxes[Math.floor(boxes.length / 2)].id; // 取中间一个在售盒
  } catch { /* 下面用兜底 */ }
  try {
    const gl = await (await fetch(target + '/api/goods/list?limit=100&page=1', { signal: AbortSignal.timeout(timeoutMs) })).json();
    const list = gl?.data?.list || [];
    if (list.length) ids.goods_id = list[0].id;
  } catch { /* 兜底 */ }
  if (!ids.box_id) ids.box_id = 8001;
  if (!ids.goods_id) ids.goods_id = 10000;

  const scenarios = buildScenarios(ids);
  if (!scenarios[scenario]) throw new Error(`unknown scenario ${scenario}; known: ${Object.keys(scenarios).join(', ')}`);
  const specs = scenarios[scenario];

  // 令牌需求校验
  const needsMember = specs.some(s => s.auth === 'member');
  const needsAdmin = specs.some(s => s.auth === 'admin');
  if (needsMember && !memberTokens.length) throw new Error('scenario requires MEMBER_TOKEN env (mint via seed-perf-actors.mjs)');
  if (needsAdmin && !adminToken) throw new Error('scenario requires ADMIN_TOKEN env');

  // ---- 资源采样器（被测进程 CPU / RSS + SQLite WAL 增长）----
  const sampler = startSampler({ serverPid, dbPath, intervalMs: 2000 });

  // ---- single-probe：单用户串行基线（不经 worker）----
  if (singleProbe) {
    const result = await runSingleProbe({ target, specs, memberTokens, adminToken, timeoutMs, perEndpoint: Number(args.count || 200) });
    await sampler.stop();
    result.meta = fillMeta({ args, target, scenario, stages, workers, timeoutMs, rateMax, rateWindow, serverPid, memberTokens, adminToken, ids, samplerResult: sampler.summary() });
    if (out) writeOut(out, result);
    printSingleProbe(result);
    return;
  }

  // ---- worker 池 ----
  const pool = [];
  for (let i = 0; i < workers; i++) {
    pool.push(new Worker(new URL(import.meta.url), {
      workerData: { role: 'worker', workerId: i, target, timeoutMs, timeline: isSpike },
    }));
  }
  const ready = Promise.all(pool.map(w => new Promise((res, rej) => {
    w.once('message', (m) => m.type === 'ready' ? res() : rej(new Error('worker not ready')));
    w.once('error', rej);
  })));
  await ready;

  const runStageOnPool = (stage, durationS, collectTimeline) => new Promise((resolve) => {
    const perWorker = Array.from({ length: workers }, () => []);
    // VU 分配：尽量把连续 VU 交给同一 worker，减少令牌池交错
    let assigned = 0;
    for (let v = 0; v < stage.vus; v++) { perWorker[v % workers].push(v); assigned++; }
    const results = [];
    let done = 0;
    const onStart = (w, msg) => {
      if (msg.type === 'stageResult' && msg.stageKey === stage.key) {
        results.push(msg); done++;
        if (done === workers) {
          for (const ww of pool) ww.off('message', onStart);
          resolve(results);
        }
      }
    };
    pool.forEach((w) => {
      w.on('message', (m) => onStart(w, m));
      w.postMessage({
        type: 'stage', stageKey: stage.key, vus: perWorker[pool.indexOf(w)].length,
        durationMs: Math.round(durationS * 1000), specs,
        memberTokens: needsMember ? memberTokens : [], adminToken: needsAdmin ? adminToken : '',
        scripted: scenario === 'member-write', timeline: collectTimeline,
      });
    });
  });

  const result = { meta: null, warmup: null, stages: [], recovery: null, timeline: [], resource_timeline: [] };
  const t0 = Date.now();

  if (warmupMs > 0) {
    const wres = await runStageOnPool({ key: 'warmup', vus: Math.min(5, stages[0].vus) }, warmupMs / 1000, false);
    const agg = aggregateStage(wres);
    result.warmup = { seconds: +(warmupMs / 1000).toFixed(1), requests: agg.requests, rps: agg.rps };
    process.stdout.write(`[warmup] ${agg.requests} req, ${agg.rps} req/s (discarded)\n`);
  }

  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    const key = `stage${i + 1}`;
    const snapStart = sampler.snapshot();
    const res = await runStageOnPool({ key, vus: st.vus }, st.durationS, isSpike);
    const snapEnd = sampler.snapshot();
    const agg = aggregateStage(res);
    const stageOut = {
      index: i + 1, concurrency: st.vus, duration_s: st.durationS,
      requests: agg.requests, rps: agg.rps,
      latency_ms: agg.latency, errors: agg.errors, status_counts: agg.statusCounts,
      per_endpoint: agg.perEndpoint,
      server: sampler.diff(snapStart, snapEnd),
    };
    result.stages.push(stageOut);
    if (isSpike && res[0] && res[0].timeline) {
      for (const r of res) {
        if (!r.timeline) continue;
        const t = r.timeline; // stride-2: [ts, latency]
        for (let k = 0; k < t.length; k += 2) result.timeline.push({ t: t[k], ms: t[k + 1] });
      }
    }
    const lat = stageOut.latency_ms || {};
    process.stdout.write(`[stage ${i + 1}/${stages.length}] vus=${st.vus} ${st.durationS}s -> ${stageOut.requests} req, ${agg.rps} req/s, p50=${lat.p50}ms p95=${lat.p95}ms p99=${lat.p99}ms, errors=${agg.errorTotal}${agg.errorTotal ? ` (${JSON.stringify(agg.errors)})` : ''}\n`);
  }

  // 资源时间线
  result.resource_timeline = sampler.timeline();
  await sampler.stop();

  if (isSpike) result.recovery = analyzeRecovery(result.timeline, result.stages);
  if (soakSec) result.soak = analyzeSoak(result, sampler);

  // 可选：清理 member-write 残留地址（仅删除压测会员名下的地址，自清理）
  if (cleanupAddresses && needsMember) {
    const removed = await cleanupMemberAddresses(target, memberTokens, timeoutMs);
    result.address_cleanup = { removed };
  }

  result.meta = fillMeta({ args, target, scenario, stages, workers, timeoutMs, rateMax, rateWindow, serverPid, memberTokens, adminToken, ids, samplerResult: sampler.summary(), wallS: (Date.now() - t0) / 1000 });
  result.verdict = analyzeSaturation(result.stages);

  if (out) writeOut(out, result);
  printStages(result);

  for (const w of pool) await w.terminate();
}

function fillMeta({ args, target, scenario, stages, workers, timeoutMs, rateMax, rateWindow, serverPid, memberTokens, adminToken, ids, samplerResult, wallS }) {
  return {
    tool: 'scripts/perf/load-test.mjs',
    started_at: new Date().toISOString(),
    target, scenario,
    stages: stages.map(s => `${s.vus}:${s.durationS}`).join(','),
    workers, timeout_ms: timeoutMs,
    rate_limit_max: rateMax, rate_limit_window_ms: rateWindow,
    server_pid: serverPid || null,
    member_token_count: memberTokens.length,
    admin_token_used: !!adminToken,
    resolved_ids: ids,
    same_host_loadgen_and_server: true, // 客户机与服务端同机——结果偏保守
    node_version: process.version,
    sampler: samplerResult,
    wall_seconds: wallS ? +wallS.toFixed(1) : undefined,
    notes: {
      keep_alive: 'undici global fetch, 连接池 keep-alive 默认开启',
      exclusion: '支付/资金接口零覆盖（见报告附录）',
      spike: args.spike || undefined,
      soak_seconds: args.soak ? Number(args.soak) : undefined,
    },
  };
}

function writeOut(out, obj) {
  const p = path.resolve(out);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 1));
  process.stdout.write(`[out] ${p}\n`);
}

/* ----------------------- single-probe 实现 ----------------------- */
async function runSingleProbe({ target, specs, memberTokens, adminToken, timeoutMs, perEndpoint }) {
  // single-probe 场景 = 关键接口逐一串行测延迟（ anonymous + member + admin 全集）
  const all = specs.length ? specs : buildScenarios({ box_id: 8001, goods_id: 10000 })['public-read'];
  const extra = [
    ...buildScenarios({ box_id: 8001, goods_id: 10000 })['member-read'].map(s => ({ ...s, cond: 'member' })),
    ...buildScenarios({ box_id: 8001, goods_id: 10000 })['admin-read'].map(s => ({ ...s, cond: 'admin' })),
  ];
  const plan = [
    ...all.map(s => ({ spec: s, cond: s.auth || 'anon' })),
    ...extra.map(s => ({ spec: s, cond: s.auth })),
  ];
  const seen = new Set();
  const results = [];
  let mi = 0;
  for (const { spec, cond } of plan) {
    if (seen.has(spec.name)) continue;
    seen.add(spec.name);
    const token = cond === 'member' ? memberTokens[mi++ % memberTokens.length] : cond === 'admin' ? adminToken : null;
    if (cond !== 'anon' && !token) continue;
    const arr = [];
    const errs = {};
    const statusCounts = {};
    let bytes = 0;
    for (let i = 0; i < perEndpoint; i++) {
      const t = await oneRequest(target, spec, token, timeoutMs);
      arr.push(t.ms);
      bytes += t.bytes;
      if (t.errCat) errs[t.errCat] = (errs[t.errCat] || 0) + 1;
      statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
    }
    results.push({ name: spec.name, auth: cond, requests: perEndpoint, latency_ms: summarizeLat(arr), errors: errs, status_counts: statusCounts, bytes_total: bytes });
  }
  return { single_probe: { requests_per_endpoint: perEndpoint, results } };
}
function printSingleProbe(result) {
  process.stdout.write('\nendpoint,auth,requests,p50,p90,p95,p99,max,errors\n');
  for (const r of result.single_probe.results) {
    const l = r.latency_ms;
    const errTotal = Object.values(r.errors).reduce((a, b) => a + b, 0);
    process.stdout.write(`${r.name},${r.auth},${r.requests},${l.p50},${l.p90},${l.p95},${l.p99},${l.max},${errTotal}\n`);
  }
}

/* ----------------------- 阶段结果聚合 ----------------------- */
function aggregateStage(workerResults) {
  let requests = 0, bytes = 0, firstTs = Infinity, lastTs = 0;
  const all = [];
  const perEp = new Map();
  const errors = {};
  const statusCounts = {};
  for (const r of workerResults) {
    requests += r.count; bytes += r.bytes;
    firstTs = Math.min(firstTs, r.firstTs); lastTs = Math.max(lastTs, r.lastTs);
    for (const k of r.latencies) all.push(k);
    for (const [name, [cnt, arr]] of Object.entries(r.perEndpoint)) {
      if (!perEp.has(name)) perEp.set(name, { count: 0, arr: [], errors: {}, bytes: 0 });
      const e = perEp.get(name);
      e.count += cnt;
      e.bytes += r.perEndpointBytes?.[name] || 0;
      for (const v of arr) e.arr.push(v);
      for (const [k2, v2] of Object.entries(r.perEndpointErrors?.[name] || {})) e.errors[k2] = (e.errors[k2] || 0) + v2;
    }
    for (const [k, v] of Object.entries(r.errors || {})) errors[k] = (errors[k] || 0) + v;
    for (const [k, v] of Object.entries(r.statusCounts || {})) statusCounts[k] = (statusCounts[k] || 0) + v;
  }
  const durationS = Math.max(0.001, (lastTs - firstTs) / 1000);
  const perEndpoint = [...perEp.entries()].map(([name, e]) => ({
    name, requests: e.count, rps: +(e.count / durationS).toFixed(1),
    latency_ms: summarizeLat(e.arr), errors: e.errors,
    avg_bytes: e.count ? Math.round(e.bytes / e.count) : 0,
  })).sort((a, b) => b.requests - a.requests);
  const errorTotal = Object.values(errors).reduce((a, b) => a + b, 0);
  return {
    requests, bytes, rps: +(requests / durationS).toFixed(1),
    latency: summarizeLat(all), errors, statusCounts, perEndpoint, errorTotal,
  };
}

function analyzeSaturation(stages) {
  // 饱和点启发式：并发翻倍而吞吐增幅 < 5% 的第一档；p99 陡增拐点：p99 相对上一档增幅 > 100% 的第一档
  let sat = null, knee = null;
  for (let i = 1; i < stages.length; i++) {
    const a = stages[i - 1], b = stages[i];
    if (a.rps > 0 && b.rps / a.rps - 1 < 0.05 && sat === null) sat = { at_concurrency: b.concurrency, rps_a: a.rps, rps_b: b.rps };
    if (a.latency_ms?.p99 && b.latency_ms?.p99 && b.latency_ms.p99 > a.latency_ms.p99 * 2 && knee === null) {
      knee = { at_concurrency: b.concurrency, p99_a: a.latency_ms.p99, p99_b: b.latency_ms.p99 };
    }
  }
  const peak = stages.reduce((m, s) => (s.rps > (m?.rps || 0) ? s : m), null);
  return { throughput_saturation: sat, p99_knee: knee, peak_rps_stage: peak ? { concurrency: peak.concurrency, rps: peak.rps, p95_ms: peak.latency_ms?.p95, p99_ms: peak.latency_ms?.p99 } : null };
}

function analyzeRecovery(timeline, stages) {
  // 前段基线 p95（pre 阶段）vs 撤压后每秒 p95；恢复 = 撤压结束时刻起，首次连续 3 秒 p95 ≤ max(1.5×基线, 基线+20ms)
  if (!timeline.length) return null;
  const holdStage = stages.length >= 2 ? stages[1] : null;
  const preStage = stages[0];
  const holdEndT = null; // 由时间线推：取 latency 分布拐点不可靠，改用阶段时间戳
  void holdEndT; void holdStage;
  // 依时间戳分段：先按 sample 时间排序
  const sorted = timeline.slice().sort((a, b) => a.t - b.t);
  const tStart = sorted[0].t;
  const preDurMs = (preStage.duration_s || 0) * 1000;
  const holdDurMs = holdStage ? (holdStage.duration_s || 0) * 1000 : 0;
  const rampDownAt = tStart + preDurMs + holdDurMs;
  const pre = sorted.filter(s => s.t < tStart + preDurMs).map(s => s.ms).sort((a, b) => a - b);
  const baseline = percentile(pre, 95) ?? 20;
  const threshold = Math.max(baseline * 1.5, baseline + 20);
  const perSec = new Map();
  for (const s of sorted) {
    if (s.t < rampDownAt) continue;
    const sec = Math.floor((s.t - rampDownAt) / 1000);
    if (!perSec.has(sec)) perSec.set(sec, []);
    perSec.get(sec).push(s.ms);
  }
  const series = [...perSec.entries()].sort((a, b) => a[0] - b[0]).map(([sec, arr]) => ({ sec, p95: +percentile(arr.slice().sort((a, b) => a - b), 95).toFixed(1) }));
  let recovery_s = null;
  for (let i = 0; i < series.length; i++) {
    if (series[i].p95 <= threshold && series[i + 1]?.p95 <= threshold && series[i + 2]?.p95 <= threshold) { recovery_s = series[i].sec; break; }
  }
  return { baseline_p95_ms: +baseline.toFixed(1), recovery_threshold_ms: +threshold.toFixed(1), ramp_down_at_ms: rampDownAt, per_second_p95_after_rampdown: series, recovery_seconds: recovery_s };
}

function analyzeSoak(result, sampler) {
  const tl = sampler.timeline();
  const bucket = (n) => {
    const outB = [];
    for (let i = 0; i < tl.length; i += n) outB.push(tl.slice(i, i + n));
    return outB;
  };
  const cpuBuckets = bucket(5).map((b, i) => ({ bucket: i, cpu_avg_pct: +(b.reduce((a, s) => a + (s.cpu_pct || 0), 0) / b.length).toFixed(1), rss_max: Math.max(...b.map(s => s.rss || 0)), wal: b[b.length - 1].wal }));
  const errBuckets = [];
  const totalErr = result.stages.reduce((a, s) => a + Object.values(s.errors).reduce((x, y) => x + y, 0), 0);
  errBuckets.push({ total_errors: totalErr });
  return { resource_buckets_10s: cpuBuckets, errors: errBuckets[0], rss_first_last: tl.length > 1 ? { first: tl[0].rss, last: tl[tl.length - 1].rss } : null };
}

/* ----------------------- 资源采样器 ----------------------- */
function startSampler({ serverPid, dbPath, intervalMs }) {
  const timeline = [];
  let child = null;
  let lastCpu = null, lastT = null;
  let stopped = false;
  const walPath = dbPath ? dbPath + '-wal' : null;

  function sampleSync() {
    const s = { t: Date.now(), cpu_pct: null, rss: null, wal: null };
    if (walPath) { try { s.wal = fs.statSync(walPath).size; } catch { s.wal = 0; } }
    return s;
  }

  if (serverPid && process.platform === 'win32') {
    const cmd = `while($true){$p=Get-Process -Id ${serverPid} -ErrorAction SilentlyContinue;if($p){Write-Output ("{0} {1} {2}" -f [DateTimeOffset]::Now.ToUnixTimeMilliseconds(),$p.TotalProcessorTime.TotalSeconds,$p.WorkingSet64)};Start-Sleep -Milliseconds ${intervalMs}}`;
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
        const parts = line.split(/\s+/);
        if (parts.length === 3) {
          const t = Number(parts[0]), cpu = Number(parts[1]), rss = Number(parts[2]);
          const s = sampleSync(); s.t = t; s.cpu_raw = cpu; s.rss = rss;
          if (lastCpu !== null) {
            const wall = (t - lastT) / 1000;
            if (wall > 0) s.cpu_pct = +(((cpu - lastCpu) / wall) * 100).toFixed(1);
          }
          lastCpu = cpu; lastT = t;
          timeline.push(s);
        }
      }
    });
    child.on('error', () => { /* 采样失败不致命 */ });
  }

  return {
    snapshot() { return { len: timeline.length, lastCpu, lastT }; },
    diff(a, b) {
      const seg = timeline.slice(a.len, b.len === undefined ? timeline.length : b.len);
      if (!seg.length) return null;
      const cpu = seg.map(s => s.cpu_pct).filter(v => v !== null && v !== undefined);
      const rss = seg.map(s => s.rss).filter(v => v !== null && v !== undefined);
      const wal = seg.map(s => s.wal).filter(v => v !== null && v !== undefined);
      return {
        cpu_avg_pct_1core: cpu.length ? +(cpu.reduce((x, y) => x + y, 0) / cpu.length).toFixed(1) : null,
        cpu_max_pct_1core: cpu.length ? +Math.max(...cpu).toFixed(1) : null,
        rss_avg_bytes: rss.length ? Math.round(rss.reduce((x, y) => x + y, 0) / rss.length) : null,
        rss_max_bytes: rss.length ? Math.max(...rss) : null,
        wal_max_bytes: wal.length ? Math.max(...wal) : null,
        samples: seg.length,
      };
    },
    timeline() { return timeline.map(s => ({ t: s.t, cpu_pct: s.cpu_pct, rss: s.rss, wal: s.wal })); },
    summary() { return { enabled: !!serverPid, db_path: dbPath, interval_ms: intervalMs, samples: timeline.length }; },
    async stop() {
      stopped = true;
      if (child) { try { child.kill(); } catch { /* */ } }
      void stopped;
    },
  };
}

/* ----------------------- 地址清理 ----------------------- */
async function cleanupMemberAddresses(target, tokens, timeoutMs) {
  let removed = 0;
  for (const token of tokens) {
    try {
      const res = await fetch(target + '/api/address/list', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(timeoutMs) });
      const j = await res.json();
      const rows = j?.data || [];
      for (const r of rows) {
        await fetch(target + `/api/address/delete/${r.id}`, { method: 'DELETE', headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(timeoutMs) });
        removed++;
      }
    } catch { /* 忽略清理失败 */ }
  }
  return removed;
}

/* --------------------------- 打印 --------------------------- */
function printStages(result) {
  process.stdout.write('\nconcurrency,duration_s,requests,rps,p50,p90,p95,p99,max,errors,cpu_avg_pct,rss_max_mb,wal_max_mb\n');
  for (const s of result.stages) {
    const l = s.latency_ms || {};
    process.stdout.write(`${s.concurrency},${s.duration_s},${s.requests},${s.rps},${l.p50 ?? ''},${l.p90 ?? ''},${l.p95 ?? ''},${l.p99 ?? ''},${l.max ?? ''},${s.errorTotal ?? Object.values(s.errors || {}).reduce((a, b) => a + b, 0)},${s.server?.cpu_avg_pct_1core ?? ''},${s.server?.rss_max_bytes ? (s.server.rss_max_bytes / 1048576).toFixed(1) : ''},${s.server?.wal_max_bytes ? (s.server.wal_max_bytes / 1048576).toFixed(2) : ''}\n`);
  }
  if (result.verdict) {
    const v = result.verdict;
    process.stdout.write(`\n[verdict] peak=${JSON.stringify(v.peak_rps_stage)} saturation=${JSON.stringify(v.throughput_saturation)} p99_knee=${JSON.stringify(v.p99_knee)}\n`);
  }
}

/* =========================== Worker =========================== */
function workerMain() {
  const { target, timeoutMs, workerId } = workerData;
  let timelineOn = !!workerData.timeline;
  let tokenIdx = 0;
  parentPort.postMessage({ type: 'ready', workerId });

  function nextToken(tokens) { return tokens.length ? tokens[tokenIdx++ % tokens.length] : null; }

  async function oneRequest(base, spec, token, timeout) {
    const url = base + spec.pathResolved;
    const headers = { 'accept': 'application/json' };
    let body;
    if (spec.body) { headers['content-type'] = 'application/json'; body = JSON.stringify(spec.body); }
    if (token) headers.authorization = 'Bearer ' + token;
    const t0 = performance.now();
    let status = 0, errCat = null, code = null, bytes = 0, jbody = null;
    try {
      const res = await fetch(url, { method: spec.method || 'GET', headers, body, signal: AbortSignal.timeout(timeout) });
      status = res.status;
      const text = await res.text();
      bytes = Buffer.byteLength(text);
      if (status === 429) errCat = 'rate_limited';
      else if (status >= 400) errCat = 'http_' + status;
      else {
        try {
          const j = JSON.parse(text);
          jbody = j;
          code = j && j.code !== undefined ? j.code : 'no_code';
          const ok = !spec.expectCodes || spec.expectCodes.includes(j.code) || j.code === 200;
          if (!ok) errCat = 'bad_code_' + j.code;
        } catch { errCat = 'bad_json'; }
      }
    } catch (e) {
      errCat = e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout'
        : (e && e.cause && e.cause.code ? 'conn_' + e.cause.code : 'error');
    }
    return { ms: performance.now() - t0, status, errCat, bytes, code, body: jbody };
  }

  function resolveSpecs(specs, state) {
    return specs.map(s => ({ ...s, pathResolved: s.path.replace('{{addrId}}', state.addrId != null ? state.addrId : '0') }));
  }

  parentPort.on('message', async (msg) => {
    if (msg.type !== 'stage') return;
    const { stageKey, vus, durationMs, specs, memberTokens, adminToken, scripted } = msg;
    timelineOn = !!msg.timeline;
    const lat = [];
    const perEp = new Map();
    const errors = {};
    const statusCounts = {};
    let bytes = 0, count = 0, firstTs = Infinity, lastTs = 0;
    const tl = timelineOn ? [] : null;
    const end = Date.now() + durationMs;

    const record = (spec, r) => {
      count++; bytes += r.bytes;
      const now = Date.now();
      firstTs = Math.min(firstTs, now); lastTs = Math.max(lastTs, now);
      lat.push(r.ms);
      if (!perEp.has(spec.name)) perEp.set(spec.name, { arr: [], errors: {}, bytes: 0 });
      const e = perEp.get(spec.name);
      e.arr.push(r.ms);
      e.bytes += r.bytes;
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
      if (r.errCat) { errors[r.errCat] = (errors[r.errCat] || 0) + 1; e.errors[r.errCat] = (e.errors[r.errCat] || 0) + 1; }
      if (tl) tl.push(now, r.ms);
    };

    async function vuAnon() {
      const mySpecs = resolveSpecs(specs, {});
      let i = Math.floor(Math.random() * 1000);
      const totalW = mySpecs.reduce((a, s) => a + (s.weight || 1), 0);
      while (Date.now() < end) {
        let pick = Math.random() * totalW;
        let spec = mySpecs[0];
        for (const s of mySpecs) { pick -= (s.weight || 1); if (pick <= 0) { spec = s; break; } }
        const r = await oneRequest(target, spec, null, timeoutMs);
        record(spec, r);
        i++;
      }
    }

    async function vuTokenized(tokens, adminMode) {
      const mySpecs = resolveSpecs(specs, {});
      const totalW = mySpecs.reduce((a, s) => a + (s.weight || 1), 0);
      while (Date.now() < end) {
        let pick = Math.random() * totalW;
        let spec = mySpecs[0];
        for (const s of mySpecs) { pick -= (s.weight || 1); if (pick <= 0) { spec = s; break; } }
        const tok = adminMode ? (adminToken || null) : nextToken(memberTokens);
        const r = await oneRequest(target, spec, tok, timeoutMs);
        record(spec, r);
      }
    }

    // 混合场景（public + member + admin 同场景）：按端点的 auth 属性选令牌
    async function vuHybrid(tokens) {
      const mySpecs = resolveSpecs(specs, {});
      const totalW = mySpecs.reduce((a, s) => a + (s.weight || 1), 0);
      while (Date.now() < end) {
        let pick = Math.random() * totalW;
        let spec = mySpecs[0];
        for (const s of mySpecs) { pick -= (s.weight || 1); if (pick <= 0) { spec = s; break; } }
        const tok = spec.auth === 'admin' ? (adminToken || null) : spec.auth === 'member' ? nextToken(tokens) : null;
        const r = await oneRequest(target, spec, tok, timeoutMs);
        record(spec, r);
      }
    }

    async function vuScripted(tokens) {
      const state = { addrId: null, phase: 0, token: nextToken(tokens) };
      while (Date.now() < end) {
        const seq = resolveSpecs(specs, state);
        const spec = seq[state.phase % seq.length];
        // 同一个 create→update→delete 周期必须用同一个会员令牌（地址归属同一会员）
        if (state.phase === 0 && state.addrId === null) state.token = nextToken(tokens);
        const tok = state.token;
        const r = await oneRequest(target, spec, tok, timeoutMs);
        record(spec, r);
        // 状态推进：create 成功记录返回的 id → update → delete 后清空 → 下一轮 create
        if (spec.scripted === 'create') {
          state.addrId = r.body && r.body.code === 200 && r.body.data && r.body.data.id ? r.body.data.id : null;
          state.phase = 1;
        } else if (spec.scripted === 'update') {
          state.phase = 2;
        } else {
          state.addrId = null;
          state.phase = 0;
        }
      }
    }

    const jobs = [];
    const hasAdmin = specs.some(s => s.auth === 'admin');
    const hasMember = specs.some(s => s.auth === 'member');
    for (let v = 0; v < vus; v++) {
      if (scripted) jobs.push(vuScripted(memberTokens));
      else if (hasAdmin && hasMember) jobs.push(vuHybrid(memberTokens));
      else if (hasAdmin) jobs.push(vuTokenized([], true));
      else if (hasMember) jobs.push(vuTokenized(memberTokens, false));
      else jobs.push(vuAnon());
    }
    await Promise.allSettled(jobs);

    const perEndpoint = {};
    for (const [name, e] of perEp) perEndpoint[name] = [e.arr.length, e.arr];
    parentPort.postMessage({
      type: 'stageResult', stageKey, count, bytes,
      firstTs: firstTs === Infinity ? Date.now() : firstTs, lastTs,
      latencies: Float64Array.from(lat),
      perEndpoint,
      perEndpointBytes: Object.fromEntries([...perEp.entries()].map(([n, e]) => [n, e.bytes])),
      perEndpointErrors: Object.fromEntries([...perEp.entries()].map(([n, e]) => [n, e.errors])),
      errors, statusCounts,
      timeline: tl ? Float64Array.from(tl) : null,
    });
  });
}

/* --------------------------- 入口 --------------------------- */
// oneRequest 供主线程 single-probe 复用（主线程也走 fetch）
async function oneRequest(target, spec, token, timeoutMs) {
  const headers = { 'accept': 'application/json' };
  let body;
  if (spec.body) { headers['content-type'] = 'application/json'; body = JSON.stringify(spec.body); }
  if (token) headers.authorization = 'Bearer ' + token;
  const t0 = performance.now();
  let status = 0, errCat = null, bytes = 0;
  try {
    const res = await fetch(target + spec.path, { method: spec.method || 'GET', headers, body, signal: AbortSignal.timeout(timeoutMs) });
    status = res.status;
    const text = await res.text();
    bytes = Buffer.byteLength(text);
    if (status === 429) errCat = 'rate_limited';
    else if (status >= 400) errCat = 'http_' + status;
    else { try { JSON.parse(text); } catch { errCat = 'bad_json'; } }
  } catch (e) {
    errCat = e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : (e && e.cause && e.cause.code ? 'conn_' + e.cause.code : 'error');
  }
  return { ms: performance.now() - t0, status, errCat, bytes };
}

if (isMainThread) main().catch((e) => { console.error('[load-test] FATAL', e); process.exit(1); });
else workerMain();
