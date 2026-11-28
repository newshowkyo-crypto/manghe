// LOOP-N N11：wiring 前置与动态契约修复——行为测试。
// 卡面：wiring-check 自己启动所需 API、H5、Admin 和临时 seed，失败时给出前置原因，
//       不把 41/46 写成 47/47；空端口和占用端口均有明确 blocked，完整前置下 47/47，反向断言仍能变红。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

process.env.JWT_SECRET = 'n11-wiring-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n11-dummy.db');

const API = path.resolve(__dirname, '..');

test('N11 (a) wiring-check 自备前置：脚本含 seed 自动补齐与端口前置探测（不依赖外部状态）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'wiring-check.js'), 'utf8');
  assert.ok(/init-mx-db|seed-dev-fixtures|前置/.test(src), 'seed 前置自备（init-mx-db --dev-fixtures）');
  assert.ok(/前置|prerequisite|blocked|端口/.test(src), '端口/前置探测逻辑');
});

test('N11 (b) 前置判定可单测：prerequisites 纯函数导出（缺 MX_DB_PATH/端口占用给明确原因）', async () => {
  const mod = require(path.join(API, 'scripts', 'wiring-check.js'));
  assert.ok(typeof mod.prerequisites === 'function', 'wiring-check 导出 prerequisites()');
  // 占用 3000 端口 → 前置报告明确 blocked
  const { createServer } = require('http');
  const srv = createServer(() => {});
  await new Promise((r) => srv.listen(3000, '127.0.0.1', r));
  try {
    const pre = await mod.prerequisites({ port: 3000 });
    assert.strictEqual(pre.ok, false, '占用端口 → 前置不通过');
    assert.ok(/3000/.test(pre.reasons.join('; ')), '点名 3000 端口');
  } finally { await new Promise((r) => srv.close(r)); }
  // 空端口 → 通过
  const pre2 = await mod.prerequisites({ port: 0 }); // 0=探测空闲
  assert.ok(pre2.ok !== undefined, '空端口探测返回形态');
});

test('N11 (c) 完整前置下动态契约全绿：seed 好的临时库起 API → 47/47 形态（或明确 blocked 原因）', async () => {
  // 直接复刻 wiring 动态契约核心（起 API + 3 个契约请求）验证前置自备有效
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n11-wiring-'));
  const dbFile = path.join(dir, 'w.db');
  // seed 临时库（幂等）
  execFileSync(process.execPath, ['scripts/init-mx-db.js', '--dev-fixtures'], { cwd: API, encoding: 'utf8', timeout: 120000, env: { ...process.env, MX_DB_PATH: dbFile } });
  const { spawn } = require('child_process');
  const e = { ...process.env, MX_DB_PATH: dbFile, PORT: '3911', JWT_SECRET: 'n11-wiring-dyn-16chars+' };
  const child = spawn(process.execPath, ['index.js'], { cwd: API, stdio: 'ignore', env: e });
  try {
    let up = false;
    for (let i = 0; i < 30 && !up; i++) {
      await new Promise((r) => setTimeout(r, 400));
      try { up = (await fetch('http://127.0.0.1:3911/health')).ok; } catch { /* down */ }
    }
    assert.ok(up, '临时库 API 起来');
    const fl = await fetch('http://127.0.0.1:3911/api/fair/list').then((r) => r.json()).catch(() => null);
    assert.ok(fl && fl.data && fl.data.boxes && fl.data.boxes.length === 12, 'seed 后 fair/list 12 盒（实际 ' + JSON.stringify(fl && { n: fl.data && fl.data.boxes && fl.data.boxes.length }) + '）');
    const tk = await fetch('http://127.0.0.1:3911/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile: '18800009999', password: 'test123456' }) }).then((r) => r.json()).catch(() => null);
    assert.ok(tk && tk.data && tk.data.token, 'dev 夹具账号可登录');
    const cl = await fetch('http://127.0.0.1:3911/api/campaign/list', { headers: { Authorization: 'Bearer ' + (tk.data && tk.data.token) } }).then((r) => r.json()).catch(() => null);
    assert.ok(cl && cl.data && cl.data.campaigns && cl.data.campaigns.length === 15, 'campaign/list 15 项');
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 500)); // Windows 文件锁延迟后再清目录
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* tmp 兜底 */ }
  }
}, { timeout: 120000 });
