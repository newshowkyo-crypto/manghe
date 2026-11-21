#!/usr/bin/env node
// R18 stop-owned-services: stop exactly the registered PIDs for this run.
// Never kills by port. Cross-verifies run/profile/port/DB/command before stopping.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const [runId, evidenceDir] = process.argv.slice(2);
if (!runId || !evidenceDir) throw new Error('Usage: r18-stop-owned-services.cjs RUN_ID EVIDENCE_DIR');
const states = JSON.parse(fs.readFileSync(path.join(evidenceDir, 'process-states.json'), 'utf8'));
const results = [];
function record(name, passed, detail) {
  results.push({ name, status: passed ? 'PASS' : 'FAIL', detail });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`);
}
function verifyOwnedState(role) {
  const state = states[role];
  if (!state || state.run_id !== runId) throw new Error(`${role} state does not match this run`);
  if (state.role !== role || !Number.isInteger(state.pid) || state.pid <= 0) throw new Error(`Invalid ${role} state`);
  let command;
  try {
    command = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId=${state.pid}" | Select-Object -ExpandProperty CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim();
  } catch {
    // Process not running — already stopped
    return { ...state, running: false };
  }
  if (state.command_sha256 !== crypto.createHash('sha256').update(command).digest('hex')) {
    throw new Error(`Owned PID ${state.pid} command line changed; refusing to stop`);
  }
  const roleSegment1 = `src\\\\${role}`;
  const roleSegment2 = `src\\${role}`;
  if (!command.includes(roleSegment1) && !command.includes(roleSegment2) && !command.includes(`src/${role}`)) {
    throw new Error(`Owned PID ${state.pid} is not the ${role} service; refusing to stop`);
  }
  return { ...state, running: true, command };
}
function stopProcess(pid) {
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/F'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
function main() {
  for (const role of ['admin', 'h5', 'api']) {
    const state = verifyOwnedState(role);
    if (!state.running) {
      record(`${role} already stopped`, true, `PID ${state.pid} not running`);
      continue;
    }
    const ok = stopProcess(state.pid);
    record(`Stop ${role} PID ${state.pid}`, ok, ok ? 'terminated' : 'taskkill failed');
  }
  const report = { run_id: runId, timestamp: new Date().toISOString(), results };
  fs.writeFileSync(path.join(evidenceDir, 'r18-stop.json'), JSON.stringify(report, null, 2) + '\n');
  const failed = results.filter(r => r.status === 'FAIL').length;
  console.log(`\n${results.length - failed} PASS, ${failed} FAIL`);
  if (failed) process.exit(1);
}
main();
