/**
 * LOOP-L L77：外部输入清单与格式校验（G-106）。
 *   ①缺项/格式错/占位值识别（env.sample 三态 ready/pending/invalid）；
 *   ②6 项后台配置样例 JSON 形状核对；③CSV 形状（估值/码池）；④法律状态与证书临期（<14 天 pending）；
 *   ⑤收口决策：不要求秘密提交到仓库/聊天——校验形状与占位符（非真值）；pending 不算失败（exit 0），invalid 才 exit 1。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l77-inputs-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l77-dummy.db');
const { validateAll, validateEnvSample } = require('../scripts/validate-go-live-inputs');

function makeSampleDir(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l77-in-'));
  const env = {
    JWT_SECRET: 'a-good-sample-secret-32chars-plus;', MX_PSP_SECRET: 'm'.repeat(40),
    CORS_ORIGIN: 'https://mx.example.com', PUBLIC_BASE_URL: 'https://mx.example.com',
    DLOCAL_LOGIN: 'login-x', DLOCAL_TRANS_KEY: 'tk-1234567890abcdef', DLOCAL_SECRET: 's'.repeat(40),
    SKYDROPX_CLIENT_ID: 'cid-12345', SKYDROPX_CLIENT_SECRET: 'cs-1234567890abcdef',
    VAPID_PUBLIC_KEY: 'B'.repeat(65), FX_URL: 'https://open.er-api.com/v6/latest/USD',
    // M02 扩键：payout/SMS/VAPID（完备样例需覆盖全清单）
    PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic',
    GENERIC_PAYOUT_BASE_URL: 'https://payout.example.com', GENERIC_PAYOUT_API_KEY: 'k'.repeat(24), GENERIC_PAYOUT_SECRET: 'g'.repeat(40),
    SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
    VAPID_PRIVATE_KEY: 'v'.repeat(43), VAPID_SUBJECT: 'mailto:ops@mx.example.com',
    ...overrides,
  };
  fs.writeFileSync(path.join(dir, 'env.sample'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'aml-config.json'), JSON.stringify({ CO: { provisional: false }, CL: { provisional: false }, PE: { provisional: false } }));
  fs.writeFileSync(path.join(dir, 'cashout-config.json'), JSON.stringify({ fee_cents: 1500, min_cents: 20000 }));
  fs.writeFileSync(path.join(dir, 'shipping-config.json'), JSON.stringify({ freight_cents: 12000, eta_days_min: 2 }));
  fs.writeFileSync(path.join(dir, 'lfpiorpi-config.json'), JSON.stringify({ uma_mxn: 108.57 }));
  fs.writeFileSync(path.join(dir, 'service-config.json'), JSON.stringify({ whatsapp: '5215512345678' }));
  fs.writeFileSync(path.join(dir, 'capi-config.json'), JSON.stringify({ track_mock: true }));
  fs.writeFileSync(path.join(dir, 'msrp-sources.csv'), 'id,msrp,fuente\n1,150.50,https://example.com/a\n2,190,nominal\n');
  fs.writeFileSync(path.join(dir, 'digital-codes.csv'), 'goods_id,vendor,code\n501,ACME,REAL-AAAA-0001\n');
  fs.writeFileSync(path.join(dir, 'legal-status.json'), JSON.stringify({ legal_status: 'approved' }));
  fs.writeFileSync(path.join(dir, 'domain-cert.txt'), 'domain: mx.example.com\nexpiry: 2027-06-01\n');
  return dir;
}

test('L77 (a) 完备样例：全部 ready（19 项清单）', () => {
  const dir = makeSampleDir();
  const items = validateAll(dir);
  const notReady = items.filter((i) => i.state !== 'ready');
  assert.deepStrictEqual(notReady, [], '未 ready：' + JSON.stringify(notReady));
  assert.ok(items.length >= 19, '清单规模：' + items.length);
});

test('L77 (b) 缺项/占位值/格式错三态识别', () => {
  const dir = makeSampleDir({ DLOCAL_SECRET: 'CHANGE_ME', FX_URL: '' });
  // 删 env 里一行（缺项）：重写 env.sample
  const lines = fs.readFileSync(path.join(dir, 'env.sample'), 'utf8').split('\n').filter((l) => !l.startsWith('SKYDROPX_CLIENT_ID='));
  fs.writeFileSync(path.join(dir, 'env.sample'), lines.join('\n') + '\n');
  const env = validateEnvSample(dir);
  const dloc = env.find((i) => i.key === 'DLOCAL_SECRET');
  assert.strictEqual(dloc.state, 'pending', '占位值 → pending：' + JSON.stringify(dloc));
  const sky = env.find((i) => i.key === 'SKYDROPX_CLIENT_ID');
  assert.strictEqual(sky.state, 'pending', '缺项 → pending');
  const fx = env.find((i) => i.key === 'FX_URL');
  assert.strictEqual(fx.state, 'pending', '空值 → pending');
  // 格式错
  const dir2 = makeSampleDir({ MX_PSP_SECRET: 'short' });
  const env2 = validateEnvSample(dir2);
  assert.strictEqual(env2.find((i) => i.key === 'MX_PSP_SECRET').state, 'invalid', '格式错 → invalid');
});

test('L77 (c) 证书临期与法务待审 → pending（不算失败）', () => {
  const dir = makeSampleDir();
  fs.writeFileSync(path.join(dir, 'domain-cert.txt'), 'domain: mx.example.com\nexpiry: 2026-12-01\n');
  const items = validateAll(dir);
  const cert = items.find((i) => i.key === 'domain_cert');
  assert.strictEqual(cert.state, 'pending', '临期 pending：' + JSON.stringify(cert));
  fs.writeFileSync(path.join(dir, 'legal-status.json'), JSON.stringify({ legal_status: 'pending_legal' }));
  const items2 = validateAll(dir);
  assert.strictEqual(items2.find((i) => i.key === 'legal_status').state, 'pending', '待法务 pending');
});

test('L77 (d) CLI：invalid → exit 1；只 pending → exit 0（收口：凭证缺失不算代码缺口）；--json 可机读', () => {
  const dir = makeSampleDir();
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/validate-go-live-inputs.js', '--dir', dir], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, '全部 ready → 0');
  // 注入 invalid
  fs.writeFileSync(path.join(dir, 'digital-codes.csv'), 'goods_id,vendor,code\n501,ACME\n');
  try { execFileSync(process.execPath, ['scripts/validate-go-live-inputs.js', '--dir', dir], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 1, 'invalid → 1');
  // pending-only → 0
  const dir2 = makeSampleDir();
  for (const f of fs.readdirSync(dir2)) fs.unlinkSync(path.join(dir2, f)); // 全缺 → pending
  code = 0;
  try { execFileSync(process.execPath, ['scripts/validate-go-live-inputs.js', '--dir', dir2], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, '纯 pending → 0（不把凭证缺失算代码缺口）');
  // json
  const j = JSON.parse(execFileSync(process.execPath, ['scripts/validate-go-live-inputs.js', '--dir', dir2, '--json'], { cwd: API, encoding: 'utf8' }));
  assert.ok(j.pending >= 19, 'json pending 计数：' + j.pending);
});

test('L77 (e) 收口：校验形状不校验真值——env.sample 样例键值非秘密（示例串形状合法即可）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'validate-go-live-inputs.js'), 'utf8');
  assert.ok(src.includes('PLACEHOLDER'), '占位值识别（不要求真值）');
  assert.ok(/不要求用户把秘密提交到仓库/.test(src) || /非秘密样例/.test(src), '收口决策声明');
});
