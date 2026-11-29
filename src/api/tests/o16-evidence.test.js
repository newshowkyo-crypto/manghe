// LOOP-O O16：evidence schema/脱敏端到端回归——在 N21 单测面之上做「全字段类型矩阵 + 脱敏红队样例」。
// 卡面：hash、时间、操作者、provider、rollback 字段和 secret/PII 脱敏；空证据与伪造 true 必须拒绝。
// 证据形态对齐 N21 事实源：hash 绑定走 files 数组（内容 sha256），refs 是 provider id/单号/路径字符串。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

process.env.JWT_SECRET = 'o16-evidence-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o16-dummy.db');

const API = path.resolve(__dirname, '..');
const { validateEvidence } = require('../scripts/validate-gate-evidence.cjs');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'o16-ev-'));
function writeRef(name, content) {
  const p = path.join(TMP, name);
  fs.writeFileSync(p, content);
  return p;
}
function sha256(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }

function legalEvidence(refFile, refContent) {
  return {
    gate: 'G1', kind: 'sandbox', provider: 'dlocal', at: new Date().toISOString(),
    operator: 'qa-operator', refs: ['sandbox-payment-id:PY-12345'],
    files: [refFile], evidence_hash: sha256(refFile),
    rollback_ref: 'G1 rollback（external-gate-report GATES）',
  };
}

test('O16 (a) 字段类型矩阵：at 非 ISO / operator 空 / refs 空 / hash 非 hex / gate 出白名单 → 各自点名', () => {
  const ref = writeRef('ok.txt', 'sandbox receipt #12345');
  const bad = [
    { mutate: (e) => { e.at = '2026-13-99 not-iso'; }, want: /at/ },
    { mutate: (e) => { e.operator = ''; }, want: /operator/ },
    { mutate: (e) => { e.refs = []; }, want: /refs/ },
    { mutate: (e) => { e.evidence_hash = 'deadbeef'; }, want: /sha256|hash/ },
    { mutate: (e) => { e.gate = 'G99'; }, want: /gate/ },
    { mutate: (e) => { e.kind = 'other'; }, want: /kind/ },
    { mutate: (e) => { delete e.rollback_ref; }, want: /rollback/ },
  ];
  for (const { mutate, want } of bad) {
    const e = legalEvidence(ref);
    mutate(e);
    const issues = validateEvidence(e);
    assert.ok(issues.length >= 1, '非法变体被拒');
    assert.match(issues.join(';'), want, '点名字段: ' + issues.join(';'));
  }
  // 合法基线：零 issue
  assert.deepStrictEqual(validateEvidence(legalEvidence(ref)), [], '合法基线零 issue');
});

test('O16 (b) 脱敏红队样例：secret 赋值/CLABE 18 位/卡号 16 位逐个拒（证据文本含即拒，即使 hash 与文件一致）；尾 4 形态收', () => {
  const samples = [
    { name: 'secret.txt', content: 'api_key=AKIA1234567890ABCDEF', want: /secret|api/i },
    { name: 'clabe.txt', content: 'CLABE: 002180000000000009', want: /CLABE|18/ },
    { name: 'card.txt', content: 'card 4111111111111111', want: /card|13-19/ },
  ];
  for (const s of samples) {
    const p = writeRef(s.name, s.content);
    const e = legalEvidence(p);
    e.evidence_hash = sha256(p); // hash 与文件一致——但内容形状非法仍拒（脱敏独立于 hash）
    const issues = validateEvidence(e);
    assert.ok(issues.length >= 1, s.name + ' 被拒');
    assert.match(issues.join(';'), s.want, s.name + ' 点名脱敏原因: ' + issues.join(';'));
  }
  // 尾 4 形态收
  const tailRef = writeRef('tail.txt', 'CLABE****0009 单号 SB-12345（脱敏形态）');
  assert.deepStrictEqual(validateEvidence(legalEvidence(tailRef)), [], '尾 4 脱敏形态收');
});

test('O16 (c) 空证据与伪造 true：空对象/空文件/手写 verified:true/evidence_hash=true 全拒', () => {
  assert.ok(validateEvidence({}, { requireFilesExist: false }).length >= 1, '空对象拒');
  const empty = writeRef('empty.txt', '');
  const e1 = legalEvidence(empty);
  e1.evidence_hash = sha256(empty);
  const i1 = validateEvidence(e1);
  assert.ok(i1.some((s) => /空/.test(s)), '空文件点名: ' + i1.join(';'));
  const ref = writeRef('ok2.txt', 'receipt x');
  // evidence_verified:true 只是冗余字段——有合法 hash 时不算失败（validator 不读它）；没有 hash 时它不能替代（N21 (b) 语义）
  assert.ok(validateEvidence({ ...legalEvidence(ref) }).length === 0, '无 verified 字段合法形态不受影响');
  const noHash = { ...legalEvidence(ref) }; delete noHash.evidence_hash; noHash.evidence_verified = true;
  assert.ok(validateEvidence(noHash).some((s) => s.includes('evidence_hash')), '手写 verified:true 不能替代 hash（缺失时点名）');
  assert.ok(validateEvidence({ ...legalEvidence(ref), evidence_hash: 'true' }).some((s) => /sha256/.test(s)), 'evidence_hash=true 拒');
});

test('O16 (d) hash 绑定防篡改：文件内容变 1 字节 → hash 不匹配拒绝（重算后才收）', () => {
  const p = writeRef('mut.txt', 'receipt v1');
  const e = legalEvidence(p);
  assert.deepStrictEqual(validateEvidence(e), [], 'v1 收');
  fs.writeFileSync(p, 'receipt v2');
  const issues = validateEvidence(e);
  assert.ok(issues.some((s) => /不匹配/.test(s)), '内容变更后 hash 不匹配拒: ' + issues.join(';'));
  e.evidence_hash = sha256(p);
  assert.deepStrictEqual(validateEvidence(e), [], '重算 hash 后收');
});

test('O16 (e) CLI 端到端：合法证据 exit 0 / 伪造 exit 1（--json 可读）', () => {
  const { execFileSync } = require('child_process');
  const good = path.join(TMP, 'good-evidence.json');
  const ref = writeRef('cli-ref.txt', 'sandbox confirmation SB-777');
  fs.writeFileSync(good, JSON.stringify(legalEvidence(ref)));
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/validate-gate-evidence.cjs', '--file', good], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env }, stdio: 'pipe' }); } catch (e2) { code = e2.status; }
  assert.strictEqual(code, 0, '合法证据 exit 0');
  const bad = path.join(TMP, 'bad-evidence.json');
  const badObj = legalEvidence(ref); badObj.evidence_hash = 'true';
  fs.writeFileSync(bad, JSON.stringify(badObj));
  try { execFileSync(process.execPath, ['scripts/validate-gate-evidence.cjs', '--file', bad], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env }, stdio: 'pipe' }); } catch (e2) { code = e2.status; }
  assert.strictEqual(code, 1, '伪造 hash exit 1');
  fs.rmSync(TMP, { recursive: true, force: true });
});
