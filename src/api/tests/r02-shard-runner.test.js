// LOOP-R R02：独立分片 runner 行为测试——每文件独立子进程、唯一 temp 库、timeout、清理、汇总契约。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'r02-shards-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'r02-dummy.db');

const API = path.resolve(__dirname, '..');
const RUNNER = path.join(API, 'scripts', 'run-tests-shards.cjs');

test('R02 (a) runner 存在且每片唯一库：mkdtemp + 随机段；无 shell 依赖；timeout 在位', () => {
  assert.ok(fs.existsSync(RUNNER), 'scripts/run-tests-shards.cjs 存在');
  const src = fs.readFileSync(RUNNER, 'utf8');
  assert.ok(/mkdtempSync/.test(src), '每片 mkdtemp 唯一临时目录');
  assert.ok(/MX_DB_PATH/.test(src), 'MX_DB_PATH 每片设置');
  assert.ok(/randomBytes|randomUUID/.test(src), '库名含随机段');
  assert.ok(!/shell:\s*'bash'/.test(src), '无 bash 写死');
  assert.ok(/process\.execPath/.test(src), '子进程用 process.execPath');
  assert.ok(/TIMEOUT_MS|timeout/.test(src), '显式 timeout');
  assert.ok(/NODE_TEST_CONTEXT/.test(src), '剥离 node:test 递归上下文（N10 教训）');
});

test('R02 (b) 系统级：单文件跑 exit 0、JSON 汇总契约完整（totals/files/failures）', () => {
  let out = '', code = 0;
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r02-shards-'));
  try {
    out = execFileSync(process.execPath, [RUNNER, '--json', '--out', outDir, 'tests/n08-tripwire-selftest.test.js'], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 0, '单文件全绿 exit 0: ' + out.slice(-300));
  const m = out.match(/\[shards\] (\{.*\})/);
  assert.ok(m, '有 [shards] JSON 汇总');
  const j = JSON.parse(m[1]);
  assert.strictEqual(j.totals.fail, 0);
  assert.ok(j.totals.pass >= 5, 'n08 5 用例（实际 ' + j.totals.pass + '）');
  assert.strictEqual(j.files, 1, 'files=1');
  assert.ok(fs.existsSync(path.join(outDir, 'summary.json')), 'summary.json 归档');
  assert.ok(fs.existsSync(path.join(outDir, 'n08-tripwire-selftest.test.js.tap')), 'tap 归档');
  const summary = JSON.parse(fs.readFileSync(path.join(outDir, 'summary.json'), 'utf8'));
  assert.ok(Array.isArray(summary.files) && summary.files.length === 1, 'summary.files 逐片记录');
  assert.ok(typeof summary.files[0].exit === 'number' && typeof summary.files[0].duration_ms === 'number', '逐片 exit/duration');
});

test('R02 (c) 退出码语义：注入坏文件（temp 内）→ runner 逐片记录 fail、exit 1', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'r02-bad-'));
  const bad = path.join(tmp, 'r02-bad-sample.test.js');
  fs.writeFileSync(bad, "const {test}=require('node:test');const assert=require('node:assert');\ntest('故意失败样例', ()=>{ assert.strictEqual(1,2); });\n");
  let code = 0, out = '';
  try {
    out = execFileSync(process.execPath, [RUNNER, '--json', bad], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, '有失败片 → exit 1');
  const j = JSON.parse(out.match(/\[shards\] (\{.*\})/)[1]);
  assert.strictEqual(j.totals.fail, 1, 'fail=1');
  assert.ok(j.exit === 1);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 锁延迟，temp 兜底 */ }
});

test('R02 (d) 连续两次一致：同一文件连跑两次 totals 相同（可重复性）', () => {
  const runOnce = () => {
    try {
      const out = execFileSync(process.execPath, [RUNNER, '--json', 'tests/n03-myorders-deeplink.test.js'], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } });
      return JSON.parse(out.match(/\[shards\] (\{.*\})/)[1]).totals;
    } catch (e) {
      const out = (e.stdout || '') + (e.stderr || '');
      return JSON.parse(out.match(/\[shards\] (\{.*\})/)[1]).totals;
    }
  };
  const t1 = runOnce();
  const t2 = runOnce();
  assert.deepStrictEqual(t1, t2, '两次 totals 一致: ' + JSON.stringify(t1) + ' vs ' + JSON.stringify(t2));
  assert.strictEqual(t1.fail, 0);
});
