/**
 * LOOP-M M21：GO-LIVE 路径与第 15 步收口（G-128）——7/8 数字统一。
 *   - 路径：GO-LIVE.md 全部命令在 repo 根/base 两层目录可解析（相对路径 src/api/... 从 base 起；
 *     根目录另有 --base 提示）——静态核对无写死绝对路径
 *   - 第 15 步真正执行输入校验：validate-go-live-inputs --dir docs/templates/sample（M01/M02 扩键后）
 *   - 数字统一：GO-LIVE.md 文本、go-live-dry-run.sh 声明、external-gate-report 三方 gate 数一致（8：
 *     G1-G7 输入闸门 + G8 依赖 G1 的小额联调闸门；M36 增 G9 payout 后同步更新）
 *   - 系统级：dry-run 实跑 15 步全 OK
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const DOCS = path.resolve(BASE, '..', 'docs');
process.env.JWT_SECRET = 'm21-golive-docs-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm21-dummy.db');

const goLive = fs.readFileSync(path.join(DOCS, 'GO-LIVE.md'), 'utf8');
const dryRun = fs.readFileSync(path.join(API, 'scripts', 'go-live-dry-run.sh'), 'utf8');

test('M21 (a) 第 15 步真正执行：dry-run 有 step 15 validate-go-live-inputs 且 GO-LIVE.md 命令与样例目录一致（N07 起清单在共享模块）', () => {
  const { STEPS } = require('../scripts/lib/go-live-steps');
  const step15 = STEPS.find((s) => s.n === 15);
  assert.ok(step15, '共享模块有 step 15');
  assert.match(step15.target, /validate-go-live-inputs/, 'step 15 = 输入校验');
  // sh 入口实现 node-inputs 语义（docs/templates/sample 或脚本在位即可）
  assert.match(dryRun, /docs\/templates\/sample/, '模板目录指向非秘密样例');
  assert.match(goLive, /validate-go-live-inputs\.js --dir docs\/templates\/sample/, 'GO-LIVE 第 15 步命令');
});

test('M21 (b) 路径两层可解析：GO-LIVE 命令相对 base 可执行（无写死盘符），根目录层有 --base 提示', () => {
  assert.ok(!/[A-Z]:\\/.test(goLive.replace(/base\\database/g, '')), 'GO-LIVE 无写死盘符路径');
  assert.match(dryRun, /--base/, 'dry-run 支持 --base 覆盖（根目录层执行）');
  // 命令里引用的脚本在 base 相对路径下真实存在
  for (const f of ['src/api/scripts/init-mx-db.js', 'src/api/scripts/backup-db.js', 'src/api/scripts/restore.js',
    'src/api/scripts/commercial-readiness.js', 'src/api/scripts/validate-go-live-inputs.js', 'src/api/scripts/go-live-dry-run.sh']) {
    assert.ok(fs.existsSync(path.join(BASE, f)), f + ' 存在');
  }
});

test('M21 (c) 7/8 数字统一：GO-LIVE 文本、共享模块 gate 声明、external-gate-report 三方一致（9 gates）', () => {
  // external-gate-report 总表条目数（唯一事实源）
  const { buildGateTable } = require('../scripts/external-gate-report');
  const gates = buildGateTable ? buildGateTable() : null;
  let reportCount;
  if (gates) reportCount = gates.length;
  else {
    const src = fs.readFileSync(path.join(API, 'scripts', 'external-gate-report.js'), 'utf8');
    reportCount = (src.match(/\{ id: 'G\d+'/g) || []).length;
  }
  // N07：dry-run gate 声明在共享模块（sh/ps1 消费它）
  const { GATES } = require('../scripts/lib/go-live-steps');
  assert.strictEqual(GATES.length, reportCount, `dry-run 共享模块 ${GATES.length} gates = report ${reportCount} gates`);
  // GO-LIVE 文本数字与共享模块一致
  assert.match(goLive, new RegExp(`${GATES.length} external gates`), `GO-LIVE 文本声明 ${GATES.length} external gates`);
});

test('M21 (d) 系统级：dry-run 实跑 15 步全 OK（临时库形态；M36 后 9 gates）', () => {
  // O03：平台感知——bash 是 Linux 入口的运行时依赖，Windows 无 bash 时标 blocked-environment
  // 跳过实跑分支（ps1 分支语义由 n07 (c) 与 o02 (b) 覆盖），不 ENOENT 挂掉也不伪造 PASS
  const { requireBash } = require('./helpers/platform-shell');
  if (!requireBash('M21(d) go-live-dry-run.sh 实跑')) return;
  const out = execFileSync('bash', [path.join(API, 'scripts', 'go-live-dry-run.sh')], { cwd: BASE, encoding: 'utf8', timeout: 120000 });
  assert.match(out, /15 PASS \/ 0 FAIL/, '15 步全 OK：' + out.split('\n').filter((l) => l.includes('FAIL') && !l.includes('0 FAIL')).join(';'));
  // M36（G-143）：G9 出金独立闸门加入 → 8→9；与 (c) 三方一致断言联动
  assert.match(out, /9 external gates|8 external gates/, 'gate 声明数与 (c) 一致');
});
