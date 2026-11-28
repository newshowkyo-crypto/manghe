#!/usr/bin/env node
/**
 * LOOP-N N10：API 全量测试可重复 runner——Windows PowerShell / Linux 兼容（node 入口，零 shell 依赖）。
 *   - 显式生成唯一临时库（mkdtemp + 随机段）：MX_DB_PATH 指向新库——并发运行互不踩
 *   - 运行 node --test（可 --files 覆盖默认全量 glob）
 *   - 捕获总数与失败清单（--test-reporter tap 解析 + node:test summary）
 *   - 退出码 = 测试结果（透传）；--json 输出 { summary, mxDbPath, failures }
 * 用法：node scripts/run-tests.cjs [--files <glob 或文件> ...] [--json]
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const crypto = require('crypto');

const API = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const asJson = argv.includes('--json');

// 1) 唯一临时库：mkdtemp + 随机段（并发运行互不踩；固定名=竞态源）
const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'n10-run-'));
const rand = crypto.randomBytes(4).toString('hex');
const dbPath = path.join(runDir, `run-${rand}.db`);
process.env.MX_DB_PATH = dbPath;
if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'n10-runner-default-secret-16+;';

// 2) 测试文件集：--files 指定文件/glob，缺省全量（package.json test 的 glob）
const filesArg = get('--files');
let testArgs;
if (filesArg) {
  testArgs = filesArg.split(',').map((f) => (path.isAbsolute(f) ? f : path.join(API, f)));
} else {
  testArgs = ['--test-concurrency=1', path.join(API, 'tests', '**', '*.test.js').replace(/\\/g, '/')];
}

// 3) 运行 node --test：子进程 process.execPath（零 shell 依赖）；tap 报告便于解析。
//    N10：剥离父进程的 node:test 上下文变量（NODE_TEST_CONTEXT/NODE_TEST_WORKER_ID）——
//    从 node --test 环境里调用本 runner 时，这些变量泄进子进程会让 --test 认为递归运行而跳过全部文件
const childEnv = { ...process.env, MX_DB_PATH: dbPath };
delete childEnv.NODE_TEST_CONTEXT;
delete childEnv.NODE_TEST_WORKER_ID;
const args = ['--test', '--test-reporter', 'tap', ...testArgs];
const r = spawnSync(process.execPath, args, {
  cwd: API,
  encoding: 'utf8',
  timeout: 30 * 60 * 1000, // 全量 30 分钟上限
  maxBuffer: 256 * 1024 * 1024,
  env: childEnv,
  // 无 shell 选项——Node 直接 spawn，Windows/POSIX 同语义
});

const out = String(r.stdout || '');
const errOut = String(r.stderr || '');
const all = out + '\n' + errOut;

// 4) 解析 tap：pass/fail 计数与失败清单
const passM = all.match(/^# pass (\d+)/m);
const failM = all.match(/^# fail (\d+)/m);
const skipM = all.match(/^# skipped (\d+)/m);
const pass = passM ? Number(passM[1]) : (r.status === 0 ? null : 0);
const fail = failM ? Number(failM[1]) : (r.status === 0 ? 0 : null);
const skipped = skipM ? Number(skipM[1]) : 0;
const failures = [];
const failBlocks = all.split('\n').filter((l) => /^not ok /i.test(l));
for (const l of failBlocks) failures.push(l.trim().slice(0, 200));

const summary = { pass: pass === null ? 0 : pass, fail: fail === null ? (r.status === 0 ? 0 : 1) : fail, skipped, exitCode: r.status };
const result = { summary, mxDbPath: dbPath, failures: failures.slice(0, 50), files: filesArg || '(全量)' };

// 输出：tap 原样落到 stdout（人读），--json 追加汇总行
if (!asJson) process.stdout.write(all.slice(0, 2000000));
console.log('\n[n10-runner] ' + JSON.stringify(result));

// 5) 清理：运行目录整个删除（库、-wal、-shm 全在 runDir 里）
try { fs.rmSync(runDir, { recursive: true, force: true }); } catch { /* Windows 文件锁延迟——tmp 系统兜底 */ }

process.exitCode = summary.exitCode === 0 ? 0 : 1;
