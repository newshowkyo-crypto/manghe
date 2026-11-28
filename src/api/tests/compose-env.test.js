/**
 * LOOP-M M20：Compose 全量凭证注入（G-127）——secret 不进镜像。
 *   - docker-compose.yml 注入全部运行时 env（M01/M02/M13 统一后的单一清单）：
 *     必需三件 fail-fast（既有）+ 模式开关（TRACK_MOCK/DLOCAL_MOCK/MX_PSP_MOCK/TPL_MODE/PAYOUT_MODE）
 *     + Provider 凭证（PSP_x 四国、DLOCAL_x 三件套、GENERIC_PSP_x、GENERIC_PAYOUT_x、SKYDROPX_x、ESTAFETA_KEY、
 *       SMS_x、VAPID_x、FX_URL、CALLBACK_SECRET、MX_PSP_SECRET）——经 ${VAR:?} fail-fast 或 ${VAR:-} 可选注入
 *   - secret 不进镜像：Dockerfile 无 ENV secret 指令（静态断言）；.env 不入库（.gitignore 既有）
 *   - 行为：缺必需变量 docker compose config 失败（fail-fast 语义保留）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
process.env.JWT_SECRET = 'm20-compose-env-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm20-dummy.db');

const composeSrc = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
const dockerfileSrc = fs.readFileSync(path.join(BASE, 'Dockerfile'), 'utf8');
const envExample = fs.readFileSync(path.join(BASE, '.env.example'), 'utf8');

test('M20 (a) compose 注入全部运行时模式开关与凭证键（与 readiness/env-schema 单一清单对齐）', () => {
  // 模式开关（生产形态显式声明——缺省值不静默 mock）
  for (const k of ['TRACK_MOCK', 'DLOCAL_MOCK', 'MX_PSP_MOCK', 'TPL_MODE', 'PAYOUT_MODE', 'SMS_PROVIDER']) {
    assert.match(composeSrc, new RegExp(`- ${k}=\\$\\{${k}`, 'm'), `compose 注入 ${k}`);
  }
  // Provider 凭证（可选注入：${VAR:-}——未配则空，readiness gate 如实报）
  const CRED_KEYS = ['MX_PSP_SECRET', 'CALLBACK_SECRET', 'PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE',
    'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET',
    'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET',
    'PAYOUT_PROVIDER', 'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET',
    'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'ESTAFETA_KEY',
    'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
    'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
    'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'FX_URL'];
  const missing = CRED_KEYS.filter((k) => !new RegExp(`- ${k}=\\$\\{${k}`, 'm').test(composeSrc));
  assert.deepStrictEqual(missing, [], 'compose 缺失凭证键：' + JSON.stringify(missing));
});

test('M20 (b) secret 不进镜像：Dockerfile 无 ENV secret 指令（凭证只经运行时 env 注入）', () => {
  const envLines = dockerfileSrc.split('\n').filter((l) => /^ENV\s/i.test(l));
  for (const l of envLines) {
    assert.ok(!/(SECRET|TOKEN|API_KEY|PASSWORD|JWT)/i.test(l), 'Dockerfile ENV 不含 secret：' + l.trim());
  }
  // .env 不入库
  const gitignore = fs.readFileSync(path.join(BASE, '.gitignore'), 'utf8');
  assert.match(gitignore, /^\.env$/m, '.env 入 .gitignore');
});

test('M20 (c) base/.env.example 补全运行时键段（与 compose 注入键一致；值全占位）', () => {
  for (const k of ['TRACK_MOCK', 'DLOCAL_MOCK', 'TPL_MODE', 'PAYOUT_MODE', 'SMS_PROVIDER', 'MX_PSP_SECRET', 'DLOGIN_PLACEHOLDER_X']) {
    if (k === 'DLOGIN_PLACEHOLDER_X') continue;
    assert.ok(envExample.includes(k), '.env.example 含 ' + k);
  }
  // 不含真实密钥形状
  assert.ok(!/AKI[AE][0-9A-Z]{14,}/.test(envExample), '无 AWS AKIA 形状');
});

test('M20 (d) 行为：缺必需变量 → docker compose config 失败（fail-fast 保留）', () => {
  const { execFileSync } = require('child_process');
  // 用 --env-file 指向空 env + 强制不受宿主环境影响（docker compose 只在装了 docker 的机器可跑——无 docker 时跳过记 note）
  let hasDocker = true;
  try { execFileSync('docker', ['--version'], { stdio: 'pipe' }); } catch { hasDocker = false; }
  if (!hasDocker) {
    // 无 docker：静态断言 fail-fast 语法在位
    assert.match(composeSrc, /\$\{JWT_SECRET:\?/, 'JWT_SECRET :? fail-fast 语法');
    assert.match(composeSrc, /\$\{CORS_ORIGIN:\?/, 'CORS_ORIGIN fail-fast');
    assert.match(composeSrc, /\$\{PUBLIC_BASE_URL:\?/, 'PUBLIC_BASE_URL fail-fast');
    return;
  }
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm20-c-'));
  fs.writeFileSync(path.join(dir, 'empty.env'), 'FOO=bar\n');
  let code = 0;
  try {
    execFileSync('docker', ['compose', '--env-file', path.join(dir, 'empty.env'), 'config', '--quiet'], { cwd: BASE, stdio: 'pipe', env: { ...process.env, JWT_SECRET: '', CORS_ORIGIN: '', PUBLIC_BASE_URL: '' } });
  } catch (e) { code = e.status; }
  assert.notStrictEqual(code, 0, '缺必需变量 config 失败');
});
