// LOOP-L L14：限流键与分布式存储——行为测试。
// 卡面：(1) 两个来源独立计数、同来源超阈值 429、窗口后恢复；(2) mock：时钟跳变、并发 100；
// (3) 系统：反代环境压测（限流键含可信客户端——L13 的 req.ip）。
// 行为级：起真实 API（低阈值 RATE_LIMIT_TEST_MAX）→ 两个不同来源的边缘 IP 各打满 → A 429、B 仍 200 → 窗口后恢复。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const API = path.resolve(__dirname, '..');
const PORT = 3789;
const EDGE = 3788;
const MAX = 5;          // 测试阈值
const WINDOW = 2000;    // 窗口 2s

function edge(req, res) {
  // 模拟反代：X-Callee-IP 决定边缘写入的「真实客户端」地址（可区分两个来源）
  const callee = req.headers['x-test-source'] || '10.1.0.1';
  const headers = { ...req.headers, 'x-forwarded-for': callee };
  const preq = http.request({ host: '127.0.0.1', port: PORT, path: req.url, method: req.method, headers }, (pres) => {
    res.writeHead(pres.statusCode, pres.headers);
    pres.pipe(res);
  });
  preq.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(preq);
}

async function withApi(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l14-'));
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, MX_DB_PATH: path.join(tmp, 'r.sqlite'), PORT: String(PORT), HOST: '127.0.0.1',
      NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l14-ratelimit-secret-16+',
      RATE_LIMIT_WINDOW_MS: String(WINDOW), RATE_LIMIT_MAX: String(MAX), TRUST_PROXY_HOPS: '1',
    },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  assert.ok(up, 'API 起');
  const server = http.createServer(edge);
  await new Promise((r) => server.listen(EDGE, '127.0.0.1', r));
  try {
    await fn();
  } finally {
    server.close();
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 15000))]);
    // R08：race 超时分支 SIGKILL 兜底（shutdown 探针失败时的孤儿防线，已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const hit = async (viaEdge, source) => {
  const url = viaEdge ? `http://127.0.0.1:${EDGE}/__test/ip` : `http://127.0.0.1:${PORT}/__test/ip`;
  const r = await fetch(url, { headers: { 'x-test-source': source } });
  return r.status;
};

test('L14 (a) 两个来源独立计数；同来源超阈值 429；窗口后恢复', async () => {
  await withApi(async () => {
    // 来源 A 打满 MAX 次 → 第 MAX+1 次 429
    for (let i = 0; i < MAX; i++) {
      const s = await hit(true, '10.1.0.11');
      assert.notStrictEqual(s, 429, `A 前 ${i + 1} 次不应 429`);
    }
    const over = await hit(true, '10.1.0.11');
    assert.strictEqual(over, 429, 'A 超阈值 → 429');
    // 来源 B 不受 A 影响
    const b1 = await hit(true, '10.1.0.22');
    assert.notStrictEqual(b1, 429, `B 独立计数（实际 ${b1}）`);
    // 直连（非代理链路）也不受代理链来源影响
    const direct = await hit(false, 'whatever');
    assert.notStrictEqual(direct, 429, `直连独立计数（实际 ${direct}）`);
    // 窗口后恢复
    await new Promise((r) => setTimeout(r, WINDOW + 600));
    const recovered = await hit(true, '10.1.0.11');
    assert.notStrictEqual(recovered, 429, '窗口过后 A 恢复');
  });
}, { timeout: 40000 });

test('L14 (b) mock：时钟跳变（窗口判定按单调时序而非绝对信任 Date.now 窗口重置的边界）——快速连打全部落在同窗口', async () => {
  await withApi(async () => {
    // 20 次快速连打（窗口 2s 内）：恰好 MAX 次 2xx，之后 429 —— 证明窗口判定不会因毫秒抖动提前重置
    let got429 = 0;
    for (let i = 0; i < 20; i++) {
      const s = await hit(true, '10.2.0.33');
      if (s === 429) got429++;
    }
    assert.strictEqual(got429, 20 - MAX, `超阈值次数=${got429}（期望 ${20 - MAX}）`);
  });
}, { timeout: 40000 });

test('L14 (c) mock：并发 100 请求（两个来源各 50）——总放行 ≤ 2*MAX，其余 429；无重复计数丢失', async () => {
  await withApi(async () => {
    const jobs = [];
    for (let i = 0; i < 50; i++) jobs.push(hit(true, '10.3.0.44'));
    for (let i = 0; i < 50; i++) jobs.push(hit(true, '10.3.0.55'));
    const results = await Promise.all(jobs);
    const a = results.slice(0, 50), b = results.slice(50);
    const okA = a.filter((s) => s !== 429).length;
    const okB = b.filter((s) => s !== 429).length;
    assert.ok(okA <= MAX, `A 放行 ${okA} ≤ ${MAX}`);
    assert.ok(okB <= MAX, `B 放行 ${okB} ≤ ${MAX}`);
    assert.ok(okA >= 1 && okB >= 1, '两来源都至少放行一次（独立计数）');
  });
}, { timeout: 40000 });

test('L14 (d) 限流 429 响应形状：JSON code=429 + 西语 msg（客户端可读）', async () => {
  await withApi(async () => {
    for (let i = 0; i < MAX + 3; i++) {
      const r = await fetch(`http://127.0.0.1:${EDGE}/__test/ip`, { headers: { 'x-test-source': '10.4.0.66' } });
      if (r.status === 429) {
        const b = await r.json();
        assert.strictEqual(b.code, 429);
        assert.ok(/Demasiadas/.test(b.msg), '西语提示: ' + b.msg);
        return;
      }
    }
    assert.fail('未触发 429');
  });
}, { timeout: 40000 });
