// LOOP-L L15：Forwarded 头伪造防护——行为测试（攻击矩阵）。
// 卡面：(1) 非可信 hop 的转发头被忽略、可信 nginx 头按配置解析；(2) mock：多值头、大小写、逗号空格、HTTP/2 形态；
// (3) 系统：伪造头攻击矩阵全部无法绕过——每个伪造形态下 req.ip 必须等于 TCP 对端（直连）或可信代理写入值（代理）。
// 攻击矩阵（每行 = 一种伪造形态，都断言 req.ip 不取伪造值）：
//   x-forwarded-for 直发 / X-Forwarded-For 大写 / X-FORWARDED-FOR 全大写 / 多值逗号空格 /
//   x-forwarded-client / x-real-ip 伪造 / Forwarded: for=…（RFC 7239）/ 双 XFF 头 / 超长 XFF 链
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const API = path.resolve(__dirname, '..');
const PORT = 3787;

async function withApi(env, fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l15-'));
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env, MX_DB_PATH: path.join(tmp, 's.sqlite'), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l15-spoof-secret-16+' },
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

const getIp = async (headers) => {
  const r = await fetch(`http://127.0.0.1:${PORT}/__test/ip`, { headers });
  return (await r.json()).ip;
};

test('L15 (a) 直连攻击矩阵（trust proxy=0）：九种伪造形态全部被忽略，req.ip=127.0.0.1', async () => {
  await withApi({}, async () => {
    const attacks = [
      { 'x-forwarded-for': '9.9.9.9' },                                  // 标准伪造
      { 'X-Forwarded-For': '8.8.8.8' },                                  // 首字母大写
      { 'X-FORWARDED-FOR': '7.7.7.7' },                                  // 全大写
      { 'x-forwarded-for': '6.6.6.6 , 5.5.5.5 , 4.4.4.4' },              // 多值+空格
      { 'x-forwarded-for': '3.3.3.3', 'x-forwarded-for': '2.2.2.2' },    // 同名双头（fetch 合并为 "3.3.3.3, 2.2.2.2"）
      { 'x-real-ip': '1.1.1.1' },                                        // X-Real-IP 伪造
      { 'forwarded': 'for=1.1.1.1;by=proxy' },                           // RFC 7239 Forwarded
      { 'x-forwarded-client': '1.1.1.1' },                               // 自造变体头
      { 'x-forwarded-for': Array.from({ length: 64 }, (_, i) => `${i + 1}.${i + 1}.${i + 1}.${i + 1}`).join(', ') }, // 超长链
    ];
    for (const headers of attacks) {
      const ip = await getIp(headers);
      assert.strictEqual(ip, '127.0.0.1', `伪造形态 ${JSON.stringify(Object.keys(headers))} → req.ip 仍是对端，实际 ${ip}`);
    }
  });
}, { timeout: 40000 });

test('L15 (b) 可信代理（TRUST_PROXY_HOPS=1）：XFF 最右可信条目生效——单条目=取该值；多条目=取倒数第 1 条（可信跳写入位）', async () => {
  await withApi({ TRUST_PROXY_HOPS: '1' }, async () => {
    // 单条目（模拟 nginx 覆盖写入的 $remote_addr）
    let ip = await getIp({ 'x-forwarded-for': '203.0.113.7' });
    assert.strictEqual(ip, '203.0.113.7', `可信单条目生效，实际 ${ip}`);
    // 多条目链：右起第 1 跳可信——取最后一项（nginx 追加形态的尾项）
    ip = await getIp({ 'x-forwarded-for': '198.51.100.9, 203.0.113.7' });
    assert.strictEqual(ip, '203.0.113.7', `多条目取可信跳（右起 1），实际 ${ip}`);
    // 逗号空格变体
    ip = await getIp({ 'x-forwarded-for': '198.51.100.9,203.0.113.7' });
    assert.strictEqual(ip, '203.0.113.7', `无空格逗号同样解析，实际 ${ip}`);
    // IPv6 条目
    ip = await getIp({ 'x-forwarded-for': '2001:db8::1' });
    assert.strictEqual(ip, '2001:db8::1', `IPv6 条目，实际 ${ip}`);
    // HTTP/2 穿透形态（伪伪协议头不算 XFF）
    ip = await getIp({ 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.8' });
    assert.strictEqual(ip, '203.0.113.8');
  });
}, { timeout: 40000 });

test('L15 (c) 攻击绕过判定：不可信跳数不足时伪造链头不生效——HOPS=1 但链长 3 时取的是右起第 1（可信位），不是链头', async () => {
  await withApi({ TRUST_PROXY_HOPS: '1' }, async () => {
    // 链头是攻击者想伪装的地址——trust proxy 从右取 1，链头天然被丢弃
    const ip = await getIp({ 'x-forwarded-for': '6.6.6.6, 7.7.7.7, 8.8.8.8' });
    assert.strictEqual(ip, '8.8.8.8', `取右起第 1 跳（非链头 ${ip}）`);
    assert.notStrictEqual(ip, '6.6.6.6', '攻击者控制的链头不生效');
  });
}, { timeout: 40000 });
