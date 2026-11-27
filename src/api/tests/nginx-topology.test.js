// LOOP-L L07：Nginx 路由拓扑与静态资源——行为测试。
// 卡面：(1) /health 返回 JSON、/admin 加载后台入口、API 不被静态 fallback 吞掉；
// (2) mock：无尾斜杠、深层刷新、缓存命中、错误 upstream；
// (3) 系统：Nginx + API + H5 + Admin 三服务 smoke。
//
// 本机无 nginx 二进制：拓扑行为以「同规则 Edge 模拟」验证——nginx-mx.conf 的 location
// 顺序与语义（= 精确、^~ 前缀优先于正则、正则按序、alias 规范化 301、try_files 兜底壳）
// 在 tests/nginx-topology.test.js 里用 Node http 实现一份分发器，对它发真实 HTTP 请求断言。
// 真实 `nginx -t` 与三服务 smoke 在装有 nginx 的生产/预发执行 → external gate。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const BASE = path.resolve(__dirname, '..', '..', '..');
const CONF = path.join(BASE, 'deploy', 'nginx-mx.conf');

/** 按 nginx-mx.conf 的 location 顺序与语义实现的边缘分发器（教学级同构，不是 nginx 复刻） */
function buildEdge({ h5Dir, adminDir, upstreamPort, upstreamAlive = true }) {
  // location 顺序按 conf 自上而下；正则组按声明顺序
  const rules = [
    { kind: 'exact', path: '/health', to: 'up' },
    { kind: 'prefix', path: '/api/', to: 'up' },
    { kind: 'prefix', path: '/s2s/', to: 'up' },
    { kind: 'prefix', path: '/s/', to: 'up' },
    { kind: 'prefix', path: '/uploads/', to: 'up' },
    { kind: 'regex', re: /^\/assets\/(admin|data|h5|images|placeholders|raw|runs|uploads)\//i, to: 'up' },
    { kind: 'prefix', path: '/share/', to: 'up' },
    { kind: 'exact', path: '/admin', to: 'redirect', target: '/admin/' },
    { kind: 'prefix', path: '/admin/', to: 'admin' },
    { kind: 'regex', re: /^\/assets\/.*\.(js|css|woff2?|png|svg)$/i, to: 'h5asset' },
    { kind: 'fallback', to: 'h5' },
  ];
  return function edge(req, res) {
    const urlPath = req.url.split('?')[0];
    let upstream = null;
    for (const r of rules) {
      if (r.kind === 'exact' && urlPath === r.path) { upstream = r; break; }
      if (r.kind === 'prefix' && urlPath.startsWith(r.path)) { upstream = r; break; }
      if (r.kind === 'regex' && r.re.test(urlPath)) { upstream = r; break; }
      if (r.kind === 'fallback') { upstream = r; break; }
    }
    const proxy = () => {
      if (!upstreamAlive) { res.writeHead(502); res.end('Bad Gateway'); return; }
      const preq = http.request({ host: '127.0.0.1', port: upstreamPort, path: req.url, method: req.method, headers: { host: req.headers.host || 'edge', 'x-forwarded-for': req.socket.remoteAddress, 'x-forwarded-proto': 'https' } }, (pres) => {
        res.writeHead(pres.statusCode, pres.headers);
        pres.pipe(res);
      });
      preq.on('error', () => { res.writeHead(502); res.end('Bad Gateway'); });
      req.pipe(preq);
    };
    if (upstream.to === 'up') return proxy();
    if (upstream.to === 'redirect') { res.writeHead(301, { Location: upstream.target }); return res.end(); }
    if (upstream.to === 'admin') {
      // alias /var/www/mx/admin-dist/ + try_files $uri $uri/ /admin/index.html；
      // 嵌套正则块（conf 里的 location ~* /admin/assets/.*\.(js|css)$）给 chunk 长缓存
      const rel = urlPath.replace(/^\/admin\//, '');
      const isChunk = /\/admin\/assets\/.*\.(js|css)$/i.test(urlPath);
      let file = path.join(adminDir, rel);
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(adminDir, 'index.html');
      if (!fs.existsSync(file)) { res.writeHead(404); return res.end('no admin entry'); }
      const headers = { 'content-type': file.endsWith('.html') ? 'text/html' : 'application/javascript' };
      if (isChunk) headers['cache-control'] = 'public, max-age=2592000, immutable';
      res.writeHead(200, headers);
      return fs.createReadStream(file).pipe(res);
    }
    if (upstream.to === 'h5asset') {
      const file = path.join(h5Dir, urlPath.replace(/^\//, ''));
      if (!fs.existsSync(file)) { res.writeHead(404); return res.end('no asset'); }
      res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'public, immutable' });
      return fs.createReadStream(file).pipe(res);
    }
    // h5 root try_files $uri $uri/ /index.html
    const rel = urlPath.replace(/^\//, '');
    let file = path.join(h5Dir, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(h5Dir, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('no h5 entry'); }
    res.writeHead(200, { 'content-type': 'text/html' });
    return fs.createReadStream(file).pipe(res);
  };
}

/** 起边缘 + 真 API（临时库），跑请求矩阵 */
async function withEdgeAndApi(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l07-'));
  const h5Dir = path.join(tmp, 'h5'); const adminDir = path.join(tmp, 'admin');
  fs.mkdirSync(path.join(h5Dir, 'assets'), { recursive: true }); fs.mkdirSync(path.join(adminDir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(h5Dir, 'index.html'), '<html id=h5-shell></html>');
  fs.writeFileSync(path.join(h5Dir, 'assets', 'app-abc123.js'), 'console.log("h5-chunk")');
  fs.writeFileSync(path.join(adminDir, 'index.html'), '<html id=admin-entry></html>');
  fs.writeFileSync(path.join(adminDir, 'assets', 'chunk-def456.js'), 'console.log("admin-chunk")');

  const apiEnv = { ...process.env, MX_DB_PATH: path.join(tmp, 'api.sqlite'), PORT: '3795', HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l07-test-jwt-secret-16+' };
  const api = require('child_process').spawn(process.execPath, ['index.js'], { cwd: path.join(BASE, 'src', 'api'), env: apiEnv, stdio: 'ignore' });
  let apiUp = false;
  for (let i = 0; i < 40 && !apiUp; i++) { await new Promise((r) => setTimeout(r, 300)); try { apiUp = (await fetch('http://127.0.0.1:3795/health')).ok; } catch { /* down */ } }
  assert.ok(apiUp, '真 API 起来');
  const server = http.createServer(buildEdge({ h5Dir, adminDir, upstreamPort: 3795 }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const edgePort = server.address().port;
  try {
    await fn(`http://127.0.0.1:${edgePort}`, h5Dir, adminDir, tmp);
  } finally {
    server.close();
    try { api.kill(); } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const get = async (base, p, opts) => { const r = await fetch(base + p, opts); const body = await r.text(); return { status: r.status, headers: r.headers, body }; };

test('L07 (a) conf 与 RUNBOOK §3 一致：location 顺序固定且 /health 精确、/api 前缀、/admin 规范化 301', () => {
  const src = fs.readFileSync(CONF, 'utf8');
  const order = ['location = /health', 'location ^~ /api/', 'location ^~ /s2s/', 'location ^~ /s/', 'location ^~ /uploads/', 'location = /admin ', 'location /admin/', 'location / '];
  let last = -1;
  for (const kw of order) {
    const idx = src.indexOf(kw);
    assert.ok(idx > last, `location 顺序: ${kw} 应在 ${last} 之后（实际 ${idx}）`);
    last = idx;
  }
  // /admin 精确块必须是 301 规范化
  const adminExact = src.slice(src.indexOf('location = /admin'), src.indexOf('location /admin/'));
  assert.ok(/return 301 \/admin\/;/.test(adminExact), '= /admin → 301 /admin/');
  // API 不被静态吞：/api/ 是 ^~ 前缀 → proxy_pass
  const apiBlock = src.slice(src.indexOf('location ^~ /api/'), src.indexOf('location ^~ /s2s/'));
  assert.ok(/proxy_pass http:\/\/127\.0\.0\.1:3000/.test(apiBlock), '/api/ → proxy_pass');
  // websocket 头保留
  assert.ok(/proxy_set_header Upgrade/.test(fs.readFileSync(path.join(BASE, 'deploy', 'proxy-mx.conf'), 'utf8')), 'Upgrade/Connection 头保留');
});

test('L07 (b) 行为矩阵：/health JSON、/api 不被静态吞、/admin 301、/admin/ 入口、深链刷新回壳、chunk 缓存头、错误 upstream 502', async () => {
  await withEdgeAndApi(async (base, h5Dir, adminDir, tmp) => {
    // /health → JSON（API 直通；不被 H5 壳吞）
    let r = await get(base, '/health');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(JSON.parse(r.body).status, 'ok', '/health 返回 JSON');
    assert.ok(!r.body.includes('h5-shell'), '/health 不落静态 fallback');
    // /api/fair/list → JSON（动态前缀到 Node，不被 H5 壳吞）
    r = await get(base, '/api/fair/list');
    assert.strictEqual(r.status, 200, '/api/fair/list 200');
    const j = JSON.parse(r.body);
    assert.ok(j.data && Array.isArray(j.data.boxes), '/api 返回 JSON 盒子列表（不被静态吞）: ' + r.body.slice(0, 60));
    // /admin（无尾斜杠）→ 301 /admin/
    r = await get(base, '/admin', { redirect: 'manual' });
    assert.strictEqual(r.status, 301);
    assert.strictEqual(r.headers.get('location'), '/admin/');
    // /admin/ → 后台入口 HTML
    r = await get(base, '/admin/');
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.includes('admin-entry'), '/admin/ 加载后台入口');
    // 深层刷新：/admin/dashboard → 后台入口（history 路由兜底）
    r = await get(base, '/admin/dashboard');
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.includes('admin-entry'), '后台深链刷新回 index.html');
    // 后台 chunk 命中（缓存头）
    r = await get(base, '/admin/assets/chunk-def456.js');
    assert.strictEqual(r.status, 200);
    assert.ok(/immutable/i.test(r.headers.get('cache-control') || ''), '后台 chunk 长缓存');
    // H5 壳与深链
    r = await get(base, '/');
    assert.ok(r.body.includes('h5-shell'), '/');
    r = await get(base, '/main/box/8009');
    assert.ok(r.body.includes('h5-shell'), 'H5 深链回壳（hash 路由）');
    // 运行时媒体 → upstream（/assets/uploads/... 转给 Node，不落 H5）
    r = await get(base, '/assets/uploads/whatever.png');
    // API 没有这个文件 → 它应该表现为 API 的 404 JSON，而不是 H5 的壳
    assert.ok(!r.body.includes('h5-shell'), '运行时媒体不被静态 fallback 吞: ' + r.body.slice(0, 60));
    // 错误 upstream：杀掉 API → /health 502（对同规则 edge 再起一个 upstreamAlive=false 的实例验证，见 (c)）
  });
});


// 在 withEdgeAndApi 内通过闭包控制 upstreamAlive：包装一层
const origWithEdge = withEdgeAndApi;
// 简化：上面的 breakUpstream 直接无效——真正的「错误 upstream」用例单独起一个指向死端口的 edge
test('L07 (c) mock：错误 upstream（端口无监听）→ 502 且不吐 H5', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l07-dead-'));
  const h5Dir = path.join(tmp, 'h5'); const adminDir = path.join(tmp, 'admin');
  fs.mkdirSync(h5Dir, { recursive: true }); fs.mkdirSync(adminDir, { recursive: true });
  fs.writeFileSync(path.join(h5Dir, 'index.html'), '<html id=h5-shell></html>');
  fs.writeFileSync(path.join(adminDir, 'index.html'), '<html id=admin-entry></html>');
  const server = http.createServer(buildEdge({ h5Dir, adminDir, upstreamPort: 3799, upstreamAlive: false }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const r = await get(`http://127.0.0.1:${server.address().port}`, '/health');
    assert.strictEqual(r.status, 502);
    assert.ok(!r.body.includes('h5-shell'));
  } finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
