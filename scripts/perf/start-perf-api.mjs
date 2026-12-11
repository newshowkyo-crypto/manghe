#!/usr/bin/env node
/**
 * start-perf-api.mjs — 启动/停止隔离压测实例（不改任何源码，仅用 env 注入）
 *
 * 启动：
 *   node scripts/perf/start-perf-api.mjs --name perfA --port 3999 \
 *     --db D:/Temp/.../perf/work/perf-round.db [--rate-max 10000000] [--rate-window 60000] \
 *     [--sql-profile-out D:/Temp/.../sql-profile.json] [--cpu-prof-dir D:/Temp/.../cpuprof] \
 *     [--state-dir D:/Temp/.../perf/work] [--extra-env K=V ...]
 *
 * 停止（优雅：走 /__test/shutdown 全路径排空，WAL checkpoint）：
 *   node scripts/perf/start-perf-api.mjs --stop --name perfA [--state-dir ...]
 *
 * 说明：
 *  - 实例固定 HOST=127.0.0.1、NODE_ENV=test、V6_ISOLATED_TEST=1（生产自检会拒开发库，故不能 prod）。
 *  - JWT_SECRET/CALLBACK_SECRET 每次随机生成（>=32 字符），只写进 <state-dir>/state-<name>.json
 *    （仓库外的临时目录），供 mint 令牌复用；仓库内零落盘。--stop 时删除该状态文件。
 *  - 子进程日志写到 <state-dir>/log-<name>.txt（同样在仓库外）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(__dirname, '..', '..', 'src', 'api');

function parseArgs(argv) {
  const out = { extraEnv: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--extra-env') { out.extraEnv.push(argv[++i]); }
    else if (a.startsWith('--')) { out[a.slice(2)] = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true; }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const name = args.name || 'perfA';
const defaultStateDir = 'D:/Temp/Administrator/manghe-ops-20261210/perf/work';
const stateDir = args['state-dir'] ? path.resolve(args['state-dir']) : defaultStateDir;
const stateFile = path.join(stateDir, `state-${name}.json`);
const logFile = path.join(stateDir, `log-${name}.txt`);

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function stopMode() {
  if (!fs.existsSync(stateFile)) {
    console.error(`[start-perf-api] no state file ${stateFile}`);
    process.exit(1);
  }
  const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const pid = st.pid;
  if (!alive(pid)) {
    console.log(`[start-perf-api] pid ${pid} already gone`);
    fs.rmSync(stateFile, { force: true });
    return;
  }
  console.log(`[start-perf-api] requesting graceful shutdown pid=${pid} port=${st.port}`);
  const deadline = Date.now() + 20000;
  try { await fetch(`http://127.0.0.1:${st.port}/__test/shutdown`, { signal: AbortSignal.timeout(3000) }); } catch { /* 进程可能已经退出 */ }
  while (alive(pid) && Date.now() < deadline) await new Promise(r => setTimeout(r, 300));
  if (alive(pid)) {
    console.log('[start-perf-api] graceful shutdown timed out; taskkill fallback');
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 2000));
  }
  console.log(alive(pid) ? '[start-perf-api] STILL ALIVE (unexpected)' : `[start-perf-api] stopped pid=${pid}`);
  fs.rmSync(stateFile, { force: true });
}

async function startMode() {
  fs.mkdirSync(stateDir, { recursive: true });
  const port = Number(args.port || 3999);
  const db = args.db ? path.resolve(args.db) : path.join(stateDir, 'perf-round.db');
  if (!fs.existsSync(db)) { console.error(`[start-perf-api] db not found: ${db}`); process.exit(2); }
  if (alive(+port)) { /* 端口占用不这么查；交给 listen 失败路径 */ }
  const jwtSecret = crypto.randomBytes(48).toString('hex');
  const callbackSecret = crypto.randomBytes(32).toString('hex');
  const runId = args['run-id'] || `perf-${Date.now()}`;
  const rateMax = args['rate-max'] ? String(args['rate-max']) : '10000000';
  const rateWindow = args['rate-window'] ? String(args['rate-window']) : '60000';

  const nodeArgs = [];
  if (args['cpu-prof-dir']) {
    fs.mkdirSync(path.resolve(args['cpu-prof-dir']), { recursive: true });
    nodeArgs.push('--cpu-prof', `--cpu-prof-dir=${path.resolve(args['cpu-prof-dir'])}`, `--cpu-prof-name=${runId}.cpuprofile`);
  }
  if (args['sql-profile-out']) nodeArgs.push('-r', path.resolve(__dirname, 'sql-profiler.cjs'));

  const env = {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    V6_PROFILE: 'dev',
    NODE_ENV: 'test',
    V6_ISOLATED_TEST: '1',
    RUN_ID: runId,
    MX_DB_PATH: db,
    JWT_SECRET: jwtSecret,
    CALLBACK_SECRET: callbackSecret,
    RATE_LIMIT_MAX: rateMax,
    RATE_LIMIT_WINDOW_MS: rateWindow,
    SQL_PROFILE_OUT: args['sql-profile-out'] ? path.resolve(args['sql-profile-out']) : '',
    ...(args['extra-env'] || []).reduce((acc, kv) => { const i = kv.indexOf('='); if (i > 0) acc[kv.slice(0, i)] = kv.slice(i + 1); return acc; }, {}),
  };
  delete env.NODE_OPTIONS;

  const child = spawn(process.execPath, [...nodeArgs, 'index.js'], { cwd: API_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = fs.createWriteStream(logFile, { flags: 'a' });
  log.write(`\n===== start ${runId} at ${new Date().toISOString()} port=${port} db=${db} rate=${rateMax}/${rateWindow} =====\n`);
  child.stdout.pipe(log); child.stderr.pipe(log);

  const st = { name, pid: child.pid, port, db, run_id: runId, rate_max: Number(rateMax), rate_window_ms: Number(rateWindow), started_at: new Date().toISOString(), jwt_secret: jwtSecret, sql_profile_out: args['sql-profile-out'] ? path.resolve(args['sql-profile-out']) : null, cpu_prof_dir: args['cpu-prof-dir'] ? path.resolve(args['cpu-prof-dir']) : null, log: logFile, cmd: `node ${nodeArgs.join(' ')} index.js (cwd=${API_DIR})` };
  fs.writeFileSync(stateFile, JSON.stringify(st, null, 1));

  // 等健康检查
  const deadline = Date.now() + 60000;
  let ok = false, lastErr = null;
  while (Date.now() < deadline) {
    if (!alive(child.pid)) { lastErr = 'child exited early — see log'; break; }
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) { ok = true; break; }
    } catch (e) { lastErr = e.message; }
    await new Promise(r2 => setTimeout(r2, 500));
  }
  if (!ok) {
    console.error(`[start-perf-api] instance failed to become healthy: ${lastErr}`);
    console.error(`[start-perf-api] log tail:`);
    try { console.error(fs.readFileSync(logFile, 'utf8').split('\n').slice(-25).join('\n')); } catch { /* */ }
    try { spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* */ }
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, pid: child.pid, port, db, run_id: runId, rate_max: Number(rateMax), rate_window_ms: Number(rateWindow), state_file: stateFile, log: logFile }));
  // 保持父进程存活（Ctrl+C/被杀时尝试优雅停子进程）
  const shutdownChild = async () => {
    try { await fetch(`http://127.0.0.1:${port}/__test/shutdown`, { signal: AbortSignal.timeout(2000) }); } catch { /* */ }
  };
  process.on('SIGINT', async () => { await shutdownChild(); process.exit(0); });
  setInterval(() => { if (!alive(child.pid)) process.exit(0); }, 3000).unref();
  // 常驻
  setInterval(() => {}, 3600000);
}

if (args.stop) stopMode().catch(e => { console.error(e); process.exit(1); });
else startMode().catch(e => { console.error(e); process.exit(1); });
