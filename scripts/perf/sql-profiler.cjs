/**
 * sql-profiler.cjs — better-sqlite3 SQL 计时剖析器（预加载 + 报告 + EXPLAIN QUERY PLAN）
 *
 * 用法：
 *  1) 预加载（被测实例）：
 *     SQL_PROFILE_OUT=<out.json> node -r ./scripts/perf/sql-profiler.cjs index.js
 *     （配合 scripts/perf/start-perf-api.mjs --sql-profile-out <out.json>）
 *     每 2 秒把聚合结果 flush 到 SQL_PROFILE_OUT（进程 process.exit 退出前尽量保住最近数据）。
 *  2) 报告：
 *     node scripts/perf/sql-profiler.cjs report --in <out.json> [--top 25] [--out <report.json>]
 *  3) 只读 EXPLAIN QUERY PLAN（不建任何索引）：
 *     node scripts/perf/sql-profiler.cjs explain --db <db副本> --in <out.json> [--top 8]
 *
 * 零新增依赖：better-sqlite3 从 src/api/node_modules 解析。
 */
'use strict';

const IS_CLI = process.argv[1] && require.resolve && pathMatchesCli();

function pathMatchesCli() {
  // CLI 调用：node .../sql-profiler.cjs report|explain|...
  return process.argv.length >= 3 && ['report', 'explain'].includes(process.argv[2]);
}

/* --------------------------- 预加载剖析 --------------------------- */
// 从 src/api 的依赖上下文 require（与被测服务同一模块实例，原型补丁才生效）
function apiRequire(id) {
  const { createRequire } = require('module');
  const req = createRequire(require('path').resolve(__dirname, '..', '..', 'src', 'api', 'package.json'));
  return req(id);
}

function installProfiler() {
  const Database = apiRequire('better-sqlite3');
  const outPath = process.env.SQL_PROFILE_OUT || '';
  const stats = new Map(); // sql -> {count, total_ns, max_ns, errors}

  function norm(sql) {
    return String(sql).replace(/\s+/g, ' ').trim().slice(0, 240);
  }
  function record(sql, ns, failed) {
    const k = norm(sql);
    let s = stats.get(k);
    if (!s) { s = { count: 0, total_ns: 0, max_ns: 0, errors: 0 }; stats.set(k, s); }
    s.count++; s.total_ns += ns;
    if (ns > s.max_ns) s.max_ns = ns;
    if (failed) s.errors++;
  }

  const origPrepare = Database.prototype.prepare;
  Database.prototype.prepare = function (...args) {
    const stmt = origPrepare.apply(this, args);
    const sql = args[0];
    try {
      const origAll = stmt.all, origGet = stmt.get, origRun = stmt.run;
      const wrap = (kind, fn) => function (...a) {
        const t0 = process.hrtime.bigint();
        let failed = false;
        try { return fn.apply(this, a); }
        catch (e) { failed = true; throw e; }
        finally {
          const ns = Number(process.hrtime.bigint() - t0);
          record(sql, ns, failed);
        }
      };
      stmt.all = wrap('all', origAll);
      stmt.get = wrap('get', origGet);
      stmt.run = wrap('run', origRun);
    } catch { /* 包装失败按原样 */ }
    return stmt;
  };

  const origExec = Database.prototype.exec;
  Database.prototype.exec = function (sql) {
    const t0 = process.hrtime.bigint();
    try { return origExec.call(this, sql); }
    finally { record('EXEC ' + sql, Number(process.hrtime.bigint() - t0)); }
  };

  function flush() {
    if (!outPath) return;
    try {
      const rows = [...stats.entries()].map(([sql, s]) => ({
        sql, count: s.count,
        total_ms: +(s.total_ns / 1e6).toFixed(3),
        avg_ms: s.count ? +(s.total_ns / s.count / 1e6).toFixed(4) : 0,
        max_ms: +(s.max_ns / 1e6).toFixed(3),
        errors: s.errors,
      })).sort((a, b) => b.total_ms - a.total_ms);
      require('fs').writeFileSync(outPath, JSON.stringify({ flushed_at: new Date().toISOString(), pid: process.pid, statements: rows }, null, 1));
    } catch { /* flush 失败不干扰服务 */ }
  }
  const timer = setInterval(flush, 2000);
  timer.unref();
  process.on('beforeExit', flush);
}

/* --------------------------- CLI --------------------------- */
function cliReport() {
  const argv = process.argv.slice(3);
  const getArg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  const inFile = getArg('in');
  const top = Number(getArg('top', 25));
  const outFile = getArg('out');
  const j = JSON.parse(require('fs').readFileSync(inFile, 'utf8'));
  const rows = j.statements.slice().sort((a, b) => b.total_ms - a.total_ms).slice(0, top);
  const byCount = j.statements.slice().sort((a, b) => b.count - a.count).slice(0, top);
  const totalMs = j.statements.reduce((a, s) => a + s.total_ms, 0);
  const report = {
    flushed_at: j.flushed_at,
    total_sql_ms: +totalMs.toFixed(1),
    distinct_statements: j.statements.length,
    top_by_total_ms: rows,
    top_by_count: byCount,
  };
  if (outFile) require('fs').writeFileSync(outFile, JSON.stringify(report, null, 1));
  console.log('== Top by total_ms ==');
  for (const r of rows) console.log(`total=${r.total_ms}ms n=${r.count} avg=${r.avg_ms}ms max=${r.max_ms}ms  ${r.sql}`);
  console.log('\n== Top by count ==');
  for (const r of byCount) console.log(`n=${r.count} total=${r.total_ms}ms avg=${r.avg_ms}ms  ${r.sql}`);
}

function cliExplain() {
  const argv = process.argv.slice(3);
  const getArg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  const dbFile = getArg('db');
  const inFile = getArg('in');
  const top = Number(getArg('top', 8));
  const Database = apiRequire('better-sqlite3');
  const j = JSON.parse(require('fs').readFileSync(inFile, 'utf8'));
  const rows = j.statements
    .filter(s => !s.sql.startsWith('EXEC') && !s.sql.startsWith('__ERR__'))
    .sort((a, b) => b.total_ms - a.total_ms).slice(0, top);
  const db = new Database(dbFile, { readonly: true });
  const out = [];
  for (const r of rows) {
    const qCount = (r.sql.match(/\?/g) || []).length;
    const binds = Array(qCount).fill(null);
    let plan;
    try {
      plan = db.prepare('EXPLAIN QUERY PLAN ' + r.sql).all(...binds);
    } catch (e) {
      plan = [{ error: e.message }];
    }
    out.push({ sql: r.sql, count: r.count, total_ms: r.total_ms, avg_ms: r.avg_ms, plan });
    console.log('\nSQL: ' + r.sql);
    console.log(`  n=${r.count} total=${r.total_ms}ms avg=${r.avg_ms}ms`);
    for (const p of plan) console.log('  PLAN: ' + JSON.stringify(p.detail !== undefined ? p.detail : p));
  }
  db.close();
  const outFile = getArg('out');
  if (outFile) require('fs').writeFileSync(outFile, JSON.stringify({ explain: out }, null, 1));
}

if (IS_CLI) {
  if (process.argv[2] === 'report') cliReport();
  else if (process.argv[2] === 'explain') cliExplain();
} else {
  installProfiler();
}
