#!/usr/bin/env node
// R18 deployment verification for one explicitly registered run.
// Inputs must come from this run's evidence directory. It never kills by port.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('crypto');
const { spawn, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const evidence = path.resolve(process.argv[2] || '');
if (!evidence) throw new Error('Usage: r18-verify-deployment.cjs EVIDENCE_DIR');
const bootstrap = JSON.parse(fs.readFileSync(path.join(evidence, 'bootstrap.json'), 'utf8'));
const states = JSON.parse(fs.readFileSync(path.join(evidence, 'process-states.json'), 'utf8'));
const { run_id: RUN_ID, profile: PROFILE, ports: PORTS, destination: RUNTIME_DB } = bootstrap;
const results = [];
function record(name, passed, detail) {
  results.push({ name, status: passed ? 'PASS' : 'FAIL', detail });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`);
}
function hash(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
async function health(port) {
  return new Promise(resolve => {
    const req = http.get({ hostname: '127.0.0.1', port, path: port === PORTS.api ? '/health' : '/', timeout: 3000 }, res => {
      res.resume(); resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
function assertOwnedState(role) {
  const state = states[role];
  if (!state || state.run_id !== RUN_ID || state.port !== PORTS[role]) throw new Error(`${role} state does not match this run`);
  if (state.role !== role || !Number.isInteger(state.pid) || state.pid <= 0) throw new Error(`Invalid ${role} state`);
  if (role === 'api' && (!state.db_path || fs.realpathSync(state.db_path) !== fs.realpathSync(RUNTIME_DB))) throw new Error('API DB identity does not match bootstrap');
  let command;
  try { command = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId=${state.pid}" | Select-Object -ExpandProperty CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim(); }
  catch { throw new Error(`Owned PID ${state.pid} is not running`); }
  if (state.command_sha256 !== crypto.createHash('sha256').update(command).digest('hex')) throw new Error(`Owned PID ${state.pid} command line changed`);
  // Match on the relative src/<role> segment so Chinese path encoding in Win32_CommandLine does not break ownership checks.
  // Win32_CommandLine may contain doubled backslashes (e.g. src\\\\h5) or single backslashes (src\\h5).
  const roleSegment1 = `src\\\\${role}`;
  const roleSegment2 = `src\\${role}`;
  if (!command.includes(roleSegment1) && !command.includes(roleSegment2) && !command.includes(`src/${role}`)) throw new Error(`Owned PID ${state.pid} is not the ${role} service`);
  return state;
}
function backupDatabase() {
  const dir = path.join(evidence, 'backup');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `runtime-backup-${Date.now()}.db`);
  const Database = require(path.join(root, 'src/api/node_modules/better-sqlite3'));
  const src = new Database(RUNTIME_DB, { readonly: true });
  src.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  src.close();
  const dst = new Database(target, { readonly: true });
  const integrity = dst.pragma('integrity_check');
  const tables = dst.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
  dst.close();
  const ok = integrity[0].integrity_check === 'ok' && tables > 0;
  record('SQLite consistency backup', ok, `${target} tables=${tables} integrity=${integrity[0].integrity_check}`);
  return ok ? target : null;
}
function restoreToFreshDatabase(backupPath) {
  const target = path.join(evidence, `restore-target-${Date.now()}.db`);
  const Database = require(path.join(root, 'src/api/node_modules/better-sqlite3'));
  const src = new Database(backupPath, { readonly: true });
  src.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  src.close();
  const dst = new Database(target, { readonly: true });
  const integrity = dst.pragma('integrity_check');
  const tables = dst.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
  const members = dst.prepare('SELECT COUNT(*) c FROM member').get().c;
  dst.close();
  const ok = integrity[0].integrity_check === 'ok' && tables > 0 && members > 0;
  record('Restore into a fresh isolated database', ok, `${target} tables=${tables} members=${members}`);
  return ok ? target : null;
}
function verifyProductionArtifacts() {
  const files = ['src/api/index.js', 'src/h5/dist/index.html', 'src/admin/dist/index.html', 'scripts/start-service.cjs'];
  const ok = files.every(f => fs.existsSync(path.join(root, f)));
  record('Production build artifacts exist', ok, files.join(', '));
  const statesOk = Object.fromEntries(Object.entries(states).map(([role, state]) => [role, assertOwnedState(role)]));
  record('Owned process identity verified', true, JSON.stringify(Object.fromEntries(Object.entries(statesOk).map(([r, s]) => [r, { pid: s.pid, port: s.port }]))));
}
async function main() {
  if (process.env.NODE_ENV !== 'production') throw new Error('Deployment verification requires NODE_ENV=production');
  if (!fs.existsSync(RUNTIME_DB)) throw new Error('Bootstrap destination missing');
  verifyProductionArtifacts();
  for (const role of ['api', 'h5', 'admin']) record(`${role} health`, await health(PORTS[role]), `127.0.0.1:${PORTS[role]}`);
  const backup = backupDatabase();
  if (!backup) throw new Error('Backup failed');
  const restoreTarget = restoreToFreshDatabase(backup);
  if (!restoreTarget) throw new Error('Restore failed');
  const report = { run_id: RUN_ID, profile: PROFILE, timestamp: new Date().toISOString(), results, runtime_db: RUNTIME_DB, backup, restore_target: restoreTarget, ports: PORTS };
  fs.writeFileSync(path.join(evidence, 'r18-deployment.json'), JSON.stringify(report, null, 2) + '\n');
  const failed = results.filter(r => r.status === 'FAIL').length;
  console.log(`\n${results.length - failed} PASS, ${failed} FAIL`);
  if (failed) process.exit(1);
}
main().catch(e => { console.error(e.message); process.exit(1); });
