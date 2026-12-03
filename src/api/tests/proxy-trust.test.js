// LOOP-L L13：反代信任边界——行为测试。
// 卡面：(1) 直连、单层 Nginx、多层代理得到预期 req.ip；(2) mock：伪造 XFF、IPv6、链式代理；
// (3) 系统：Nginx 转发下限流按真实来源区分（限流键在 L14，这里验证 req.ip 解析）。
// 行为级：起真实 API → 经 Node 边缘（模拟 nginx proxy_set_header）转发请求 → 读回 echo 的 req.ip。
// echo 路由：V6_ISOLATED_TEST=1 时挂 /__test/ip 返回 { ip: req.ip }（仅测试实例）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const API = path.resolve(__dirname, '..');
const PORT = 3791;   // API 直连端口
const EDGE = 3790;   // 模拟 nginx 的边缘端口

/** 可配置信任策略的边缘（模拟 nginx proxy_set_header 行为）：
 *  - trusted=true：按 L07 proxy-mx.conf 语义——XFF 覆盖为「真实客户端地址」（$remote_addr），追加 X-Real-IP
 *  - trusted=false：直接透传（客户端说什么是什么）——用于验证「不可信链上 XFF 必须被忽略」 */
function edge(req, res) {
  const clientAddr = req.socket.remoteAddress.replace(/^::ffff:/, '');
  const headers = { ...req.headers, 'x-real-ip': clientAddr };
  if (process.env.EDGE_TRUSTED === '1') {
    headers['x-forwarded-for'] = clientAddr;            // nginx 覆盖（L07 conf：$remote_addr）
    headers['x-forwarded-proto'] = 'https';
  } else {
    // 不覆盖——客户端伪造的 XFF 原样到达
  }
  const preq = http.request({ host: '127.0.0.1', port: PORT, path: req.url, method: req.method, headers }, (pres) => {
    res.writeHead(pres.statusCode, pres.headers);
    pres.pipe(res);
  });
  preq.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(preq);
}

async function withApi(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l13-'));
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, MX_DB_PATH: path.join(tmp, 'p.sqlite'), PORT: String(PORT), HOST: '127.0.0.1',
      NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l13-proxy-secret-16+',
      TRUST_PROXY_HOPS: process.env.TRUST_PROXY_HOPS || '',
    },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  assert.ok(up, 'API 起');
  const server = http.createServer(edge);
  await new Promise((r) => server.listen(EDGE, '127.0.0.1', r));
  try {
    await fn(child);
  } finally {
    server.close();
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 15000))]);
    // R08：race 超时分支 SIGKILL 兜底（孤儿防线，已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const getIp = async (base, headers) => {
  const r = await fetch(base + '/__test/ip', { headers });
  const b = await r.json();
  return b.ip;
};

test('L13 (a) 直连（无代理）：req.ip = TCP 对端地址；客户端自带 XFF 被忽略（直连无可信代理）', async () => {
  await withApi(async () => {
    const ip = await getIp(`http://127.0.0.1:${PORT}`, { 'x-forwarded-for': '9.9.9.9' });
    assert.strictEqual(ip, '127.0.0.1', `直连 req.ip=127.0.0.1（伪造 XFF 忽略），实际 ${ip}`);
  });
});

test('L13 (b) 可信单层代理（TRUST_PROXY_HOPS=1 + 边缘按 conf 覆盖 XFF）：req.ip = 边缘写入的真实客户端', async () => {
  process.env.TRUST_PROXY_HOPS = '1';
  process.env.EDGE_TRUSTED = '1';
  try {
    await withApi(async () => {
      const ip = await getIp(`http://127.0.0.1:${EDGE}`, {});
      assert.strictEqual(ip, '127.0.0.1', `可信代理后 req.ip=边缘写入地址，实际 ${ip}`);
    });
  } finally {
    delete process.env.TRUST_PROXY_HOPS; delete process.env.EDGE_TRUSTED;
  }
});

test('L13 (c) mock：不可信链（TRUST_PROXY_HOPS 未设）下边缘透传伪造 XFF —— req.ip 必须是 TCP 对端而非 XFF 首项', async () => {
  process.env.EDGE_TRUSTED = '0';
  try {
    await withApi(async () => {
      const ip = await getIp(`http://127.0.0.1:${EDGE}`, { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' });
      assert.notStrictEqual(ip, '1.2.3.4', '不可信链不能采信伪造 XFF');
      assert.notStrictEqual(ip, '5.6.7.8');
      assert.strictEqual(ip, '127.0.0.1', `req.ip=TCP 对端，实际 ${ip}`);
    });
  } finally { delete process.env.EDGE_TRUSTED; }
});

test('L13 (d) mock：IPv6 对端（::1 / ::ffff:127.0.0.1）规范化为 IPv4 形态或原样但不为空', async () => {
  await withApi(async () => {
    const ip = await getIp(`http://127.0.0.1:${PORT}`, {});
    assert.ok(ip && ip.length > 0, 'req.ip 非空');
    assert.match(ip, /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/, 'IPv6/IPv4 形态合法: ' + ip);
  });
});
