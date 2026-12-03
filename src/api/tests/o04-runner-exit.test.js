// LOOP-O O04：run-tests.cjs 退出码与失败报告——系统级行为测试（注入真实必败测试，不改既有测试）。
// 卡面：runner 的总数/pass/fail/skipped/退出码来自 Node test 进程本身；人为注入失败时非零并列出文件；
//       正常运行零失败；临时库与临时目录清理。N10 固化了 runner 的结构语义，本文件固化「失败路径的端到端行为」。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'o04-runner-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o04-dummy.db');

const API = path.resolve(__dirname, '..');
const RUNNER = path.join(API, 'scripts', 'run-tests.cjs');

/** 跑 runner（注入指定 --files），返回 { code, json } */
function runRunner(files) {
  try {
    const out = execFileSync(process.execPath, [RUNNER, '--files', files, '--json'], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: (e.stdout || '') + (e.stderr || '') };
  }
}

function parseJsonTail(out) {
  const m = out.match(/\[n10-runner\] (\{[\s\S]*\})/);
  assert.ok(m, 'runner 有 JSON 汇总行');
  return JSON.parse(m[1]);
}

test('O04 (a) 正常路径：真实全绿测试文件 → exit 0、summary.fail=0、failures=[]', () => {
  const r = runRunner('tests/n08-tripwire-selftest.test.js');
  assert.strictEqual(r.code, 0, '全绿 → exit 0');
  const j = parseJsonTail(r.out);
  assert.strictEqual(j.summary.exitCode, 0);
  assert.strictEqual(j.summary.fail, 0);
  assert.deepStrictEqual(j.failures, []);
  assert.ok(j.summary.pass >= 5, 'pass 计数来自 Node test（n08 5 用例）');
  assert.ok(path.isAbsolute(j.mxDbPath), '记录真实临时库路径');
});

test('O04 (b) 注入失败：临时必败测试 → runner exit 1、fail=1、failures 列出 not ok 行（含测试名）', () => {
  // 注入到系统临时目录。把失败夹具放在仓库 tests/ 下会让 Windows
  // 子进程句柄释放延迟污染 release-clean-tree，即使 finally 已执行。
  // --files 接受绝对路径，仍然覆盖 runner 的真实失败路径。
  const injected = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'o04-injected-')), 'injected-fail.test.js');
  fs.writeFileSync(injected, [
    "const { test } = require('node:test');",
    "const assert = require('node:assert');",
    "test('O04-injected 必败样例（runner 失败路径验证，用后即删）', () => { assert.strictEqual(1, 2, 'injected'); });",
    '',
  ].join('\n'));
  try {
    const r = runRunner(injected);
    assert.strictEqual(r.code, 1, '注入失败 → runner exit 1（真实退出码，不被吞）');
    const j = parseJsonTail(r.out);
    assert.strictEqual(j.summary.exitCode, 1, 'summary.exitCode = 子进程真实退出码');
    assert.strictEqual(j.summary.pass, 0);
    assert.strictEqual(j.summary.fail, 1, 'fail=1');
    assert.ok(j.failures.length >= 1, 'failures 非空');
    assert.ok(j.failures.some((f) => /not ok .*O04-injected 必败样例/.test(f)), 'failures 列出 not ok 行（含测试名）: ' + JSON.stringify(j.failures));
    // TAP 原文在人读通道：--json 模式 runner 只输出 JSON 汇总（N10 设计）——再跑一次不带 --json 验证 TAP not ok 行
    let plain;
    try {
      plain = { code: 0, out: execFileSync(process.execPath, [RUNNER, '--files', injected], { cwd: API, encoding: 'utf8', timeout: 300000, env: { ...process.env } }) };
    } catch (e) { plain = { code: e.status, out: (e.stdout || '') + (e.stderr || '') }; }
    assert.strictEqual(plain.code, 1, '非 json 模式同样 exit 1');
    assert.match(plain.out, /^not ok /m, 'TAP 原文含 not ok 行（人读通道）');
  } finally {
    try { fs.rmSync(path.dirname(injected), { recursive: true, force: true }); } catch { /* Windows may release the child handle shortly after exit */ }
  }
  assert.ok(!fs.existsSync(injected), '注入文件已清理');
});

test('O04 (c) pass/fail 计数来自 TAP 解析（# pass / # fail 权威行），不是输出长度或管道尾', () => {
  const src = fs.readFileSync(RUNNER, 'utf8');
  assert.ok(/#\s*pass (\d+)/.test(src) || /# pass/.test(src), '解析 # pass 权威行');
  assert.ok(/#\s*fail/.test(src) || /# fail/.test(src), '解析 # fail 权威行');
  // runner 无 shell、无管道——退出码 = spawnSync r.status 直接透传
  assert.ok(!/shell:\s*true/.test(src), '无 shell:true（退出码不经 shell 包装）');
  assert.ok(/process\.exitCode\s*=\s*summary\.exitCode\s*===\s*0\s*\?\s*0\s*:\s*1/.test(src), '退出码透传规则固化');
});

test('O04 (d) 临时库与临时目录清理：runner 结束后 mkdtemp 目录不存在（Windows 文件锁兜底可容忍）', () => {
  const r = runRunner('tests/n08-tripwire-selftest.test.js');
  const j = parseJsonTail(r.out);
  const runDir = path.dirname(j.mxDbPath);
  const still = fs.existsSync(runDir);
  if (still) {
    // Windows 上 better-sqlite3 句柄延迟释放可致 rmSync force 失败——runner 已 try/catch 容忍，
    // 但目录必须只含本 run 的库文件（不残留别的 run 的东西）
    const left = fs.readdirSync(runDir);
    assert.ok(left.every((f) => f.startsWith('run-')), '残留目录只含本 run 文件: ' + left.join(','));
    console.log('  [o04] Windows 句柄延迟——runDir 残留（系统 tmp 兜底）: ' + runDir);
  } else {
    assert.ok(true, 'runDir 已清理');
  }
  // 库文件本身绝不在仓库内
  assert.ok(!j.mxDbPath.includes(API.replace(/\\/g, '/')) && !j.mxDbPath.toLowerCase().includes('blindbox-mx'), '临时库不在仓库内、不是受保护库');
});
