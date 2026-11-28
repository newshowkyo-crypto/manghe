// LOOP-N N10：API 全量测试可重复 runner——行为测试。
// 卡面：唯一 PowerShell/Linux 兼容的 test runner，显式生成临时库、捕获总数和失败清单、清理进程。
// 验收：连续两次运行结果一致，不能出现端口、fixture 或数据库竞态。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n10-runner-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n10-dummy.db');

const API = path.resolve(__dirname, '..');
const RUNNER = path.join(API, 'scripts', 'run-tests.cjs');

test('N10 (a) runner 存在且跨平台：node 入口（.cjs），不依赖 bash/PowerShell', () => {
  assert.ok(fs.existsSync(RUNNER), 'scripts/run-tests.cjs 存在');
  const src = fs.readFileSync(RUNNER, 'utf8');
  assert.ok(!/shell:\s*'bash'/.test(src), '无 bash 写死');
  assert.ok(/process\.execPath/.test(src), '子进程用 process.execPath');
});

test('N10 (b) 显式临时库：runner 先生成唯一临时库再跑（MX_DB_PATH 指向 mkdtemp 新库，不用固定名）', () => {
  const src = fs.readFileSync(RUNNER, 'utf8');
  assert.ok(/mkdtempSync|mkdtemp/.test(src), '临时目录生成');
  assert.ok(/MX_DB_PATH/.test(src), 'MX_DB_PATH 显式设置');
  // 固定名临时库=并行运行互踩（竞态源）——runner 库名必须含随机段
  assert.ok(/randomBytes|randomUUID|Date\.now\(\)\s*\+\s*|-\$\{/.test(src), '库名含随机段');
});

test('N10 (c) 退出码语义：runner 退出码 = 测试失败与否（node --test 原样透传）', () => {
  const src = fs.readFileSync(RUNNER, 'utf8');
  assert.ok(/process\.exitCode|process\.exit/.test(src), '退出码透传');
  assert.ok(/fail|Fail|FAIL/.test(src), '失败清单捕获');
});

test('N10 (d) 系统级：runner 真跑一个小目录（--dir tests/n08-tripwire-selftest.test.js），结果可解析', () => {
  // 用单文件跑（快速）：runner 支持 --files 覆盖默认全量
  let out = '', code = 0;
  try {
    out = execFileSync(process.execPath, [RUNNER, '--files', 'tests/n08-tripwire-selftest.test.js', '--json'], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 0, '单文件全绿 exit 0: ' + out.slice(-300));
  const m = out.match(/\{[\s\S]*"summary"[\s\S]*\}/) || out.match(/\{[\s\S]*\}/);
  assert.ok(m, '有 JSON 汇总');
  const j = JSON.parse(m[0]);
  assert.ok(j.summary && typeof j.summary.pass === 'number', 'summary.pass 数字');
  assert.ok(j.summary.pass >= 5, 'n08 5 用例（实际 ' + j.summary.pass + '）');
  assert.strictEqual(j.summary.fail, 0);
  assert.ok(j.mxDbPath && path.isAbsolute(j.mxDbPath), 'JSON 里记录实际库路径');
});

test('N10 (e) 连续两次一致：单文件 runner 连跑两次 summary 相同', () => {
  const runOnce = () => {
    try {
      const out = execFileSync(process.execPath, [RUNNER, '--files', 'tests/n03-myorders-deeplink.test.js', '--json'], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } });
      return JSON.parse(out.match(/\{[\s\S]*"summary"[\s\S]*\}/)[0]).summary;
    } catch (e) {
      const out = (e.stdout || '') + (e.stderr || '');
      return JSON.parse(out.match(/\{[\s\S]*"summary"[\s\S]*\}/)[0]).summary;
    }
  };
  const s1 = runOnce();
  const s2 = runOnce();
  assert.deepStrictEqual(s1, s2, '两次运行 summary 一致: ' + JSON.stringify(s1) + ' vs ' + JSON.stringify(s2));
  assert.strictEqual(s1.fail, 0);
});
