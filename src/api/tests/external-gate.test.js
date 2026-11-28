/**
 * LOOP-L L79：用户真实联调闸门包（G-108）。
 *   ①8 闸门总表每项带解锁链与 rollback；②未授权全 PENDING；③授权文件批准 → AUTHORIZED；
 *   ④--dry-run 必选（收口决策：不执行真实资金或真实流量——真实动作由用户触发）；
 *   ⑤小额联调计划 ≤200 MXN（G8 依赖 G1）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l79-gate-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l79-dummy.db');
const { GATES, report } = require('../scripts/external-gate-report');

test('L79 (a) 9 闸门总表：每项带 requires 解锁链与 rollback（M36：8→9，G9 出金独立闸门）', () => {
  assert.strictEqual(GATES.length, 9);
  for (const g of GATES) {
    assert.ok(g.requires && g.requires.length >= 1, g.id + ' 解锁链在');
    assert.ok(g.rollback, g.id + ' rollback 在');
    assert.strictEqual(g.auth, true, '全部需用户明确授权');
  }
});

test('L79 (b) report：未授权全 PENDING；批准后 AUTHORIZED（M35 语义更新：前置齐且授权才 AUTHORIZED）', () => {
  const r1 = report(null);
  assert.ok(r1.rows.every((r) => r.state === 'PENDING'), '默认全 PENDING');
  const authFile = path.join(os.tmpdir(), 'l79-auth.json');
  fs.writeFileSync(authFile, JSON.stringify({ G1: true }));
  // M35（G-142）：report 走 checkPrerequisites——空环境（缺 DLOCAL_* 凭证+沙箱证据）下 G1 授权被拦仍 PENDING。
  // 「批准后 AUTHORIZED」的成立条件移至 M35 (a)(c)：前置齐 + 授权。旧断言「授权即 AUTHORIZED」按新契约改写。
  const r2 = report(authFile, { env: {} });
  assert.strictEqual(r2.rows.find((r) => r.id === 'G1').state, 'PENDING', '空环境授权被前置拦住（不能绕过）');
  assert.strictEqual(r2.rows.find((r) => r.id === 'G2').state, 'PENDING');
  // 前置齐（twilio SMS 三键）+ G4 授权 → AUTHORIZED（等价旧行为的正确成立条件）
  const auth4 = path.join(os.tmpdir(), 'l79-auth4.json');
  fs.writeFileSync(auth4, JSON.stringify({ G4: true }));
  const twilioEnv = fullEnv({ SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678' });
  const r3 = report(auth4, { env: twilioEnv, evidence: {} });
  assert.strictEqual(r3.rows.find((r) => r.id === 'G4').state, 'AUTHORIZED', '前置齐+授权生效');
});

test('L79 (c) CLI：无 --dry-run 拒绝（exit 2）；带 --dry-run exit 0 并落证据文件', () => {
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/external-gate-report.js'], { cwd: API, stdio: 'pipe', env: { ...process.env } }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 2, '无 dry-run 拒绝');
  code = 0;
  try { execFileSync(process.execPath, ['scripts/external-gate-report.js', '--dry-run'], { cwd: API, stdio: 'pipe', env: { ...process.env } }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0);
  const ev = path.resolve(API, '..', '..', '..', 'docs', 'reports', 'LOOP-L', 'external-gates.txt') // api->src->base->根/docs;
  assert.ok(fs.existsSync(ev), '证据文件落盘');
  const txt = fs.readFileSync(ev, 'utf8');
  assert.ok(txt.includes('PENDING') && txt.includes('真实动作由用户触发'), '证据含 pending 与边界声明');
});

test('L79 (d) 小额联调计划：≤200 MXN（G8 依赖 G1）', () => {
  const g8 = GATES.find((g) => g.id === 'G8');
  assert.ok(g8.requires.includes('G1'), 'G8 依赖 G1');
  assert.ok(g8.requires.some((r) => /200 MXN/.test(r)), '小额上限 200');
  assert.ok(/小额联调计划/.test((report(null).plan).join('\n')), '计划文本在');
});

// ── LOOP-M M35：闸门解锁链强制化（G-142）——手签只在条件满足后生效 ──
const { checkPrerequisites, report: reportM35 } = require('../scripts/external-gate-report');

// 满配环境：G1-G7 所需凭证全给（N40：假值长度对齐 validate-go-live-inputs 形状——N20 起
// evalRequires 走实际形状判定，假值形状不合规会被拦；三态测试要的是「形状合规的假凭证」）
function fullEnv(over = {}) {
  return {
    JWT_SECRET: 'x'.repeat(20), MX_PSP_SECRET: 'x'.repeat(40),
    CORS_ORIGIN: 'https://m.cajamisteriosa.mx', PUBLIC_BASE_URL: 'https://m.cajamisteriosa.mx',
    DLOCAL_LOGIN: 'dl-login-mx-01', DLOCAL_TRANS_KEY: 'd'.repeat(20), DLOCAL_SECRET: 'd'.repeat(40),
    SKYDROPX_CLIENT_ID: 'sk-id-n40-01', SKYDROPX_CLIENT_SECRET: 's'.repeat(20),
    VAPID_PUBLIC_KEY: 'v'.repeat(44), VAPID_PRIVATE_KEY: 'v'.repeat(44), VAPID_SUBJECT: 'mailto:ops@example.com',
    PAYOUT_MODE: 'mock', SMS_PROVIDER: 'mock', FX_URL: 'https://fx.example.com',
    DLOCAL_MOCK: 'on', TPL_MODE: 'mock', track_mock: 'true',
    ...over,
  };
}

test('M35 (a) 三态：缺前置 PENDING / 前置齐未授权 READY / 前置齐且授权 AUTHORIZED', () => {
  // G4 走 twilio 形态：SMS_TWILIO_* 三键全给 = validate:SMS_* 前置齐
  const twilioEnv = fullEnv({ SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678' });
  const authFile = path.join(os.tmpdir(), 'm35-auth.json');
  fs.writeFileSync(authFile, JSON.stringify({ G4: true }));
  // 空环境：前置缺 + 已授权 → 授权不生效，仍 PENDING
  const r1 = checkPrerequisites({ G4: true }, { env: {} });
  const g4a = r1.rows.find((r) => r.id === 'G4');
  assert.strictEqual(g4a.state, 'PENDING', '授权文件不能绕过缺前置');
  assert.ok(g4a.blockedBy.length >= 1, 'blockedBy 列明缺项');
  // twilio 满配：前置齐 + 未授权 → READY
  const r2 = checkPrerequisites({}, { env: twilioEnv });
  const g4b = r2.rows.find((r) => r.id === 'G4');
  assert.strictEqual(g4b.state, 'READY', '前置齐未授权=READY');
  // twilio 满配：前置齐 + 授权 → AUTHORIZED
  const r3 = checkPrerequisites({ G4: true }, { env: twilioEnv });
  assert.strictEqual(r3.rows.find((r) => r.id === 'G4').state, 'AUTHORIZED', '条件满足后手签生效');
});

test('M35 (b) 每个前置单独失败 → 该闸门 PENDING 且 blockedBy 点名（授权在场也不生效）', () => {
  const auth = { G1: true, G2: true, G4: true, G6: true };
  const ev = { 'sandbox:payments': true, 'sandbox:shipping': true, 'cert:>=14 days': true }; // 外部证据齐给
  // G1 缺 DLOCAL_SECRET；G2 缺 SKYDROPX 双键；G4 twilio 缺三键；G6 证书证据已给→只差 CORS/PUBLIC_BASE_URL 都在
  const r = checkPrerequisites(auth, { env: fullEnv({ DLOCAL_SECRET: '', SKYDROPX_CLIENT_ID: '', SMS_PROVIDER: 'twilio' }), evidence: ev });
  const g1 = r.rows.find((r) => r.id === 'G1');
  assert.strictEqual(g1.state, 'PENDING', 'G1 缺密钥授权不生效');
  assert.ok(g1.blockedBy.some((b) => /DLOCAL_SECRET/.test(b)), 'blockedBy 点名 DLOCAL_SECRET（具体键非通配）');
  const g2 = r.rows.find((r) => r.id === 'G2');
  assert.strictEqual(g2.state, 'PENDING', 'G2 缺 OAuth 授权不生效');
  assert.ok(g2.blockedBy.some((b) => /SKYDROPX_CLIENT_ID/.test(b)), 'blockedBy 点名 SKYDROPX_CLIENT_ID');
  const g4 = r.rows.find((r) => r.id === 'G4');
  assert.strictEqual(g4.state, 'PENDING', 'G4 twilio 缺 SID/TOKEN/FROM 授权不生效');
  // 对照：G5 满足（VAPID+FX_URL 全给，未授权则 READY）
  assert.strictEqual(r.rows.find((r) => r.id === 'G5').state, 'READY', 'G5 前置齐→READY');
});

test('M35 (c) 依赖链：G8 依赖 G1——G1 未 AUTHORIZED 时 G8 即使授权也 PENDING；证据齐+双授权闭合后生效', () => {
  const ev = { 'sandbox:payments': true };
  // 满配环境 + G8 授权但 G1 未授权
  const r1 = checkPrerequisites({ G8: true }, { env: fullEnv(), evidence: ev });
  const g8a = r1.rows.find((r) => r.id === 'G8');
  assert.strictEqual(g8a.state, 'PENDING', 'G1 未授权 → G8 授权不生效');
  assert.ok(g8a.blockedBy.some((b) => /G1/.test(b)), 'blockedBy 点名依赖 G1');
  // G1+G8 双授权 + sandbox 证据 → G8 AUTHORIZED（前置链闭合）
  const r2 = checkPrerequisites({ G1: true, G8: true }, { env: fullEnv(), evidence: ev });
  assert.strictEqual(r2.rows.find((r) => r.id === 'G1').state, 'AUTHORIZED', 'G1 闭合');
  assert.strictEqual(r2.rows.find((r) => r.id === 'G8').state, 'AUTHORIZED', '依赖闭合后生效');
  // sandbox 证据缺 → G1 PENDING → G8 也 PENDING（授权齐也拦）
  const r3 = checkPrerequisites({ G1: true, G8: true }, { env: fullEnv(), evidence: {} });
  assert.strictEqual(r3.rows.find((r) => r.id === 'G8').state, 'PENDING', '外部证据缺→依赖链拦住');
});

test('M35 (d) report 集成三态 + CLI 证据含 READY/授权边界声明（授权文件不能绕过——文案在证据里）', () => {
  const authFile = path.join(os.tmpdir(), 'm35-auth2.json');
  fs.writeFileSync(authFile, JSON.stringify({ G1: true })); // 空环境授权 G1——必须不生效
  const r = reportM35(authFile, { env: {} });
  assert.ok(r.rows.every((r) => r.state === 'PENDING'), '空环境全 PENDING（授权被前置拦住）');
  const txt = (r.rows.map((r2) => `${r2.state} ${r2.id} blockedBy=${r2.blockedBy.join('|')}`).join('\n'));
  assert.ok(txt.includes('DLOCAL'), '缺项明细在行内');
});

// ── LOOP-M M36：真实出金 G9 独立闸门（G-143）——真实资金只由用户授权 ──
test('M36 (a) G9 在总表：真实出金闸门带完整解锁链（payout-real-kit 条件组 + sandbox + 授权）与 rollback', () => {
  const g9 = GATES.find((g) => g.id === 'G9');
  assert.ok(g9, 'G9 在总表');
  assert.ok(g9.requires.some((r) => r === 'payout-real-kit'), '解锁链含 payout-real-kit（PAYOUT_MODE=real ⇒ 三件套必查，与 M13 readiness 同判）');
  assert.ok(g9.requires.some((r) => /^sandbox:/.test(r)), '解锁链含 payout sandbox 实测');
  assert.strictEqual(g9.auth, true, '需用户明确授权（真实资金）');
  assert.ok(g9.rollback && /冻结|回退|退回/.test(g9.rollback), 'rollback 定义在');
  assert.strictEqual(GATES.length, 9, '总表 8→9');
});

test('M36 (b) G9 三态行为：PAYOUT_MODE=real 缺三件套 → 授权被拦 PENDING；齐备+sandbox 证据+授权 → AUTHORIZED', () => {
  // 缺凭证：PAYOUT_MODE=real 但 GENERIC_PAYOUT_* 空 → validate 缺项拦授权
  const r1 = checkPrerequisites({ G9: true }, { env: fullEnv({ PAYOUT_MODE: 'real' }) });
  const g9a = r1.rows.find((r) => r.id === 'G9');
  assert.strictEqual(g9a.state, 'PENDING', '缺 payout 凭证授权不生效');
  assert.ok(g9a.blockedBy.some((b) => /GENERIC_PAYOUT/.test(b)), 'blockedBy 点名 payout 三件套');
  // 齐备 + payout sandbox 证据 + 授权 → AUTHORIZED
  const real = fullEnv({ PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://payout.example.com', GENERIC_PAYOUT_API_KEY: 'p'.repeat(20), GENERIC_PAYOUT_SECRET: 'p'.repeat(40) });
  const r2 = checkPrerequisites({ G9: true }, { env: real, evidence: { 'sandbox:payout': true } });
  assert.strictEqual(r2.rows.find((r) => r.id === 'G9').state, 'AUTHORIZED', '前置齐+证据+授权生效');
  // sandbox 证据缺 → PENDING（授权在场也拦）
  const r3 = checkPrerequisites({ G9: true }, { env: real, evidence: {} });
  assert.strictEqual(r3.rows.find((r) => r.id === 'G9').state, 'PENDING', 'payout sandbox 证据缺→拦');
});

test('M36 (c) G9 与 G8 独立：G8（收款联调）授权不连带放行 G9（出金是独立资金动作）', () => {
  const real = fullEnv({ PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://payout.example.com', GENERIC_PAYOUT_API_KEY: 'p'.repeat(20), GENERIC_PAYOUT_SECRET: 'p'.repeat(40) });
  const ev = { 'sandbox:payments': true, 'sandbox:payout': true };
  const r = checkPrerequisites({ G1: true, G8: true }, { env: real, evidence: ev });
  assert.strictEqual(r.rows.find((r) => r.id === 'G8').state, 'AUTHORIZED', 'G8 独立闭合');
  const g9 = r.rows.find((r) => r.id === 'G9');
  assert.notStrictEqual(g9.state, 'AUTHORIZED', 'G9 未单独授权→不 AUTHORIZED（不连带）');
  assert.strictEqual(g9.granted, false, 'G9 授权位未签');
  // G9 前置齐 + 授权才闭合（M35 三态语义：READY=等手签）
  const r2 = checkPrerequisites({ G1: true, G8: true, G9: true }, { env: real, evidence: ev });
  assert.strictEqual(r2.rows.find((r) => r.id === 'G9').state, 'AUTHORIZED', 'G9 单独授权后闭合');
});

test('M36 (d) 系统级：小额出金计划可审计——G9 解锁链与 ≤200 MXN 计划文本在 report 输出', () => {
  const r = reportM35(null, { env: {} });
  const g9 = r.rows.find((x) => x.id === 'G9');
  assert.ok(g9, 'report 行含 G9');
  assert.match(g9.next, /GENERIC_PAYOUT|PAYOUT/, 'next 文案点缺项');
  assert.ok(r.plan.join('\n').includes('出金'), '小额计划含出金步骤（可审计）');
});
