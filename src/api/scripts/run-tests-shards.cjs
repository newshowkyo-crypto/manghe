#!/usr/bin/env node
/**
 * LOOP-R R02/R03：全量测试独立分片 runner——每片（测试文件）一个独立 Node 子进程。
 *
 *   - 每片唯一临时目录（mkdtemp）+ 唯一 MX_DB_PATH（互不共享库/句柄）
 *   - 每片独立 stdout/stderr 捕获（tap 落到 --out 目录，不串流）
 *   - 每片明确 timeout（默认 6 分钟/文件；--timeout 可调）
 *   - 退出码逐片记录；单文件失败不拖垮其他分片
 *   - finally 清理全部临时目录（Windows 文件锁重试 3 次）
 *   - 汇总 JSON：{ total, pass, fail, skipped, files:[{file,pass,fail,exit,duration}], failures:[...] }
 *   - globs 兼容旧 runner：tests 递归枚举 *.test.js（内部 fs 展开，不依赖 shell glob——v20 "Could not find" 根治）
 * 用法：node scripts/run-tests-shards.cjs [--concurrency N] [--timeout ms] [--out dir] [--json] [files...]
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

const API = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const get = (k, d) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };

const CONCURRENCY = Math.max(1, Number(get('--concurrency', '1'))); // 默认串行：与 npm test --test-concurrency=1 语义一致
const TIMEOUT_MS = Math.max(30000, Number(get('--timeout', String(6 * 60 * 1000))));
const OUT_DIR = get('--out', null);
const asJson = argv.includes('--json');
// 位置参数=测试文件：排除全部 --opt 及其「取值」位（--concurrency/--timeout/--out 三项带值）。
// 不能只看前一个元素是否 -- 开头——--json 是无值 flag，其后的文件会被误判为它的取值（R02 实测）。
const VALUE_OPTS = new Set(['--concurrency', '--timeout', '--out']);
const positional = argv.filter((a, i) => {
  if (a.startsWith('--')) return false;
  let j = i - 1;
  while (j >= 0 && argv[j].startsWith('--')) {
    if (VALUE_OPTS.has(argv[j])) return false; // 紧跟取值型 flag → 是它的值
    if (argv[j] === '--json') break; // 无值 flag 不吃后面的位置参数
    j--;
  }
  return true;
});

// 1) 测试文件集：显式文件参数，或内部枚举展开 tests/**/*.test.js（零 shell glob 依赖）
function listTestFiles() {
  const root = path.join(API, 'tests');
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.test.js')) out.push(p);
    }
  })(root);
  return out.sort();
}
const files = positional.length
  ? positional.map((f) => path.resolve(f))
  : listTestFiles();
if (!files.length) { console.error('[shards] 无测试文件'); process.exit(2); }

// 2) 逐片 spawn：唯一 temp 目录 + 唯一 MX_DB_PATH；剥离 node:test 递归上下文（N10 教训）
function runShard(file) {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r-shard-'));
  const dbPath = path.join(runDir, `shard-${crypto.randomBytes(4).toString('hex')}.db`);
  const env = { ...process.env, MX_DB_PATH: dbPath };
  // R10：宿主 JWT_SECRET 短于 16 位（lib/secret 加载期 FATAL 线）时强制兜底覆盖——
  // 发车 env 传短 secret 会让整批「require 链过 secret 校验」的文件整文件炸（85 fail 实测），不能沿用
  if (!env.JWT_SECRET || String(env.JWT_SECRET).length < 16) env.JWT_SECRET = 'r-shard-default-secret-16+;';
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, ['--test', '--test-reporter', 'tap', file], {
      cwd: API, env, windowsHide: true,
    });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* 已退 */ } }, TIMEOUT_MS);
    child.stdout.on('data', (d) => { stdout += d; if (stdout.length < 4 * 1024 * 1024) return; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => { clearTimeout(timer); resolve({ file, runDir, stdout, stderr: stderr + '\n[spawn error] ' + e.message, exit: -1, signal: null, duration: Date.now() - t0 }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ file, runDir, stdout, stderr, exit: code, signal, duration: Date.now() - t0 });
    });
  });
}

// 3) tap 解析：pass/fail 计数与失败清单
function parseTap(text) {
  const pass = Number((text.match(/^# pass (\d+)/m) || [])[1] || 0);
  const fail = Number((text.match(/^# fail (\d+)/m) || [])[1] || 0);
  const skipped = Number((text.match(/^# skipped (\d+)/m) || [])[1] || 0);
  const failures = (text.match(/^not ok .*$/gm) || []).map((l) => l.trim().slice(0, 200));
  return { pass, fail, skipped, failures };
}

// 4) 并发池（默认 1=串行）
async function pool(items, worker, concurrency) {
  const results = [];
  let i = 0;
  async function lane() {
    while (i < items.length) { const idx = i++; results[idx] = await worker(items[idx]); }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
  return results;
}

(async function main() {
  const t0 = Date.now();
  console.log(`[shards] ${files.length} 文件 · 并发 ${CONCURRENCY} · 片超时 ${TIMEOUT_MS}ms`);
  const shards = await pool(files, runShard, CONCURRENCY);

  const totals = { pass: 0, fail: 0, skipped: 0 };
  const fileRows = [];
  const failures = [];
  for (const s of shards) {
    const parsed = parseTap(s.stdout + '\n' + s.stderr);
    const crashed = s.exit !== 0 && parsed.fail === 0; // 整文件崩溃（无 tap 汇总）
    totals.pass += parsed.pass;
    totals.fail += parsed.fail + (crashed ? 1 : 0);
    totals.skipped += parsed.skipped;
    const rel = path.relative(API, s.file).replace(/\\/g, '/');
    fileRows.push({ file: rel, pass: parsed.pass, fail: parsed.fail, skipped: parsed.skipped, exit: s.exit, signal: s.signal, crashed, duration_ms: s.duration });
    for (const f of parsed.failures) failures.push(`[${rel}] ${f}`);
    if (crashed) failures.push(`[${rel}] 整文件崩溃 exit=${s.exit} signal=${s.signal} stderr=${(s.stderr || '').slice(-200)}`);
    // tap 原样归档（--out 指定时），临时输出不串流
    if (OUT_DIR) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
      fs.writeFileSync(path.join(OUT_DIR, path.basename(rel) + '.tap'), s.stdout + (s.stderr ? '\n--- stderr ---\n' + s.stderr : ''));
    }
  }

  // 5) finally 清理：全部临时目录（Windows 文件锁重试）
  for (const s of shards) {
    for (let a = 0; a < 3; a++) {
      try { fs.rmSync(s.runDir, { recursive: true, force: true }); break; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); }
    }
  }

  const summary = {
    runner: 'run-tests-shards',
    files: files.length,
    concurrency: CONCURRENCY,
    timeout_ms: TIMEOUT_MS,
    duration_ms: Date.now() - t0,
    totals,
    exit: totals.fail > 0 ? 1 : 0,
  };
  if (OUT_DIR) fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify({ summary, files: fileRows, failures }, null, 2));
  if (!asJson) {
    for (const r of fileRows) {
      const mark = (r.exit === 0 && !r.crashed) ? 'ok  ' : 'FAIL';
      console.log(`${mark} ${r.file} pass=${r.pass} fail=${r.fail}${r.crashed ? ' CRASHED' : ''} ${r.duration_ms}ms`);
    }
    for (const f of failures) console.log('  ' + f);
  }
  console.log('[shards] ' + JSON.stringify(summary));
  process.exitCode = summary.exit;
})();
