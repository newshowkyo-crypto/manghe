#!/usr/bin/env node
// N53（执行书 §7）：一次跑完全部回归并输出各项数字与判定；基线唯一来源。
// G-90：不带 MX_DB_PATH 即报错退出（它会启动连库的 e2e/接线/测试）；环境变量原样传给子命令。
// 输出格式：
//   [regression-all] i/N <项名> $ <命令>
//   [regression-all] ✔|✘ i/N <项名> exit=<码> <通过数>
//   [regression-all] 结果: 通过 K/N（不过的项名列在后面）
//   [regression-all] JSON {...}
// 汇总默认写入系统临时目录，可用 REGRESSION_OUT 指定归档路径。

const path = require('path');

// G-90：不带 MX_DB_PATH 即拒绝——但仅在直接运行时退出（tests/ 会 require 本文件取 judge/summarize）。
// L01：退出码 90（与 lib/db.js / db-tripwire / require-db-path 的「未带库路径」约定一致）
function requireDbPath() {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-90——本脚本会启动连库的回归项，不设默认库路径）');
    process.exit(90);
  }
}

const fs = require('fs');
const { execSync, execFileSync, spawn } = require('child_process');

const REPO = path.resolve(__dirname, '../../../..');
const API = path.join(REPO, 'base/src/api');
// R04：证据落点默认系统 temp（测试运行不污染 docs 工作区——LOOP-R 收口时按需归档）；
// 显式 REGRESSION_OUT 覆盖（FINAL 收口证据链仍可指到 docs 仓）。
const OUT_FILE = process.env.REGRESSION_OUT || path.join(require('os').tmpdir(), `regression-all-${Date.now()}.txt`);

/** 单项判定（可测）：由项号 + 退出码 + 输出判通过 */
function judge(no, code, out) {
  const s = String(out || '');
  switch (no) {
    case 1: {
      // L80：兼容两种 reporter——TAP（# pass/# fail）与 spec（ℹ pass/ℹ fail，pipe 下 node --test 默认）
      // R10：兼容分片 runner 的 [shards] JSON 汇总行（"totals":{"pass":N,"fail":M,...}）
      const p = s.match(/# pass (\d+)/) || s.match(/ℹ pass (\d+)/) || s.match(/"totals":\{"pass":(\d+)/);
      const f = s.match(/# fail (\d+)/) || s.match(/ℹ fail (\d+)/) || s.match(/"fail":(\d+)/);
      const passN = p ? Number(p[1]) : null;
      const failN = f ? Number(f[1]) : null;
      const ok = code === 0 && (failN === 0 || (failN === null && /# fail 0/.test(s)));
      return { pass: ok, passCount: `pass=${passN !== null ? passN : '?'} fail=${failN !== null ? failN : '?'}` };
    }
    case 2: { const m = s.match(/\[e2e\] 结果: (\d+)\/(\d+) PASS/); return { pass: code === 0 && !!m && m[1] === m[2], passCount: m ? `${m[1]}/${m[2]}` : 'N/A' }; }
    case 3: { const m = s.match(/\[wiring\] 结果: (\d+)\/(\d+) PASS/); return { pass: code === 0 && !!m && m[1] === m[2], passCount: m ? `${m[1]}/${m[2]}` : 'N/A' }; }
    case 4: case 5: return { pass: code === 0, passCount: code === 0 ? 'OK' : String(s.split('\n').filter(Boolean).pop() || '').slice(0, 80) };
    case 6: { const lines = s.trim().split('\n'); return { pass: code === 0 && lines[lines.length - 1].startsWith('[scan-keys] OK'), passCount: code === 0 && lines[lines.length - 1].startsWith('[scan-keys] OK') ? 'OK' : String(lines[lines.length - 1] || '').slice(0, 80) }; }
    case 7: return { pass: code === 0 && s.includes('个 SFC 全部通过'), passCount: code === 0 ? 'OK' : String(s.split('\n').filter(Boolean).pop() || '').slice(0, 80) };
    case 8: return { pass: code === 0 && s.includes('0 可疑引用'), passCount: code === 0 ? 'OK' : String(s.split('\n').filter(Boolean).pop() || '').slice(0, 80) };
    case 9: case 10: case 11: case 12: {
      // U41 新增项：exit 0 即过（命令自含 OK 自检）
      return { pass: code === 0, passCount: code === 0 ? 'OK' : String(s.trim().split('\n').filter(Boolean).pop() || '').slice(0, 60) };
    }
    default: return { pass: false, passCount: '?' };
  }
}

/** 汇总（可测）：传入各项结果，返回退出码与 JSON 对象 */
function summarize(items, { npmTestOut = '' } = {}) {
  const failed = items.filter((i) => !i.pass).map((i) => i.name);
  const pass1 = items.find((i) => i.name === '全量测试');
  // R10：数字提取兼容分片 runner 的 [shards] totals JSON（TAP/spec 形态保持）
  const pm = String(npmTestOut).match(/# pass (\d+)/) || String(npmTestOut).match(/ℹ pass (\d+)/) || String(npmTestOut).match(/"totals":\{"pass":(\d+)/);
  const sm = String(npmTestOut).match(/# skipped (\d+)/) || String(npmTestOut).match(/ℹ skipped (\d+)/) || String(npmTestOut).match(/"skipped":(\d+)/);
  const e2e = items.find((i) => i.name === 'e2e');
  const wiring = items.find((i) => i.name === '接线检查');
  const json = {
    npm_test: pass1 && pass1.pass ? `pass=${pm ? pm[1] : '?'}/fail=0` : (pass1 ? `fail (${pass1.passCount})` : 'not run'),
    tests_total: pm ? Number(pm[1]) : (pass1 && !pass1.pass ? 0 : null),
    tests_skipped: sm ? Number(sm[1]) : 0,
    e2e: e2e ? (e2e.pass ? e2e.passCount : `fail (${e2e.passCount})`) : 'not run',
    wiring: wiring ? (wiring.pass ? wiring.passCount : `fail (${wiring.passCount})`) : 'not run',
    h5_build: (items.find((i) => i.name === 'H5 构建') || { pass: false }).pass ? '0 errors' : 'fail',
    admin_build: (items.find((i) => i.name === '后台构建') || { pass: false }).pass ? '0 errors' : 'fail',
    new_failures: failed,
    scan_keys: (items.find((i) => i.name === '缺键扫描') || { pass: false }).pass ? 'OK' : 'fail',
    h5_undef: (items.find((i) => i.name === 'SFC 未定义引用') || { pass: false }).pass ? 'OK' : 'fail',
    h5_ref: (items.find((i) => i.name === '引用检查') || { pass: false }).pass ? 'OK' : 'fail',
  };
  return { exitCode: failed.length ? 1 : 0, json };
}

const ITEMS = [
  // R08/R10 接线：全量项走分片 runner（每文件独立子进程·唯一 temp MX_DB_PATH·显式 timeout）——
  // npm test 直跑形态 299 文件共享单一 MX_DB_PATH，写库测试顺序互踩必然不稳（FINAL 轮实测 85 fail vs 分片 0 fail）。
  // 分片自带汇总与退出码语义（fail>0 → exit 1），judge(1) 对 TAP 的 pass/fail 解析兼容其 stdout 尾行。
  { name: '全量测试', cmd: 'node scripts/run-tests-shards.cjs', cwd: API },
  { name: 'e2e', cmd: 'node scripts/e2e-smoke.js', cwd: API },
  { name: '接线检查', cmd: 'node scripts/wiring-check.js', cwd: API },
  { name: 'H5 构建', cmd: 'npm run build', cwd: path.join(REPO, 'base/src/h5') },
  { name: '后台构建', cmd: 'npm run build', cwd: path.join(REPO, 'base/src/admin') },
  { name: '缺键扫描', cmd: 'node scripts/scan-missing-keys.js', cwd: API },
  { name: 'SFC 未定义引用', cmd: 'node scripts/h5-undef-check.js', cwd: API },
  { name: '引用检查', cmd: 'node scripts/h5-ref-check.js', cwd: API },
  // LOOP-U U41：中文扫描/locale parity/素材 manifest/catalog readiness/currency matrix 纳入回归链
  { name: '后台中文扫描', cmd: 'node --test tests/admin-zh-scan.test.js', cwd: API, u: true },
  { name: 'locale parity', cmd: 'node scripts/loop-u/locale-parity.js', cwd: API, u: true },
  { name: '素材 manifest', cmd: 'node scripts/loop-u/asset-manifest.js', cwd: API },
  { name: 'currency 契约', cmd: 'node --test tests/region-currency.test.js', cwd: API, u: true },
];

function stopItem(child) {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') {
      // 必须在 shell 还活着时终止整棵树，Windows 无法从已退出的 PID 找回后代。
      execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000, windowsHide: true });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch (error) {
    child.kill('SIGKILL');
    return error.message;
  }
}

function runItem(item, env = process.env) {
  const timeoutMs = Number(process.env.REGRESSION_ITEM_TIMEOUT_MS) || 40 * 60 * 1000;
  const maxBytes = 64 * 1024 * 1024;
  return new Promise((resolve) => {
    const child = spawn(item.cmd, {
      cwd: item.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
      shell: true,
      detached: process.platform !== 'win32',
      windowsHide: true,
    });
    const chunks = [];
    let bytes = 0;
    let failure = '';
    function abort(reason) {
      if (failure) return;
      failure = reason;
      const cleanupError = stopItem(child);
      if (cleanupError) failure += `\n[regression-all] 进程树清理失败: ${cleanupError}`;
      child.stdout.destroy();
      child.stderr.destroy();
    }
    const timer = setTimeout(() => abort(`项超时（${timeoutMs}ms），已尝试强制终止进程树`), timeoutMs);
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > maxBytes) abort('输出超过 64 MiB，已尝试强制终止进程树');
        else if (!failure) chunks.push(chunk);
      });
    }
    child.once('error', (error) => { failure = error.message; });
    child.once('close', (code) => {
      clearTimeout(timer);
      const out = Buffer.concat(chunks).toString('utf8');
      resolve({ code: failure ? 1 : (code ?? 1), out: failure ? `${out}\n[regression-all] ${failure}` : out });
    });
  });
}

function preflightE2eBlocked() {
  const reasons = [];
  // 3000/5173 端口占用检查（不结束任何进程）
  try {
    // N09：netstat 只在 Windows 有意义；POSIX 用 ss -ltn。平台分派，不写死单一 shell
    let netstat = '';
    if (process.platform === 'win32') netstat = execSync('netstat -ano', { encoding: 'utf8' });
    else netstat = execSync('ss -ltn 2>/dev/null || netstat -an 2>/dev/null || true', { encoding: 'utf8', shell: '/bin/sh' });
    for (const port of [3000, 5173]) {
      const busy = netstat.split('\n').some((l) => l.includes(':' + port) && /LISTENING/i.test(l));
      if (busy) reasons.push(`端口 ${port} 已有监听`);
    }
  } catch { /* netstat 失败不阻塞 */ }
  // fixtures 残留
  const fx = path.join(API, 'tests/fixtures');
  try {
    for (const f of fs.readdirSync(fx)) if (f.startsWith('task-idem-')) reasons.push('fixtures 残留: ' + f);
  } catch { /* 无目录 */ }
  return reasons;
}

async function main() {
  requireDbPath();
  const lines = [];
  const emit = (s) => { lines.push(s); console.log(s); };
  const t0 = Date.now();
  emit(`[regression-all] 开始 ${new Date().toISOString()}（MX_DB_PATH=${process.env.MX_DB_PATH}）`);
  // e2e/接线前置检查
  const blocked = preflightE2eBlocked();
  const results = [];
  let npmTestOut = '';
  for (let i = 0; i < ITEMS.length; i++) {
    const item = ITEMS[i];
    emit(`[regression-all] ${i + 1}/${ITEMS.length} ${item.name} $ ${item.cmd}`);
    if ((i === 1 || i === 2) && blocked.length) {
      // e2e 与接线：环境不干净判不过，不结束任何进程、不删任何目录（执行书 §8 第 5–7 条）
      emit(`[regression-all] ✘ ${i + 1}/${ITEMS.length} ${item.name} exit=blocked ${blocked.join('; ')}`);
      results.push({ name: item.name, pass: false, passCount: 'blocked: ' + blocked.join('; ') });
      continue;
    }
    const { code, out } = await runItem(item);
    if (i === 0) npmTestOut = out;
    const j = judge(i + 1, code, out);
    emit(`[regression-all] ${j.pass ? '✔' : '✘'} ${i + 1}/${ITEMS.length} ${item.name} exit=${code} ${j.passCount}`);
    results.push({ name: item.name, pass: j.pass, passCount: j.passCount });
  }
  const sum = summarize(results, { npmTestOut });
  const failedNames = sum.json.new_failures;
  emit(`[regression-all] 结果: 通过 ${results.filter((r) => r.pass).length}/${ITEMS.length}` + (failedNames.length ? `（不过: ${failedNames.join(', ')}）` : ''));
  emit(`[regression-all] JSON ${JSON.stringify(sum.json)}`);
  emit(`[regression-all] 耗时 ${Math.round((Date.now() - t0) / 1000)}s`);
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, lines.join('\n') + '\n');
  process.exit(sum.exitCode);
}

if (require.main === module) main().catch((error) => {
  console.error(`[regression-all] ${error.message}`);
  process.exitCode = 1;
});
module.exports = { judge, summarize, ITEMS, preflightE2eBlocked, runItem };
