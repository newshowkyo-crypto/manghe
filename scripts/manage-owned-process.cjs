#!/usr/bin/env node
// Register, verify, or stop only a PID that this run explicitly owns.
// Modes: register <pid> <role> <run_id> <db_path> <port> | verify <state-json> | stop <state-json>
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { execFileSync } = require('node:child_process');

function fail(message, code = 1) { console.error(message); process.exit(code); }
function pidInfo(pid) {
  if (!Number.isInteger(pid) || pid <= 0) fail(`Invalid PID: ${pid}`);
  try {
    const raw = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object -ExpandProperty CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    return raw.trim();
  } catch { return null; }
}
async function portBusy(port) {
  return new Promise(resolve => {
    const socket = net.createServer();
    socket.once('error', () => resolve(true));
    socket.listen(port, '127.0.0.1', () => socket.close(() => resolve(false)));
  });
}
function listenerPid(port) {
  try {
    const raw = execFileSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const match = raw.split(/\r?\n/).find(line => line.includes(`:${port}`) && /\sLISTENING\s/.test(line));
    return match ? Number(match.match(/LISTENING\s+(\d+)/)?.[1]) : null;
  } catch { return null; }
}
async function register(pid, role, runId, dbPath, port) {
  const command = pidInfo(pid);
  if (!command) fail(`PID ${pid} is not running; refusing to register an unknown process.`);
  if (!/src[\\/](api|h5|admin)/i.test(command)) fail(`PID ${pid} is not a project service; refusing to own it.`);
  if (role === 'api' && dbPath && !fs.existsSync(dbPath)) fail(`DB ${dbPath} does not exist; refusing to register API.`);
  if (!(await portBusy(port))) fail(`Port ${port} is not listening; refusing to register an unstarted service.`);
  if (listenerPid(port) !== pid) fail(`Port ${port} is not owned by PID ${pid}; refusing to register.`);
  const state = { pid, role, run_id: runId, db_path: dbPath ? fs.realpathSync(dbPath) : null, port, command_sha256: require('crypto').createHash('sha256').update(command).digest('hex'), registered_at: new Date().toISOString() };
  console.log(JSON.stringify(state));
}
async function verify(state) {
  if (!state || !Number.isInteger(state.pid) || !state.run_id || !Number.isInteger(state.port)) fail('Invalid owned-process state.');
  const info = pidInfo(state.pid);
  if (!info) fail(`Owned PID ${state.pid} is no longer running.`);
  const hash = require('crypto').createHash('sha256').update(info).digest('hex');
  if (state.command_sha256 && hash !== state.command_sha256) fail(`Owned PID ${state.pid} command line changed; refusing action.`);
  if (!(await portBusy(state.port)) || listenerPid(state.port) !== state.pid) fail(`Owned PID ${state.pid} no longer owns port ${state.port}; refusing action.`);
  console.log(JSON.stringify({ verified: true, pid: state.pid, role: state.role, run_id: state.run_id, port: state.port }));
}
async function stop(state) {
  await verify(state);
  try { execFileSync('taskkill', ['/PID', String(state.pid)], { stdio: 'ignore', windowsHide: true }); }
  catch { fail(`Owned PID ${state.pid} did not stop gracefully; refusing force-kill.`, 2); }
  console.log(JSON.stringify({ stopped: true, pid: state.pid, run_id: state.run_id, port: state.port }));
}
(async () => {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === 'register') await register(Number(rest[0]), rest[1], rest[2], rest[3], Number(rest[4]));
  else if (mode === 'verify') await verify(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
  else if (mode === 'stop') await stop(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
  else fail('Usage: register|verify|stop');
})().catch(e => fail(e.message));
