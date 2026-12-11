#!/usr/bin/env node
// scripts/perf/shop-visit-cost.mjs
// 「商店页一次访问」的服务端成本，改动前 / 改动后两种调用方式各测一遍：
//   before = 分页拉全部奖品 + 逐个反查 /api/goods/boxes/:id（浏览器同主机并发按 6 计）
//   after  = 分页拉全部奖品 + 一次批量 /api/goods/on_sale?ids=（每 500 个一批；接口不可用时回退逐个）
// 串行访问、连接复用；每次访问记录总耗时 / 请求数 / 传输字节数，取中位数。零依赖。
// 用法：node scripts/perf/shop-visit-cost.mjs --target http://127.0.0.1:3999 [--visits 10] [--concurrency 6] [--out file.json]
import fs from 'node:fs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const target = String(opt('target', '')).replace(/\/$/, '');
const visits = Number(opt('visits', 10));
const concurrency = Number(opt('concurrency', 6));
const outFile = opt('out', '');
if (!target) { console.error('usage: node scripts/perf/shop-visit-cost.mjs --target <origin> [--visits 10] [--out file.json]'); process.exit(2); }

async function getJSON(path, acc) {
  const r = await fetch(target + path, { signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  acc.requests += 1;
  acc.bytes += Buffer.byteLength(text);
  return JSON.parse(text);
}

// 与商店页一致：后端单页上限 100，分页拉全量，不足一页即止，最多 10 页
async function listAll(acc) {
  const all = [];
  for (let p = 1; p <= 10; p++) {
    const j = await getJSON('/api/goods/list?limit=100&page=' + p, acc);
    const rows = (j.data && j.data.list) || [];
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const k = next++; out[k] = await fn(items[k]); }
  }));
  return out;
}

async function visitBefore() {
  const acc = { requests: 0, bytes: 0 };
  const all = await listAll(acc);
  const ids = all.map((g) => String(g.id));
  const checks = await pool(ids, concurrency, async (id) => ((await getJSON('/api/goods/boxes/' + id, acc)).code === 200 ? id : null));
  const onSale = new Set(checks.filter(Boolean));
  return { goods_total: all.length, goods_shown: all.filter((g) => onSale.has(String(g.id))).length, ...acc };
}

async function visitAfter() {
  const acc = { requests: 0, bytes: 0 };
  const all = await listAll(acc);
  const ids = all.map((g) => String(g.id));
  const onSale = new Set();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const j = await getJSON('/api/goods/on_sale?ids=' + chunk.join(','), acc);
    if (j.code === 200 && j.data && Array.isArray(j.data.on_sale)) {
      j.data.on_sale.map(String).forEach((x) => onSale.add(x));
    } else {
      const checks = await pool(chunk, concurrency, async (id) => ((await getJSON('/api/goods/boxes/' + id, acc)).code === 200 ? id : null));
      checks.filter(Boolean).forEach((id) => onSale.add(id));
    }
  }
  return { goods_total: all.length, goods_shown: all.filter((g) => onSale.has(String(g.id))).length, ...acc };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function measure(label, fn) {
  const warm = await fn(); // 预热一次（建连、预热语句），不计入
  const runs = [];
  for (let i = 0; i < visits; i++) {
    const t0 = performance.now();
    const r = await fn();
    runs.push({ ms: performance.now() - t0, requests: r.requests, bytes: r.bytes });
    if (r.goods_shown !== warm.goods_shown) throw new Error(label + ': 结果集在访问间不一致');
  }
  const ms = runs.map((r) => r.ms);
  return {
    label, visits, goods_total: warm.goods_total, goods_shown: warm.goods_shown,
    ms_median: Math.round(median(ms)), ms_min: Math.round(Math.min(...ms)), ms_max: Math.round(Math.max(...ms)),
    requests_per_visit: median(runs.map((r) => r.requests)),
    bytes_per_visit_median: median(runs.map((r) => r.bytes)),
  };
}

const result = { generated_at: new Date().toISOString(), target, concurrency, visits, before: await measure('before', visitBefore), after: await measure('after', visitAfter) };
if (outFile) { fs.writeFileSync(outFile, JSON.stringify(result, null, 1)); console.log('[out] ' + outFile); }
for (const k of ['before', 'after']) {
  const r = result[k];
  console.log(`${r.label.padEnd(6)} goods ${r.goods_shown}/${r.goods_total} shown | ${String(r.requests_per_visit).padStart(3)} requests | ${String(Math.round(r.bytes_per_visit_median / 1024)).padStart(4)} KB | visit ms median ${r.ms_median} (min ${r.ms_min}, max ${r.ms_max})`);
}
if (result.before.goods_shown !== result.after.goods_shown) { console.error('两种调用方式的在售结果不一致'); process.exit(1); }
