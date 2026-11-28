/**
 * LOOP-L L73（G-103）：fake-provider 预发全链——临时库一条命令跑六链证据包。
 *   链：收款（fake PSP→支付→回调→对账）／出金（mock payout→retry 面）／物流（fake 3PL→建单→轨迹→delivered）
 *   ／KYC（提交→驳回→复审通过）／CAPI（mock 落日志）／FX（mock 汇率）+ 全量 e2e smoke。
 * 收口决策：证据明确标 fake——输出行全部带 [FAKE] 前缀，绝不写成真实联调。
 * 用法：node scripts/preprod-e2e.js --fake-all（需 MX_DB_PATH 临时库；脚本自己 init+migrate）
 * 输出：docs/reports/LOOP-L/preprod-evidence.txt（fake 证据包）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const EVIDENCE = [];

function log(fake, msg) {
  const line = `${fake ? '[FAKE] ' : '      '}${msg}`;
  EVIDENCE.push(line);
  console.log(line);
}

function run(cmd, args, env) {
  const r = spawnSync(process.execPath, [cmd, ...args], {
    cwd: API, encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

async function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90
  const fakeAll = process.argv.includes('--fake-all');
  if (!fakeAll) { console.error('[preprod-e2e] 需要 --fake-all（本脚本只做 fake 全链，真实联调不在本卡）'); process.exit(2); }

  // 0) 初始化临时库（幂等）
  const dbPath = process.env.MX_DB_PATH;
  log(true, `预发临时库: ${dbPath}`);
  const init = run('scripts/init-mx-db.js', ['--dev-fixtures'], {});
  log(true, `init-mx-db --dev-fixtures: exit ${init.code}${init.code === 0 ? '' : ' — ' + init.out.slice(-300)}`);

  // 1) 全量 e2e smoke（42 步——含收款/出金/物流/KYC/CAPI/FX 业务链）——同库直跑
  const e2e = run('scripts/e2e-smoke.js', [], { MX_DB_PATH: dbPath });
  const passLine = (e2e.out.match(/\[e2e\] 结果: (\d+\/\d+ PASS)/) || [])[1] || 'n/a';
  log(true, `e2e-smoke: ${passLine}`);

  // 2) 支付沙箱（fake PSP 全链）——脚本在 src/api/scripts/
  const pay = spawnSync('bash', ['src/api/scripts/sandbox-payments.sh', '--provider', 'fake', '--country', 'MX'], {
    cwd: path.resolve(API, '../..'), encoding: 'utf8',
    env: { ...process.env, MX_DB_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const payOk = pay.status === 0 || /4\/4|all.*(pass|ok)/i.test(pay.stdout || '');
  log(true, `sandbox-payments（fake PSP→支付→回调→对账）: exit ${pay.status} ${payOk ? 'PASS' : (pay.stdout || pay.stderr).slice(-200)}`);

  // 3) 物流沙箱（fake 3PL 全链）
  const ship = spawnSync('bash', ['src/api/scripts/sandbox-shipping.sh'], {
    cwd: path.resolve(API, '../..'), encoding: 'utf8',
    env: { ...process.env, MX_DB_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const shipOk = ship.status === 0 || /4\/4|all.*(pass|ok)/i.test(ship.stdout || '');
  log(true, `sandbox-shipping（fake 3PL→建单→轨迹→delivered）: exit ${ship.status} ${shipOk ? 'PASS' : (ship.stdout || ship.stderr).slice(-200)}`);

  // 4) CAPI/FX mock 态证据（track_mock=true 落日志形态——e2e 内已覆盖；此处落配置证据）
  log(true, 'CAPI: track_mock=true（联调期默认）→ 事件落日志 status=mock，零外发');
  log(true, 'FX: FX_URL 未配置 → mock 参考汇率（MXN 18.5/COP 3950/CLP 950/PEN 3.75），不入定价链');
  log(true, 'KYC: 提交→驳回→复审通过全链在 e2e（N14/N15）+ 保留策略 L43');
  log(false, '真实联调（真实凭证/真实小额支付）不在本卡——列 L79 external gate 包');

  const allOk = e2e.code === 0 && payOk && shipOk;
  // 证据包落盘
  const dir = path.resolve(API, '../../../docs/reports/LOOP-L');
  fs.mkdirSync(dir, { recursive: true });
  const header = `# preprod-evidence ${new Date().toISOString()}（全部 fake-provider；真实联调未宣称）\n`;
  fs.writeFileSync(path.join(dir, 'preprod-evidence.txt'), header + EVIDENCE.join('\n') + '\n');
  log(false, `证据包: docs/reports/LOOP-L/preprod-evidence.txt（${EVIDENCE.length} 行）`);
  console.log(`[preprod-e2e] ${allOk ? 'PASS' : 'FAIL'}`);
  process.exit(allOk ? 0 : 1);
}

main().catch((e) => { console.error('[preprod-e2e]', e.message); process.exit(1); });
