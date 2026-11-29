// LOOP-O O11：Nginx/CORS 静态复核 + 本地临时 smoke（无真实域名——G6 external gate 保留）。
// 卡面：/health、/api、/admin、CORS、XFF、TLS 配置形状和动态前缀；无真实域名只做本地/fake smoke。
// N16 静态断言已有；本文件补「临时库 + 临时端口真实 HTTP smoke」：CORS 三态（无 Origin 放行不注入头/
// 白名单内注入凭证头/白名单外拒绝）+ /health 200 + /api 业务形状 + server-to-server 豁免。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

process.env.JWT_SECRET = 'o11-cors-smoke-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o11-dummy.db');

const API = path.resolve(__dirname, '..');
const BASE_DIR = path.resolve(API, '..', '..');

test('O11 (a) 静态形状复核：nginx-mx.conf 四拓扑 + TLS 占位 + XFF（N16 语义，独立重断言）', () => {
  const conf = fs.readFileSync(path.join(BASE_DIR, 'deploy', 'nginx-mx.conf'), 'utf8');
  assert.match(conf, /location\s*=\s*\/health/, '/health 拓扑（= 精确匹配）');
  assert.match(conf, /location \^~ \/api\//, '/api 反代（^~ 动态前缀）');
  assert.match(conf, /location \/admin\/|location \^~ \/admin/, '/admin 反代/静态');
  assert.match(conf, /X-Forwarded-For/i, 'XFF 透传');
  assert.match(conf, /listen 443 ssl|ssl_certificate/, 'TLS 形状（证书路径占位——G6 域名/TLS 是 external gate）');
});

test('O11 (b) 动态前缀：PUBLIC_BASE_URL 构建期替换形态在 index.html 与 GO-LIVE 文档一致（无写死域名）', () => {
  const h5 = fs.readFileSync(path.join(BASE_DIR, 'src', 'h5', 'index.html'), 'utf8');
  assert.ok(/%PUBLIC_BASE_URL%/.test(h5) || !/https:\/\/[a-z0-9.-]+\.(com|mx|net)/i.test(h5), 'H5 index.html 用 %PUBLIC_BASE_URL% 占位或不写死域名');
  const goLive = fs.readFileSync(path.join(path.resolve(BASE_DIR, '..', 'docs'), 'GO-LIVE.md'), 'utf8');
  assert.match(goLive, /PUBLIC_BASE_URL/, 'GO-LIVE 记载唯一对外地址配置');
});

test('O11 (c) 本地临时 smoke：起 API（临时库+动态端口）→ CORS 三态 + /health + /api 形状', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o11-smoke-'));
  const dbPath = path.join(dir, 'smoke.db');
  // 前置 seed（幂等）——与 e2e/wiring 同构
  spawnSync(process.execPath, ['scripts/init-mx-db.js', '--dev-fixtures'], { cwd: API, encoding: 'utf8', timeout: 180000, env: { ...process.env, MX_DB_PATH: dbPath }, windowsHide: true });
  // 动态空闲端口
  const net = require('net');
  const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  const env = { ...process.env, MX_DB_PATH: dbPath, PORT: String(port), JWT_SECRET: 'o11-cors-smoke-16chars;' };
  const proc = spawn(process.execPath, ['index.js'], { cwd: API, env, stdio: 'ignore', windowsHide: true });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 30 && !up; i++) { try { up = (await fetch(base + '/health')).ok; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  try {
    assert.ok(up, 'health 就绪');
    // CORS 态一：无 Origin（同源 GET 形态）→ 200 且不注入 CORS 头
    const r1 = await fetch(base + '/api/fair/list');
    assert.strictEqual(r1.status, 200, '无 Origin 请求放行');
    assert.strictEqual(r1.headers.get('access-control-allow-origin'), null, '无 Origin 不注入 CORS 头（G-78）');
    // CORS 态二：白名单内 Origin（localhost 同端口）→ 注入 allow-origin + credentials
    const r2 = await fetch(base + '/api/fair/list', { headers: { Origin: `http://localhost:${port}` } });
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(r2.headers.get('access-control-allow-origin'), `http://localhost:${port}`, '白名单内注入 allow-origin');
    assert.strictEqual(r2.headers.get('access-control-allow-credentials'), 'true', '白名单内允许凭证');
    // CORS 态三：白名单外 Origin → 拒绝（非 2xx）
    const r3 = await fetch(base + '/api/fair/list', { headers: { Origin: 'https://evil.example' } });
    assert.ok(r3.status >= 400, '白名单外 Origin 拒绝（实得 ' + r3.status + '）');
    // server-to-server 豁免：/api/share/ 带恶意 Origin 也放行（回调/分享页豁免语义）
    const r4 = await fetch(base + '/api/share/box/8001', { headers: { Origin: 'https://scraper.example' } });
    assert.ok(r4.status < 400 || r4.status === 404, '分享页豁免形态（实得 ' + r4.status + '，只验不被 CORS 拦——404 属业务态）');
    // /api 业务形状：fair/list JSON 结构
    const j1 = await r1.json().catch(() => null);
    assert.ok(j1 && j1.data && Array.isArray(j1.data.boxes), '/api/fair/list 返回业务 JSON（boxes 数组）');
  } finally {
    try { proc.kill(); } catch { /* ignore */ }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows 句柄延迟——tmp 兜底 */ }
  }
});
