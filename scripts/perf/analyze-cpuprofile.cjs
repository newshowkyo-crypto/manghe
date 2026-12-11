#!/usr/bin/env node
/**
 * analyze-cpuprofile.cjs — 解析 V8 .cpuprofile（--cpu-prof 产物），输出 self-time Top N
 *
 * 用法：
 *   node scripts/perf/analyze-cpuprofile.cjs <file.cpuprofile> [--top 20] [--out <报告.json>]
 *
 * 口径：self time = 该节点上的采样命中时长（timeDeltas 精确累计）。
 * 另按“来源”归组（routes/ lib/ services/ node_modules/ node: 内部 等）便于看热点分布。
 */
'use strict';
const fs = require('fs');

function main() {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith('--'));
  const getArg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? Number(args[i + 1]) : d; };
  const top = getArg('top', 20);
  const outFile = (() => { const i = args.indexOf('--out'); return i >= 0 ? args[i + 1] : null; })();
  if (!file) { console.error('usage: analyze-cpuprofile.cjs <file.cpuprofile> [--top N] [--out out.json]'); process.exit(2); }

  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const nodes = new Map(p.nodes.map(n => [n.id, n]));
  const samples = p.samples || [];
  const deltas = p.timeDeltas || [];
  const selfUs = new Map(); // nodeId -> microseconds

  for (let i = 0; i < samples.length; i++) {
    const id = samples[i];
    const d = deltas[i] || 0;
    if (d <= 0) continue;
    selfUs.set(id, (selfUs.get(id) || 0) + d);
  }

  const frameKey = (cf) => `${cf.functionName || '(anonymous)'}  [${(cf.url || '').replace(/^file:\/\/\//, '').replace(/\\/g, '/')}?:${cf.lineNumber + 1}]`;
  const category = (cf) => {
    const url = (cf.url || '').replace(/\\/g, '/');
    const fn = cf.functionName || '';
    if (/node:internal|^internal\/|bootstrap|node_main|^(v8 |node )?/i.test(url) && !url.includes('manghe')) return 'node:internal/v8';
    if (url.includes('/node_modules/')) {
      const m = url.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
      return 'node_modules/' + (m ? m[1] : '?');
    }
    if (/node:|\.node\b/.test(fn) || url.startsWith('node:')) return 'node:internal';
    if (url.includes('/routes/')) return 'api/routes';
    if (url.includes('/lib/')) return 'api/lib';
    if (url.includes('/services/')) return 'api/services';
    if (url.includes('/middleware/')) return 'api/middleware';
    if (url.includes('/src/api/') || url.includes('manghe')) return 'api/other';
    return 'other';
  };
  const aggFn = new Map(); // key -> {self_us, category, url, fn}
  const aggCat = new Map();
  let totalUs = 0;
  for (const [id, us] of selfUs) {
    const node = nodes.get(id);
    if (!node) continue;
    const cf = node.callFrame;
    const key = frameKey(cf);
    totalUs += us;
    let e = aggFn.get(key);
    if (!e) { e = { fn: cf.functionName || '(anonymous)', url: (cf.url || '').replace(/^file:\/\/\//, '').replace(/\\/g, '/'), line: cf.lineNumber + 1, self_us: 0, category: category(cf) }; aggFn.set(key, e); }
    e.self_us += us;
    const cat = category(cf);
    aggCat.set(cat, (aggCat.get(cat) || 0) + us);
  }

  const fmt = (us) => `${(us / 1000).toFixed(0)}ms`;
  const topFn = [...aggFn.entries()].sort((a, b) => b[1].self_us - a[1].self_us).slice(0, top);
  console.log(`profile: ${file}`);
  console.log(`total sampled self time: ${(totalUs / 1000).toFixed(0)}ms over ${samples.length} samples`);
  console.log('\n== SELF time Top ' + top + ' ==');
  console.log('self,percent,category,function,location');
  for (const [key, e] of topFn) {
    console.log(`${fmt(e.self_us)},${((e.self_us / totalUs) * 100).toFixed(2)}%,${e.category},${e.fn === '' ? '(anonymous)' : e.fn},${e.url}:${e.line}`);
  }
  console.log('\n== By category ==');
  for (const [cat, us] of [...aggCat.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`${fmt(us)}  ${((us / totalUs) * 100).toFixed(2)}%  ${cat}`);
  }
  if (outFile) {
    fs.writeFileSync(outFile, JSON.stringify({
      file, total_self_ms: +(totalUs / 1000).toFixed(0), samples: samples.length,
      top_functions: topFn.map(([key, e]) => ({ ...e, self_ms: +(e.self_us / 1000).toFixed(1), pct: +((e.self_us / totalUs) * 100).toFixed(2) })),
      by_category: [...aggCat.entries()].map(([cat, us]) => ({ category: cat, self_ms: +(us / 1000).toFixed(1), pct: +((us / totalUs) * 100).toFixed(2) })).sort((a, b) => b.self_ms - a.self_ms),
    }, null, 1));
    console.log(`\n[out] ${outFile}`);
  }
}
main();
