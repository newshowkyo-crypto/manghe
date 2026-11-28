// LOOP-N N36：用户授权文件 schema——行为测试。
// 卡面：建立每个 gate 的授权文件 schema、操作者、金额上限、时间窗和 rollback 联系人；
//       没有用户明确授权时必须 blocked-external。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n36-auth-schema-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n36-dummy.db');

const API = path.resolve(__dirname, '..');
const { validateAuthorizations } = require('../scripts/external-gate-report');

const VALID_AUTH = {
  generatedAt: '2026-11-29T09:00:00Z',
  operator: 'user-operator-id',
  contact: 'ops@example.mx',
  gates: {
    G1: { approved: true, at: '2026-11-29T09:00:00Z', amount_limit_mxn: null, valid_until: '2026-12-29T00:00:00Z' },
    G8: { approved: true, at: '2026-11-29T09:00:00Z', amount_limit_mxn: 200, valid_until: '2026-12-29T00:00:00Z' },
    G9: { approved: true, at: '2026-11-29T09:00:00Z', amount_limit_mxn: 200, valid_until: '2026-12-29T00:00:00Z' },
  },
};

test('N36 (a) 合法授权文件通过：operator/contact/gates 九字段形态 + G8/G9 金额上限 ≤200', () => {
  const issues = validateAuthorizations(VALID_AUTH);
  assert.deepStrictEqual(issues, [], '零 issue: ' + JSON.stringify(issues));
});

test('N36 (b) schema 必填：generatedAt/operator/contact 缺失逐项点名；gate 条目缺 at/valid_until 拒绝', () => {
  const issues = validateAuthorizations({ gates: {} });
  for (const kw of ['generatedAt', 'operator', 'contact']) assert.ok(issues.some((s) => s.includes(kw)), kw + ' 点名');
  const issues2 = validateAuthorizations({ generatedAt: new Date().toISOString(), operator: 'x', contact: 'y', gates: { G1: { approved: true } } });
  assert.ok(issues2.some((s) => /G1.*at|G1.*valid_until/.test(s)), 'G1 缺时间窗点名: ' + issues2.join(';'));
});

test('N36 (c) 金额上限纪律：G8/G9 amount_limit_mxn > 200 拒绝；非数字拒绝；其它 gate 无上限可 null', () => {
  const over = JSON.parse(JSON.stringify(VALID_AUTH));
  over.gates.G8.amount_limit_mxn = 500;
  assert.ok(validateAuthorizations(over).some((s) => s.includes('G8') && s.includes('200')), 'G8 >200 拒');
  const nonum = JSON.parse(JSON.stringify(VALID_AUTH));
  nonum.gates.G9.amount_limit_mxn = '不限';
  assert.ok(validateAuthorizations(nonum).some((s) => s.includes('G9')), 'G9 非数字拒');
});

test('N36 (d) gate 白名单：G0/G10 拒绝；gate 值非对象拒绝', () => {
  const bad = JSON.parse(JSON.stringify(VALID_AUTH));
  bad.gates.G10 = { approved: true, at: new Date().toISOString(), valid_until: new Date(Date.now() + 864e5).toISOString() };
  assert.ok(validateAuthorizations(bad).some((s) => s.includes('G10')), 'G10 白名单外');
  const bad2 = JSON.parse(JSON.stringify(VALID_AUTH));
  bad2.gates.G1 = true; // 手写 true 不是结构化授权
  assert.ok(validateAuthorizations(bad2).some((s) => s.includes('G1')), '非对象 gate 拒');
});

test('N36 (e) 授权文件不能绕过缺前置：checkPrerequisites 授权在场 + env 全缺 → PENDING（G-142 维持）', () => {
  const { checkPrerequisites } = require('../scripts/external-gate-report');
  const { rows } = checkPrerequisites({ G1: 'approved', G8: 'approved', G9: 'approved' }, { env: {}, evidence: {} });
  for (const r of rows) assert.strictEqual(r.state, 'PENDING', `${r.id} 授权在场但前置缺 → PENDING`);
});

test('N36 (f) 无授权文件 → 9 gates 全 PENDING（blocked-external 维持）；CLI 现场核验', () => {
  const { checkPrerequisites } = require('../scripts/external-gate-report');
  const { rows } = checkPrerequisites({}, { env: process.env, evidence: {} });
  assert.strictEqual(rows.filter((r) => r.state === 'PENDING').length, 9, '9/9 PENDING');
  const out = require('child_process').execFileSync(process.execPath, [path.join(API, 'scripts', 'external-gate-report.js'), '--dry-run'], { encoding: 'utf8', timeout: 60000 });
  assert.match(out, /AUTHORIZED=0 READY=0 PENDING=9/, '现场形态');
});
