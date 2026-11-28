// LOOP-N N20：external-gate-report 输入真实调用——evalRequires 的 validate:* 不只查非空，
// 而是取 validate-go-live-inputs 的实际形状结果（CHANGE_ME/尖括号/格式错 → invalid/failed）。
// 卡面验收：授权文件不能绕过输入、sandbox、cert、legal、AML 前置，G8 依赖 G1，G9 独立。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'n20-gates-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n20-dummy.db');

const API = path.resolve(__dirname, '..');
const { evalRequires, GATES } = require('../scripts/external-gate-report');
const { validateAll } = require('../scripts/validate-go-live-inputs');

/** 组形状样例目录 */
function makeSampleDir(envSample) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'n20-sample-'));
  fs.writeFileSync(path.join(d, 'env.sample'), envSample);
  return d;
}

test('N20 (a) 形状校验接入：evalRequires validate:* 用实际形状（CHANGE_ME/尖括号/格式错 → PENDING 点名）', async () => {
  // dLocal 形状错（CHANGE_ME）：非空但形状 invalid
  const env = { DLOCAL_LOGIN: 'CHANGE_ME', DLOCAL_TRANS_KEY: '<粘贴密钥>', DLOCAL_SECRET: 'x'.repeat(40) };
  const sampleDir = makeSampleDir('');
  const shapeResult = validateAll(sampleDir); // 样例目录空——形状判定走 env 值本身（evalRequires 集成）
  const g1 = GATES.find((g) => g.id === 'G1');
  const st = evalRequires(g1, {}, env, { 'sandbox:payments': true }, []);
  assert.strictEqual(st.state, 'PENDING', 'CHANGE_ME/尖括号不得 READY');
  assert.ok(st.blockedBy.some((b) => /DLOCAL_LOGIN|DLOCAL_TRANS_KEY|形状|invalid|CHANGE_ME/.test(b)), '点名形状问题键: ' + st.blockedBy.join(';'));
});

test('N20 (b) 形状合法时 validate:* 通过（长度/前缀合规的假凭证形状）', () => {
  const env = { DLOCAL_LOGIN: 'test-login-01', DLOCAL_TRANS_KEY: 'k'.repeat(20), DLOCAL_SECRET: 's'.repeat(40) };
  const g1 = GATES.find((g) => g.id === 'G1');
  const st = evalRequires(g1, {}, env, { 'sandbox:payments': true }, []);
  assert.strictEqual(st.state, 'READY', '形状合规 → READY（sandbox 证据已给）: ' + st.blockedBy.join(';'));
});

test('N20 (c) 授权文件不能绕过前置：authMap G1=true 但形状缺失 → PENDING；sandbox/cert/legal/aml 证据缺 → PENDING', () => {
  const env = {}; // 全缺
  const g1 = GATES.find((g) => g.id === 'G1');
  const stAuth = evalRequires(g1, { G1: 'approved' }, env, {}, []); // 授权在、前置缺
  assert.strictEqual(stAuth.state, 'PENDING', '授权不能绕过缺前置');
  assert.ok(stAuth.blockedBy.length >= 1, 'blockedBy 点名缺项');
  // sandbox 证据缺
  const stNoSandbox = evalRequires(g1, {}, { DLOCAL_LOGIN: 'a', DLOCAL_TRANS_KEY: 'b'.repeat(20), DLOCAL_SECRET: 'c'.repeat(40) }, {}, []);
  assert.ok(stNoSandbox.blockedBy.some((b) => b.includes('sandbox')), 'sandbox 待外部证据');
  // cert/legal/aml 证据缺（G6）
  const g6 = GATES.find((g) => g.id === 'G6');
  const st6 = evalRequires(g6, {}, { CORS_ORIGIN: 'https://x.mx', PUBLIC_BASE_URL: 'https://x.mx' }, {}, []);
  assert.ok(st6.blockedBy.some((b) => /cert|legal|aml/.test(b)), 'cert 证据缺: ' + st6.blockedBy.join(';'));
});

test('N20 (d) G8 依赖 G1（递归未授权 → PENDING）；G9 独立（PAYOUT_MODE=real + kit 齐则不因 G8 pending）', () => {
  const g8 = GATES.find((g) => g.id === 'G8');
  const g9 = GATES.find((g) => g.id === 'G9');
  // G1 未 AUTHORIZED → G8 blockedBy 含 G1
  const st8 = evalRequires(g8, {}, { PSP_MX: 'dlocal' }, { 'sandbox:payments': true }, []);
  assert.ok(st8.blockedBy.some((b) => /^G1\b/.test(b)), 'G8 依赖 G1: ' + st8.blockedBy.join(';'));
  // G9 独立判定：kit 形状齐（PAYOUT_MODE=real）+ sandbox 证据 → READY（不因 G8 未授权挂）
  const env9 = { PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://payout.example', GENERIC_PAYOUT_API_KEY: 'k'.repeat(20), GENERIC_PAYOUT_SECRET: 's'.repeat(40) };
  const st9 = evalRequires(g9, {}, env9, { 'sandbox:payout': true }, []);
  assert.ok(!st9.blockedBy.some((b) => /^G8\b/.test(b)), 'G9 不依赖 G8: ' + st9.blockedBy.join(';'));
  assert.strictEqual(st9.state, 'READY', 'G9 前置齐即 READY（与 G8 无关）: ' + st9.blockedBy.join(';'));
  // kit 形状缺（GENERIC_PAYOUT_SECRET 占位符）→ PENDING 点名
  const st9bad = evalRequires(g9, {}, { ...env9, GENERIC_PAYOUT_SECRET: 'CHANGE_ME' }, { 'sandbox:payout': true }, []);
  assert.ok(st9bad.blockedBy.some((b) => /GENERIC_PAYOUT_SECRET/.test(b)), 'kit 占位符点名: ' + st9bad.blockedBy.join(';'));
});

test('N20 (e) validate-go-live-inputs 现场样例：ready/pending/invalid 三态报告（22+/36 现状）', () => {
  const sampleDir = path.resolve(API, '..', '..', '..', 'docs', 'templates', 'sample');
  const items = validateAll(sampleDir);
  const ready = items.filter((i) => i.state === 'ready').length;
  const pending = items.filter((i) => i.state === 'pending').length;
  const invalid = items.filter((i) => i.state === 'invalid').length;
  assert.ok(items.length >= 36, '清单 36+ 项');
  assert.strictEqual(invalid, 0, '样例目录 0 invalid');
  assert.ok(ready >= 20, 'ready 20+: ' + ready);
});
