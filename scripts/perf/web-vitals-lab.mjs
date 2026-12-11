#!/usr/bin/env node
// scripts/perf/web-vitals-lab.mjs
// 前端加载实验室（零依赖）：驱动本机已安装的 Edge/Chrome 无头浏览器，在受控的网络 / CPU 节流下
// 测量页面加载与交互指标，供上线前“改动前 / 改动后”同口径对比。
//
// 为什么自带节流代理：DevTools 的网络节流对 127.0.0.1 回环请求不生效（实测 1.3MB 资源 4ms “到”）。
// 这里用 Node 内置 http 做一层反向代理：每个请求先等一个 RTT，再按下行带宽匀速吐字节；
// 文本类响应按 deploy/nginx-mx.conf 的口径做 gzip（gzip_types: css / javascript / json / svg），
// 所以报告里的“传输 KB”接近线上 nginx 之后的真实值。
//
// 用法（先构建并在独立端口 preview，再把 --base 指向该端口）：
//   node scripts/perf/web-vitals-lab.mjs --base http://127.0.0.1:5281 --pages "/#/,/#/shop,/#/box/8001" \
//        --profile mobile --runs 3 --click ".mx-box-card" --label h5-before --out docs/perf/results/web-h5-before.json
//   node scripts/perf/web-vitals-lab.mjs --base http://127.0.0.1:5282 --pages "/login,/mx/launch_center" \
//        --profile desktop --storage "admin_token=ENV:MX_ADMIN_TOKEN" --out docs/perf/results/web-admin-before.json
//
// 口径：
//   mobile  = 390×844 @3x，Slow 4G（150ms RTT / 1.6Mbps 下行 / 750Kbps 上行），CPU 4× 节流
//   desktop = 1350×940 @1x，Dense 4G（40ms RTT / 10Mbps 下行 / 3Mbps 上行），CPU 1×
// HTTP 缓存禁用；每次运行前注销 Service Worker 并清空 Cache Storage —— 测的是“首次访问冷启动”。
// INP 取脚本主动触发的点击所产生 event timing 条目的最大时长（近似值，只覆盖被测交互）。
// Git Bash 下以 / 开头的 --pages 会被改写成 Windows 路径，脚本会自动还原。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import zlib from 'node:zlib';

const PROFILES = {
  mobile: { width: 390, height: 844, dpr: 3, mobile: true, cpu: 4, latency: 150, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8 },
  desktop: { width: 1350, height: 940, dpr: 1, mobile: false, cpu: 1, latency: 40, down: (10 * 1024 * 1024) / 8, up: (3 * 1024 * 1024) / 8 },
};
// 与 deploy/nginx-mx.conf 的 gzip_types 对齐（nginx 默认 gzip_comp_level 1）
const GZIP_TYPES = /^image\/svg\+xml|application\/(javascript|json|manifest\+json)|text\/(css|javascript|html|plain|tab-separated-values)/i;
const BROWSER_CANDIDATES = [
  process.env.WEB_VITALS_LAB_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\application\\chrome.exe',
].filter(Boolean);

function fail(message) { console.error('[web-vitals-lab] ' + message); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const out = { runs: 3, profile: 'mobile', settle: 4000, timeout: 90000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { out.help = true; continue; }
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    out[k] = ['runs', 'settle', 'timeout'].includes(k) ? Number(v) : v;
  }
  out.pages = String(out.pages || '/')
    .split(',').map((s) => s.trim().replace(/^[A-Za-z]:\/(?:[^/]+\/)*Git(?:\/64)?\//, '/')).filter(Boolean);
  return out;
}

async function freePort() {
  for (let attempt = 0; attempt < 80; attempt++) {
    const port = 9300 + Math.floor(Math.random() * 500);
    const ok = await new Promise((resolve) => {
      const srv = net.createServer();
      srv.once('error', () => resolve(false));
      srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(true)));
    });
    if (ok) return port;
  }
  fail('no free loopback port in 9300-9799');
}

// 全局共享节流器：所有并发响应轮流分摊同一条“链路”的带宽（每 TICK ms 共放 bytesPerTick 字节）。
// 按连接各自限速会让 6 个并行 chunk 叠加出 6 倍带宽，和真实链路不符。
function sharedPacer(bytesPerSecond) {
  const TICK = 40;
  const budgetPerTick = Math.max(64, Math.round((bytesPerSecond * TICK) / 1000));
  const active = new Set();
  let timer = null;
  let cursor = 0;
  function pump() {
    let budget = budgetPerTick;
    let guard = 0;
    while (budget > 0 && active.size && guard++ < 10000) {
      const arr = [...active];
      let progressed = false;
      for (let k = 0; k < arr.length && budget > 0; k++) {
        const s = arr[(cursor + k) % arr.length];
        const gave = s.take(Math.max(1, Math.ceil(budget / arr.length)), budget);
        if (gave > 0) { budget -= gave; progressed = true; cursor = (cursor + k + 1) % Math.max(1, arr.length); }
      }
      if (!progressed) break;
    }
    if (!active.size && timer) { clearInterval(timer); timer = null; }
  }
  function schedule() { if (!timer) timer = setInterval(pump, TICK); }
  // 一个受控流：push 进来的字节排队，由 pump 轮流放行。
  return function stream() {
    const queue = [];
    let pending = 0;
    let ended = false;
    const t = new Transform({
      transform(chunk, enc, cb) { queue.push(chunk); pending += chunk.length; active.add(api); schedule(); cb(); },
      flush(cb) { ended = true; if (!pending) { active.delete(api); } const check = () => (pending ? setTimeout(check, TICK) : cb()); check(); },
    });
    const api = {
      take(share, limit) {
        let gave = 0;
        while (pending > 0 && gave < share && gave < limit) {
          const head = queue[0];
          const n = Math.min(head.length, share - gave, limit - gave);
          if (n >= head.length) { t.push(queue.shift()); pending -= head.length; gave += head.length; }
          else { t.push(head.subarray(0, n)); queue[0] = head.subarray(n); pending -= n; gave += n; }
        }
        if (!pending && active.has(api)) { active.delete(api); }
        return gave;
      },
    };
    t.on('close', () => { queue.length = 0; pending = 0; active.delete(api); });
    return t;
  };
}

// 节流反向代理：browser → proxy → upstream。统计每个响应的传输字节，供自检与报告使用。
function startThrottleProxy(upstream, limits) {
  const stats = { requests: 0, bytes: 0, byType: {}, slowest: null };
  const downStream = sharedPacer(limits.down);
  const upStream = sharedPacer(limits.up);
  const server = http.createServer((clientReq, clientRes) => {
    stats.requests++;
    const started = Date.now();
    const headers = { ...clientReq.headers, host: upstream.host, 'accept-encoding': 'identity' };
    const pre = http.request({ host: upstream.hostname, port: upstream.port || 80, method: clientReq.method, path: clientReq.url, headers }, (up) => {
      const type = String(up.headers['content-type'] || '').split(';')[0].trim();
      const gzip = GZIP_TYPES.test(type) && /\bgzip\b/.test(String(clientReq.headers['accept-encoding'] || '')) && !up.headers['content-encoding'];
      const outHeaders = { ...up.headers };
      if (gzip) { outHeaders['content-encoding'] = 'gzip'; outHeaders.vary = 'accept-encoding'; }
      delete outHeaders['content-length'];
      clientRes.writeHead(up.statusCode, outHeaders);
      const kind = /\.(js|css|json|svg|png|jpe?g|webp|gif|woff2?|html)(\?|$)/i.exec(clientReq.url.split('#')[0]);
      const key = gzip ? (kind ? kind[1].toLowerCase() : 'other') + '(gzip)' : (kind ? kind[1].toLowerCase() : 'other');
      let sent = 0;
      const counter = new Transform({ transform(chunk, enc, cb) { sent += chunk.length; stats.bytes += chunk.length; cb(null, chunk); } });
      counter.on('end', () => {
        stats.byType[key] = stats.byType[key] || { requests: 0, bytes: 0 };
        stats.byType[key].requests++; stats.byType[key].bytes += sent;
        const took = Date.now() - started;
        if (sent > 50 * 1024 && (!stats.slowest || took > stats.slowest.ms)) stats.slowest = { url: clientReq.url.slice(0, 80), bytes: sent, ms: took };
      });
      const src = gzip ? up.pipe(zlib.createGzip({ level: 1 })) : up;
      src.pipe(downStream()).pipe(counter).pipe(clientRes);
      clientRes.on('close', () => { up.destroy(); });
    });
    pre.on('error', (err) => { if (!clientRes.headersSent) clientRes.writeHead(502, { 'content-type': 'text/plain' }); clientRes.end('lab proxy error: ' + err.message); });
    // 请求先等一个 RTT 再发往上游：首字节到达时间 ≈ RTT + 上游处理时间。
    setTimeout(() => {
      if (clientReq.destroyed) return;
      clientReq.pipe(upStream()).pipe(pre);
    }, limits.latency);
  });
  return { server, stats };
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map(); this.handlers = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
      } else {
        for (const h of this.handlers) h(msg);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('CDP websocket failed: ' + url)), { once: true });
    });
    return new Cdp(ws);
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  once(method) {
    return new Promise((resolve) => {
      const h = (msg) => { if (msg.method === method) { this.handlers = this.handlers.filter((x) => x !== h); resolve(msg.params); } };
      this.handlers.push(h);
    });
  }
  close() { try { this.ws.close(); } catch { /* already closed */ } }
}

// 按调用时的登录态参数拼出注入脚本（函数而不是模块级常量：--storage 在参数解析之后才写入 globalThis，
// 模块级模板字符串会在那之前求值，注入内容永远是空数组，需登录的页面会被重定向回登录页）
const INIT_SCRIPT = () => `(() => {
  window.__lab = { longtasks: [], events: [], shifts: [], lcp: null };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lab.longtasks.push({ start: e.startTime, duration: e.duration }); }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId > 0) window.__lab.events.push({ name: e.name, start: e.startTime, duration: e.duration, inputDelay: e.processingStart - e.startTime, processing: e.processingEnd - e.processingStart }); }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lab.shifts.push({ start: e.startTime, value: e.value, hadRecentInput: e.hadRecentInput }); }).observe({ type: 'layout-shift', buffered: true });
    // LCP 必须从文档起点持续观察：load 之后再建观察器拿不到 buffered 条目。
    new PerformanceObserver((l) => {
      const e = l.getEntries()[l.getEntries().length - 1];
      if (!e) return;
      const el = e.element;
      window.__lab.lcp = { start: e.startTime, size: e.size, element: el ? (el.tagName + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : '')) : e.url };
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) { window.__lab.error = String(e); }
  // 可选：注入登录态（--storage "key=ENV:VAR"），用于测量需登录的页面。
  try { const items = ${JSON.stringify(storageItems())}; if (items.length && location.protocol !== 'about:') for (const [k, v] of items) if (v) localStorage.setItem(k, v); } catch (e) { /* ignore */ }
})();`;

function storageItems() { return globalThis.__LAB_STORAGE_ITEMS__ || []; }

const COLLECT = `(() => {
  const lab = window.__lab || { longtasks: [], events: [], shifts: [] };
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const paints = performance.getEntriesByType('paint');
  const res = performance.getEntriesByType('resource');
  const byName = new Map();
  for (const r of res) if (!byName.has(r.name) || (byName.get(r.name).transferSize === 0 && r.transferSize > 0)) byName.set(r.name, r);
  const uniq = [...byName.values()];
  const sum = (arr, k) => arr.reduce((a, r) => a + (r[k] || 0), 0);
  const cls = lab.shifts.filter((s) => !s.hadRecentInput).reduce((a, s) => a + s.value, 0);
  const lastEnd = Math.max(0, ...uniq.map((r) => r.responseEnd));
  const isType = (re) => (r) => re.test(r.name.split('?')[0]);
  const size = (re) => ({ requests: uniq.filter(isType(re)).length, encoded_kb: Math.round(sum(uniq.filter(isType(re)), 'encodedBodySize') / 1024), transfer_kb: Math.round(sum(uniq.filter(isType(re)), 'transferSize') / 1024) });
  const longtasks = lab.longtasks.filter((t) => t.start < 15000);
  return JSON.stringify({
    url: location.href,
    title: document.title,
    fcp_ms: Math.round((paints.find((p) => p.name === 'first-contentful-paint') || {}).startTime ?? -1),
    lcp_ms: lab.lcp ? Math.round(lab.lcp.start) : null,
    lcp_element: lab.lcp ? lab.lcp.element : null,
    lcp_size_px: lab.lcp ? Math.round(lab.lcp.size) : null,
    cls: Math.round(cls * 10000) / 10000,
    tbt_ms: Math.round(longtasks.reduce((a, t) => a + Math.max(0, t.duration - 50), 0)),
    longtasks: longtasks.length,
    longest_task_ms: Math.round(Math.max(0, ...longtasks.map((t) => t.duration))),
    inp_ms: lab.events.length ? Math.round(Math.max(...lab.events.map((e) => e.duration))) : null,
    interactions: lab.events.map((e) => ({ name: e.name, duration: Math.round(e.duration), inputDelay: Math.round(e.inputDelay), processing: Math.round(e.processing) })),
    ttfb_ms: Math.round(nav.responseStart ?? -1),
    dcl_ms: Math.round(nav.domContentLoadedEventEnd ?? -1),
    load_ms: Math.round(nav.loadEventEnd ?? -1),
    last_resource_end_ms: Math.round(lastEnd),
    requests: uniq.length,
    total: size(/./),
    js: size(/\\.js$/),
    css: size(/\\.css$/),
    images: size(/\\.(png|jpe?g|webp|gif|svg)$/),
    api: { ...size(/\\/api\\//), durations_ms: uniq.filter((r) => r.name.includes('/api/')).map((r) => Math.round(r.duration)) },
    dom_nodes: document.getElementsByTagName('*').length,
    overflow_x: document.documentElement.scrollWidth > window.innerWidth,
    sw_controller: 'serviceWorker' in navigator && !!navigator.serviceWorker.controller,
    final_url: location.pathname + location.hash,
    top_resources: uniq.map((r) => ({ name: r.name.replace(location.origin, ''), kb: Math.round(r.encodedBodySize / 1024), start: Math.round(r.startTime), end: Math.round(r.responseEnd) })).sort((a, b) => b.kb - a.kb).slice(0, 5),
  });
})()`;

// 清理 Service Worker 与 Cache Storage：否则下一次运行会被 SW 缓存命中，测不到网络与解析成本。
const CLEAN_STORAGE = `(async () => {
  const out = { sw: 0, caches: 0 };
  try { if (window.caches) { const ks = await caches.keys(); out.caches = ks.length; await Promise.all(ks.map((k) => caches.delete(k))); } } catch (e) { /* ignore */ }
  try { if (navigator.serviceWorker) { const rs = await navigator.serviceWorker.getRegistrations(); out.sw = rs.length; await Promise.all(rs.map((r) => r.unregister())); } } catch (e) { /* ignore */ }
  return JSON.stringify(out);
})()`;

async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('page evaluate failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

async function clickSelector(cdp, selector) {
  const rect = await evaluate(cdp, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }); })()`);
  if (!rect) return false;
  const { x, y, w, h } = JSON.parse(rect);
  if (w < 2 || h < 2) return false;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  return true;
}

async function measure(cdp, url, settle, timeout, click) {
  // 目标多为 hash 路由：从上一页直接跳只是同文档 hash 变化，不会触发 load。先回 about:blank 强制整页加载。
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await sleep(200);
  // 清空该源的全部存储（含 Service Worker 注册与 Cache Storage）：上一页注册的 SW 会用 navigateFallback
  // 直接从预缓存吐出下一个页面，HTTP 缓存禁用对它无效。
  await cdp.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
  await sleep(300);
  const loaded = cdp.once('Page.loadEventFired');
  const nav = await cdp.send('Page.navigate', { url });
  if (nav.errorText) throw new Error('navigation failed: ' + nav.errorText);
  await Promise.race([loaded, sleep(timeout).then(() => { throw new Error('load timeout: ' + url); })]);
  await sleep(settle);
  const metrics = JSON.parse(await evaluate(cdp, COLLECT));
  const perf = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  metrics.script_duration_ms = Math.round((perf.ScriptDuration || 0) * 1000);
  metrics.layout_duration_ms = Math.round((perf.LayoutDuration || 0) * 1000);
  metrics.task_duration_ms = Math.round((perf.TaskDuration || 0) * 1000);
  metrics.js_heap_used_mb = Math.round((perf.JSHeapUsedSize || 0) / 1048576);
  // 交互：先关掉游客弹窗（若存在），再点击 --click 指定的元素；event timing 的最大时长作为 INP 近似。
  if (click) {
    await clickSelector(cdp, '[aria-label="Cerrar"]');
    await sleep(500);
    metrics.click_target = (await clickSelector(cdp, click)) ? click : 'not-found:' + click;
    await sleep(Math.min(settle, 3000));
    const after = JSON.parse(await evaluate(cdp, COLLECT));
    metrics.inp_ms = after.inp_ms;
    metrics.interactions = after.interactions;
  }
  metrics.cleanup = JSON.parse(await evaluate(cdp, CLEAN_STORAGE));
  return metrics;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.base) {
    console.log('usage: node scripts/perf/web-vitals-lab.mjs --base <origin> [--pages "/#/,/#/shop"] [--profile mobile|desktop] [--runs 3] [--settle 4000] [--click <css-selector>] [--storage "k=ENV:VAR[,k2=v2]"] [--out <json>] [--label <name>]');
    console.log('env: WEB_VITALS_LAB_BROWSER=<path to msedge.exe / chrome.exe>');
    return;
  }
  const prof = PROFILES[args.profile];
  if (!prof) fail('unknown profile: ' + args.profile);
  if (!Number.isInteger(args.runs) || args.runs < 1) fail('--runs must be a positive integer');
  const browser = BROWSER_CANDIDATES.find((p) => fs.existsSync(p));
  if (!browser) fail('no Edge/Chrome found; set WEB_VITALS_LAB_BROWSER');
  const upstream = new URL(args.base);
  globalThis.__LAB_STORAGE_ITEMS__ = String(args.storage || '').split(',').filter(Boolean).map((kv) => {
    const i = kv.indexOf('='); if (i < 0) return [kv, ''];
    const k = kv.slice(0, i).trim(); let v = kv.slice(i + 1).trim();
    if (v.startsWith('ENV:')) v = process.env[v.slice(4)] || '';
    return [k, v];
  });

  const proxyPort = await freePort();
  const proxy = startThrottleProxy({ host: upstream.host, hostname: upstream.hostname, port: upstream.port }, prof);
  await new Promise((resolve) => proxy.server.listen(proxyPort, '127.0.0.1', resolve));
  const labBase = 'http://127.0.0.1:' + proxyPort;

  const debugPort = await freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-vitals-lab-'));
  const child = spawn(browser, [
    '--headless=new', '--remote-debugging-port=' + debugPort, '--remote-allow-origins=*', '--user-data-dir=' + profileDir,
    '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions', '--disable-background-networking',
    '--disable-component-update', '--disable-features=msEdgeSidebarV2', '--window-size=' + prof.width + ',' + prof.height, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let cdp;
  try {
    let info = null;
    for (let i = 0; i < 80 && !info; i++) {
      await sleep(250);
      try { const r = await fetch('http://127.0.0.1:' + debugPort + '/json/version'); if (r.ok) info = await r.json(); } catch { /* not up yet */ }
    }
    if (!info) fail('browser did not expose CDP on port ' + debugPort);
    const target = await (await fetch('http://127.0.0.1:' + debugPort + '/json/new?about:blank', { method: 'PUT' })).json();
    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Performance.enable');
    // setCacheDisabled 只在 Network 域已启用时生效（否则第二页起全部走内存缓存，传输量虚低）。
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: prof.width, height: prof.height, deviceScaleFactor: prof.dpr, mobile: prof.mobile });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT_SCRIPT() });

    const runs = [];
    for (let i = 0; i < args.runs; i++) {
      for (const page of args.pages) {
        const url = labBase + (page.startsWith('/') ? page : '/' + page);
        try {
          const m = await measure(cdp, url, args.settle, args.timeout, args.click);
          runs.push({ run: i + 1, page, ...m });
          console.error(`[run ${i + 1}] ${page}  LCP=${m.lcp_ms}ms FCP=${m.fcp_ms}ms CLS=${m.cls} TBT=${m.tbt_ms}ms INP=${m.inp_ms ?? '-'}ms load=${m.load_ms}ms lastRes=${m.last_resource_end_ms}ms`);
        } catch (e) {
          runs.push({ run: i + 1, page, error: e.message });
          console.error(`[run ${i + 1}] ${page}  ERROR ${e.message}`);
        }
      }
    }
    const median = (vals) => { const v = vals.filter((x) => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
    const summary = args.pages.map((page) => {
      const rs = runs.filter((r) => r.page === page && !r.error);
      const pick = (f) => median(rs.map(f));
      return {
        page, runs_ok: rs.length,
        lcp_ms: pick((r) => r.lcp_ms), lcp_element: rs[0] ? rs[0].lcp_element : null, fcp_ms: pick((r) => r.fcp_ms), cls: pick((r) => r.cls), tbt_ms: pick((r) => r.tbt_ms),
        inp_ms: pick((r) => r.inp_ms), ttfb_ms: pick((r) => r.ttfb_ms), dcl_ms: pick((r) => r.dcl_ms), load_ms: pick((r) => r.load_ms), last_resource_end_ms: pick((r) => r.last_resource_end_ms),
        js_kb: pick((r) => r.js.encoded_kb), js_transfer_kb: pick((r) => r.js.transfer_kb), css_kb: pick((r) => r.css.encoded_kb), css_transfer_kb: pick((r) => r.css.transfer_kb),
        total_kb: pick((r) => r.total.encoded_kb), total_transfer_kb: pick((r) => r.total.transfer_kb),
        requests: pick((r) => r.requests), script_duration_ms: pick((r) => r.script_duration_ms), task_duration_ms: pick((r) => r.task_duration_ms),
        js_heap_used_mb: pick((r) => r.js_heap_used_mb), dom_nodes: pick((r) => r.dom_nodes), overflow_x: rs.some((r) => r.overflow_x),
      };
    });
    const out = {
      label: args.label || null, generated_at: new Date().toISOString(), base: args.base, profile: args.profile,
      conditions: { viewport: prof.width + 'x' + prof.height + '@' + prof.dpr + 'x', cpu_throttle: prof.cpu + 'x', rtt_ms: prof.latency, down_bps: prof.down, up_bps: prof.up, http_cache: 'disabled', service_worker: 'unregistered + caches cleared after every run', gzip: 'level 1 for css/js/json/svg (mirrors deploy/nginx-mx.conf)' },
      browser: info.Browser, median_of: args.runs, summary, runs,
    };
    if (args.out) { fs.mkdirSync(path.dirname(args.out), { recursive: true }); fs.writeFileSync(args.out, JSON.stringify(out, null, 2) + '\n'); }
    console.log('| page | LCP ms | FCP ms | CLS | TBT ms | INP ms | JS KB (gzip) | CSS KB (gzip) | total KB (gzip) | req | TTFB ms | script ms | heap MB | overflow-x |');
    console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|');
    for (const s of summary) console.log(`| ${s.page} | ${s.lcp_ms ?? '-'} | ${s.fcp_ms ?? '-'} | ${s.cls ?? '-'} | ${s.tbt_ms ?? '-'} | ${s.inp_ms ?? '-'} | ${s.js_kb ?? '-'} (${s.js_transfer_kb ?? '-'}) | ${s.css_kb ?? '-'} (${s.css_transfer_kb ?? '-'}) | ${s.total_kb ?? '-'} (${s.total_transfer_kb ?? '-'}) | ${s.requests ?? '-'} | ${s.ttfb_ms ?? '-'} | ${s.script_duration_ms ?? '-'} | ${s.js_heap_used_mb ?? '-'} | ${s.overflow_x ? 'YES' : 'no'} |`);
    console.log('proxy throttle check: slowest large response = ' + JSON.stringify(proxy.stats.slowest) + ' ; total sent ' + Math.round(proxy.stats.bytes / 1024) + ' KB over ' + proxy.stats.requests + ' requests');
    if (args.out) console.log('written: ' + args.out);
  } finally {
    try { cdp && cdp.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await new Promise((resolve) => proxy.server.close(resolve));
    await sleep(500);
    try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* temp dir; best effort */ }
    // 节流器的定时器与浏览器的子进程句柄可能让事件循环多挂几秒：结果已落盘，直接退出。
    process.exit(process.exitCode || 0);
  }
}

main().catch((e) => fail(e.message));
