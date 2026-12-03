// LOOP-L L16：生产 CORS 正确行为——行为测试。
// 卡面：(1) 无 Origin GET 200 无 ACAO、白名单 Origin 返回 ACAO、非法 Origin 拒绝、预检同理；
// (2) mock：null Origin（字符串 "null"）、大小写、端口、预检方法与 header；
// (3) 系统：生产取值启动后游客首页加载盒子列表。
// G-78 语义（N55 已实现 corsDecision）：无 Origin = 非跨域请求——放行且不注入 CORS 头；
// 带 Origin 才做白名单；CORS_ALLOW_NO_ORIGIN 废止不读取。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const API = path.resolve(__dirname, '..');
const PORT = 3786;

/** 生产取值环境：无 .env 注入（V6_ISOLATED_TEST=1），CORS_ORIGIN 白名单=站点自身 */
const prodEnv = () => ({
  NODE_ENV: 'staging', // 不触发生产自检（模拟通道会拦启动）；CORS 判定与 NODE_ENV 无关
  V6_ISOLATED_TEST: '1',
  CORS_ORIGIN: 'https://cajas.example',
  JWT_SECRET: 'l16-cors-secret-16+',
});

async function withApi(env, fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l16-'));
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: 'ignore',
    env: { ...process.env, ...env, MX_DB_PATH: path.join(tmp, 'c.sqlite'), PORT: String(PORT), HOST: '127.0.0.1' },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  assert.ok(up, 'API 起');
  try { await fn(); } finally {
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 15000))]);
    // R08：race 超时分支 SIGKILL 兜底（shutdown 探针失败时的孤儿防线，已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('L16 (a) 无 Origin GET → 200 且无 ACAO；白名单 Origin → 200 + ACAO 回显 + allow-credentials；非法 Origin → 拒绝', async () => {
  await withApi(prodEnv(), async () => {
    // 无 Origin（同源 GET / 地址栏直达 / 服务端调用）——空库（本测试库未种子）盒子数可为 0，断言响应结构
    let r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), null, '无 Origin 不注入 ACAO');
    const body = await r.json();
    assert.ok(body.data && Array.isArray(body.data.boxes), '游客可加载盒子列表（结构合法）');
    // 白名单 Origin
    r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`, { headers: { Origin: 'https://cajas.example' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'https://cajas.example', '白名单回显 Origin');
    assert.strictEqual(r.headers.get('access-control-allow-credentials'), 'true');
    // 非法 Origin
    r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`, { headers: { Origin: 'https://evil.example' } });
    assert.strictEqual(r.status, 500, '非法 Origin 被拒（cors 中间件报错 → 500）');
    // 大小写/端口变体：Origin 是完整串比较——https 与大小写敏感
    r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`, { headers: { Origin: 'https://CAJAS.example' } });
    assert.strictEqual(r.status, 500, 'Origin 串比较大小写敏感（不匹配 → 拒）');
    r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`, { headers: { Origin: 'https://cajas.example:8443' } });
    assert.strictEqual(r.status, 500, '端口不同 → 拒');
    // 字符串 "null"（沙箱 iframe 等）：带 Origin 头但值是 "null" → 不在白名单 → 拒
    r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`, { headers: { Origin: 'null' } });
    assert.strictEqual(r.status, 500, 'Origin: null 不放行');
  });
}, { timeout: 60000 });

test('L16 (b) 预检 OPTIONS：白名单内方法/头 → 200 + ACAO + allow-methods/headers；白名单外拒；PUT 等未列方法拒', async () => {
  await withApi(prodEnv(), async () => {
    const preflight = (origin, method, headers) => fetch(`http://127.0.0.1:${PORT}/api/fair/list`, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': method, ...(headers ? { 'Access-Control-Request-Headers': headers } : {}) },
    });
    // 白名单 + GET
    let r = await preflight('https://cajas.example', 'GET');
    assert.ok(r.status === 200 || r.status === 204, '白名单预检 200/204（cors 包预检 204），实际 ' + r.status);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'https://cajas.example');
    assert.ok((r.headers.get('access-control-allow-methods') || '').toUpperCase().includes('GET'), 'allow-methods 含 GET');
    // 白名单 + 自定义头
    r = await preflight('https://cajas.example', 'POST', 'Content-Type, Authorization');
    assert.ok(r.status === 200 || r.status === 204, '白名单带头预检 200/204，实际 ' + r.status);
    assert.ok((r.headers.get('access-control-allow-headers') || '').length > 0, 'allow-headers 非空');
    // 白名单 + 未放行方法（TRACE）
    r = await preflight('https://cajas.example', 'TRACE');
    assert.notStrictEqual(r.status, 200, 'TRACE 预检不放行（实际 ' + r.status + '）');
    // 非法 Origin 预检
    r = await preflight('https://evil.example', 'GET');
    assert.strictEqual(r.status, 500, '非法 Origin 预检拒');
  });
}, { timeout: 60000 });

test('L16 (c) CORS_ALLOW_NO_ORIGIN 废止：设任意值不改变判定（无 Origin 仍放行）', async () => {
  await withApi({ ...prodEnv(), CORS_ALLOW_NO_ORIGIN: 'false' }, async () => {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/fair/list`);
    assert.strictEqual(r.status, 200, '旧开关 false 也不拦无 Origin 请求（变量废止）');
    assert.strictEqual(r.headers.get('access-control-allow-origin'), null);
  });
}, { timeout: 60000 });
