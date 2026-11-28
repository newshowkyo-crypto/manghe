// LOOP-N N21：gate 证据 schema——行为测试（脱敏/审计字段/哈希绑定/空文件拒绝）。
// 卡面：定义脱敏、可审计的 sandbox/cert/legal/AML evidence 格式、时间、操作者、provider id 和 rollback；
//       不存 secret 和完整 PII，不接受空文件或手写 true 作为证据。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const { validateEvidence, KINDS } = require('../scripts/validate-gate-evidence.cjs');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n21-evidence-'));

function writeEvidenceFile(content) {
  const f = path.join(TMP, 'ev-' + crypto.randomBytes(4).toString('hex') + '.json');
  fs.writeFileSync(f, content);
  const h = crypto.createHash('sha256').update(content).digest('hex');
  return { file: f, hash: h };
}

const BASE_OK = {
  gate: 'G1',
  kind: 'sandbox',
  provider: 'dlocal',
  at: '2026-11-29T10:00:00Z',
  operator: 'user-gate-operator',
  refs: ['sandbox-payment-id:PY-12345', 'refund-id:RF-678'],
  rollback_ref: 'G1 rollback（external-gate-report GATES）',
};

test('N21 (a) 合法证据通过：九字段齐 + hash 绑定文件内容', () => {
  const { file, hash } = writeEvidenceFile(JSON.stringify({ ok: true }));
  const ev = { ...BASE_OK, evidence_hash: hash, files: [file] };
  assert.deepStrictEqual(validateEvidence(ev), [], '零 issue: ' + JSON.stringify(validateEvidence(ev)));
});

test('N21 (b) 手写 true 不收：evidence_hash 缺失/hex 错/与文件不匹配全拒', () => {
  const { file, hash } = writeEvidenceFile(JSON.stringify({ ok: true }));
  assert.ok(validateEvidence({ ...BASE_OK, evidence_verified: true, files: [file] }).some((s) => s.includes('evidence_hash')), '手写 verified:true 不算证据');
  assert.ok(validateEvidence({ ...BASE_OK, evidence_hash: 'deadbeef', files: [] }).some((s) => s.includes('sha256')), '非 sha256 hex 拒');
  assert.ok(validateEvidence({ ...BASE_OK, evidence_hash: hash, files: [file] }).length === 0, '正确 hash 过');
  const { file: f2 } = writeEvidenceFile(JSON.stringify({ changed: 2 }));
  assert.ok(validateEvidence({ ...BASE_OK, evidence_hash: hash, files: [f2] }).some((s) => s.includes('不匹配')), 'hash 与另一文件不匹配拒');
});

test('N21 (c) 空文件拒绝 + 文件不存在拒绝', () => {
  const empty = path.join(TMP, 'empty.json');
  fs.writeFileSync(empty, '');
  const issues = validateEvidence({ ...BASE_OK, evidence_hash: crypto.createHash('sha256').update('').digest('hex'), files: [empty] });
  assert.ok(issues.some((s) => s.includes('空')), '空文件点名');
  assert.ok(validateEvidence({ ...BASE_OK, evidence_hash: 'a'.repeat(64), files: ['Z:/no/such/file.json'] }).some((s) => s.includes('不存在')), '缺失文件点名');
});

test('N21 (d) 脱敏断言：secret 形状/完整 CLABE(18 位)/完整卡号(13-19 位) 拒收；尾 4 形态收', () => {
  const withSecret = { ...BASE_OK, refs: ['token=abcdefghijklmnop1234'] };
  assert.ok(validateEvidence(withSecret).some((s) => s.includes('未脱敏')), 'secret 形状拒');
  const withClabe = { ...BASE_OK, refs: ['CLABE 002180000123456789 成功'] };
  assert.ok(validateEvidence(withClabe).some((s) => s.includes('CLABE')), '完整 CLABE 拒');
  const tail4 = { ...BASE_OK, refs: ['CLABE 尾 4****6789 已核'], evidence_hash: crypto.randomBytes(32).toString('hex') };
  assert.deepStrictEqual(validateEvidence(tail4, { requireFilesExist: false }), [], '尾 4 形态不误伤（无文件核hash要求）');
  const withCard = { ...BASE_OK, refs: ['card 4111111111111111 charged'] };
  assert.ok(validateEvidence(withCard).some((s) => s.includes('card')), '完整卡号拒');
});

test('N21 (e) 结构必填：gate/kind/provider/at/operator/refs/rollback_ref 逐项点名', () => {
  const issues = validateEvidence({});
  for (const kw of ['gate', 'kind', 'provider', 'at', 'operator', 'refs', 'rollback_ref']) {
    assert.ok(issues.some((s) => s.includes(kw)), `${kw} 缺失被点名`);
  }
  // kind 白名单
  const issues2 = validateEvidence({ ...BASE_OK, kind: '手写声称' });
  assert.ok(issues2.some((s) => s.includes('kind')), 'kind 白名单外拒');
  assert.deepStrictEqual(KINDS, ['sandbox', 'cert', 'legal', 'aml', 'payout-plan']);
});

test('N21 (f) CLI：合法证据 exit 0、非法 exit 1（--json 可读）', () => {
  const { execFileSync } = require('child_process');
  const good = path.join(TMP, 'good.json');
  const { file, hash } = writeEvidenceFile(JSON.stringify({ x: 1 }));
  fs.writeFileSync(good, JSON.stringify({ ...BASE_OK, evidence_hash: hash, files: [file] }));
  const out = require('child_process').execFileSync(process.execPath, [path.resolve(__dirname, '../scripts/validate-gate-evidence.cjs'), '--file', good], { encoding: 'utf8' });
  assert.match(out, /VALID/);
  const bad = path.join(TMP, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({ gate: 'G1' }));
  let code = 0;
  try { require('child_process').execFileSync(process.execPath, [path.resolve(__dirname, '../scripts/validate-gate-evidence.cjs'), '--file', bad], { encoding: 'utf8' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 1, '非法 exit 1');
});
