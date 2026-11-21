// Start one service only after an explicit profile/port/database check.
// Test mode is opt-in; production/default mode never writes fixture markers or forces NODE_ENV=test.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const ports = require('../config/ports.json');
const args = process.argv.slice(2);
const role = args[0];
function option(name) { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; }
function fail(message) { throw new Error(message); }

async function main() {
  const assigned = new Set();
  for (const [name, group] of Object.entries(ports)) {
    for (const service of ['api', 'h5', 'admin']) {
      const value = group[service];
      if (!Number.isInteger(value) || value < 1024 || value > 65535 || assigned.has(value)) {
        fail(`Invalid or duplicated port in config/ports.json: ${name}/${service}`);
      }
      assigned.add(value);
    }
  }
  const profile = option('--profile') || 'dev';
  const testMode = args.includes('--test');
  if (!ports[profile] || !['api', 'h5', 'admin'].includes(role)) {
    fail('Usage: node scripts/start-service.cjs api|h5|admin --profile PROFILE [--db ABSOLUTE_PATH] [--test] [--preview]');
  }
  const group = ports[profile], port = group[role];
  let database = option('--db');
  if (role === 'api' && profile !== 'dev' && !database) {
    fail('Non-dev API requires --db ABSOLUTE_PATH to an existing isolated database.');
  }
  if (database) {
    if (!path.isAbsolute(database) || !fs.existsSync(database)) fail('--db must name an existing absolute path.');
    database = fs.realpathSync(database);
    const master = fs.realpathSync(path.join(root, 'database/v6max.db'));
    const candidateStat = fs.statSync(database), masterStat = fs.statSync(master);
    if (database.toLowerCase() === master.toLowerCase() || (candidateStat.dev === masterStat.dev && candidateStat.ino === masterStat.ino)) {
      fail('Isolated profiles cannot use the master database or its links.');
    }
  }
  if (testMode && !database) fail('--test requires an explicit isolated --db; fixture mode never falls back to the active database.');
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', e => reject(new Error(`Port ${port} for ${profile}/${role} unavailable (${e.code}). Check its owner; do not kill it or auto-increment.`)));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
  const env = {
    ...process.env,
    V6_PROFILE: profile,
    PORT: String(port),
    API_PROXY_TARGET: `http://127.0.0.1:${group.api}`,
    VITE_API_BASE_URL: '/api',
    VITE_ADMIN_API_BASE_URL: '/admin',
    CORS_ORIGIN: [`http://localhost:${group.h5}`, `http://127.0.0.1:${group.h5}`, `http://localhost:${group.admin}`, `http://127.0.0.1:${group.admin}`].join(','),
  };
  if (database) env.DB_PATH = database;
  // RUN_ID must be supplied by the caller for an isolated run. Do not read the old package pointer here.
  if (!env.RUN_ID && testMode) fail('--test requires RUN_ID for this run.');
  if (testMode) {
    env.HOST = '127.0.0.1';
    env.V6_ISOLATED_TEST = '1';
    env.NODE_ENV = 'test';
    env.JWT_SECRET = process.env.JWT_SECRET || require('node:crypto').randomBytes(32).toString('hex');
    env.CALLBACK_SECRET = process.env.CALLBACK_SECRET || 'r15-isolated-test-secret';
    env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'r15-isolated-internal-key';
    env.FIXTURE_PROBE_SECRET = process.env.FIXTURE_PROBE_SECRET || 'r15-isolated-test-secret';
    if (database && env.RUN_ID) {
      const Database = require(path.join(root, 'src/api/node_modules/better-sqlite3'));
      const db = new Database(database);
      db.exec(`CREATE TABLE IF NOT EXISTS r13_fixture_identity (run_id TEXT PRIMARY KEY, marker TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
      if (!db.prepare('SELECT marker FROM r13_fixture_identity WHERE run_id=?').get(env.RUN_ID)) {
        const marker = require('crypto').randomUUID();
        db.prepare('INSERT INTO r13_fixture_identity (run_id, marker) VALUES (?, ?)').run(env.RUN_ID, marker);
      }
      db.close();
    }
  } else {
    env.NODE_ENV = 'production';
    delete env.V6_ISOLATED_TEST;
    delete env.FIXTURE_PROBE_SECRET;
  }
  const cwd = path.join(root, 'src', role);
  const command = role === 'api'
    ? [path.join(cwd, 'index.js')]
    : [path.join(cwd, 'node_modules/vite/bin/vite.js'), ...(args.includes('--preview') ? ['preview'] : []), '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  console.log(JSON.stringify({ profile, role, port, mode: testMode ? 'test' : 'production', database: database || null, run_id: env.RUN_ID || null }));
  const child = spawn(process.execPath, command, { cwd, env, stdio: 'inherit', windowsHide: true });
  child.once('error', e => { console.error(e.message); process.exitCode = 1; });
  child.once('exit', code => { process.exitCode = code ?? 1; });
  process.once('SIGINT', () => child.kill('SIGINT'));
  process.once('SIGTERM', () => child.kill('SIGTERM'));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
