// LOOP-N N05：validate-loop-n.cjs 总验证器——行为测试（夹具沙盒，不依赖现场 docs 状态做主断言）。
// 卡面硬闸门：卡数、状态白名单、commit 可溯、FINAL-N1..N8、provider 两态、授权一致性、
//            leftovers、一致性、snapshot anomaly、protected DB 指纹、双仓状态。
// 验收：故意删卡、塞遗留、放授权文件、污染 snapshot 时均非零退出。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n05-validator-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n05-dummy.db');

const API = path.resolve(__dirname, '..');

/** 组一个最小合规的 LOOP-N 沙盒：docs 根（reports/LOOP-N + external-gates）+ base 根（可留空） */
function makeSandbox({ cards = 40, finalMs = 8, finalLoopN = true, matrix = null, authFile = false, snapshot = null, leftoversCard = null, gateCardsBlocked = false, withBaseDir = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'n05-sandbox-'));
  const docs = path.join(root, 'docs');
  const loopN = path.join(docs, 'reports', 'LOOP-N');
  fs.mkdirSync(path.join(docs, 'external-gates'), { recursive: true });
  fs.mkdirSync(loopN, { recursive: true });
  if (withBaseDir) fs.mkdirSync(path.join(root, 'base', 'database'), { recursive: true });
  // 逐卡 result
  for (let i = 1; i <= cards; i++) {
    const id = 'N' + String(i).padStart(2, '0');
    const j = { status: 'done', commit: 'abc123' + String(i).padStart(2, '0'), leftovers: [], external_gate: [] };
    if (leftoversCard === id) j.leftovers = ['假遗留'];
    if (gateCardsBlocked && ['N36', 'N37', 'N38', 'N39'].includes(id)) j.status = 'blocked-external';
    fs.writeFileSync(path.join(loopN, `${id}-result.json`), JSON.stringify(j));
  }
  // FINAL-N1..N8
  for (let m = 1; m <= finalMs; m++) fs.writeFileSync(path.join(loopN, `FINAL-N${m}.md`), `# FINAL-N${m}\n`);
  if (finalLoopN) fs.writeFileSync(path.join(loopN, 'FINAL-LOOP-N.md'), '# FINAL-LOOP-N\n实现遗留为零\n');
  // provider matrix
  fs.writeFileSync(path.join(docs, 'external-gates', 'provider-matrix.json'), JSON.stringify(matrix || { endpoints: [{ provider: 'dlocal', method: 'POST', path: '/payments', verified: 'NOT-VERIFIED', fixtureTest: null }] }));
  // snapshot
  fs.writeFileSync(path.join(loopN, 'release-snapshot.json'), JSON.stringify(snapshot || { head: 'a'.repeat(40), anomaly: [], docs_head: 'b'.repeat(40) }));
  // 授权文件（可选）
  if (authFile) fs.writeFileSync(path.join(docs, 'gate-authorizations.json'), JSON.stringify({ gates: [] }));
  return root;
}

function runValidator(root, extraArgs = []) {
  const script = path.join(API, 'scripts', 'validate-loop-n.cjs');
  try {
    const out = execFileSync(process.execPath, [script, '--root', root, ...extraArgs], { encoding: 'utf8', timeout: 60000 });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: (e.stdout || '') + (e.stderr || '') };
  }
}

test('N05 (a) 合规沙盒 → exit 0（40 卡全 done + FINAL-N1..8 + FINAL-LOOP-N + 干净 matrix/snapshot/无授权）', () => {
  const root = makeSandbox();
  const r = runValidator(root);
  assert.strictEqual(r.code, 0, '合规应通过: ' + r.out.slice(0, 600));
});

test('N05 (b) 故意删卡 → 非零退出并点名缺卡', () => {
  const root = makeSandbox();
  fs.unlinkSync(path.join(root, 'docs', 'reports', 'LOOP-N', 'N40-result.json'));
  const r = runValidator(root);
  assert.notStrictEqual(r.code, 0, '缺卡必须非零');
  assert.ok(r.out.includes('N40'), '点名 N40');
});

test('N05 (c) 状态白名单：status=done 之外（如 running）→ 非零', () => {
  const root = makeSandbox();
  fs.writeFileSync(path.join(root, 'docs', 'reports', 'LOOP-N', 'N07-result.json'), JSON.stringify({ status: 'running', commit: 'x123456', leftovers: [] }));
  const r = runValidator(root);
  assert.notStrictEqual(r.code, 0);
  assert.ok(r.out.includes('N07'));
});

test('N05 (d) FINAL-N 缺失 → 非零；FINAL-LOOP-N 缺失 → 非零', () => {
  const root = makeSandbox({ finalMs: 6 });
  let r = runValidator(root);
  assert.notStrictEqual(r.code, 0, '缺 FINAL-N7/N8 必须非零');
  const root2 = makeSandbox({ finalLoopN: false });
  r = runValidator(root2);
  assert.notStrictEqual(r.code, 0, '缺 FINAL-LOOP-N 必须非零');
});

test('N05 (e) provider 两态：NOT-VERIFIED 端点声称 fixture 官方验证 → 非零', () => {
  const root = makeSandbox({
    matrix: { endpoints: [{ provider: 'skydropx', method: 'POST', path: '/v1/quotations', verified: 'NOT-VERIFIED', fixtureTest: 'sandbox 官方核对通过' }] },
  });
  const r = runValidator(root);
  assert.notStrictEqual(r.code, 0, '两态纪律必须阻断');
  assert.ok(r.out.includes('skydropx') || r.out.includes('NOT-VERIFIED'), '点名违规端点');
});

test('N05 (f) 授权一致性：存在 gate-authorizations.json 但 N36–N39 全 blocked-external → 非零', () => {
  const root = makeSandbox({ authFile: true, gateCardsBlocked: true });
  const r = runValidator(root);
  assert.notStrictEqual(r.code, 0, '授权文件与 blocked 现实矛盾必须阻断');
  assert.ok(r.out.includes('gate-authorizations') || r.out.includes('N36'), '点名授权矛盾');
  // 反向：授权文件 + N36-39 有 done（真实联调证据）→ 不因授权闸门报矛盾
  const root2 = makeSandbox({ authFile: true });
  const r2 = runValidator(root2);
  assert.ok(!r2.out.includes('gate-authorizations.json 但'), '授权+证据并存不报矛盾');
});

test('N05 (g) 塞遗留：零遗留声明 + 非空 leftovers → 非零（复用 N04 一致性）', () => {
  const root = makeSandbox({ leftoversCard: 'N39' });
  const r = runValidator(root);
  assert.notStrictEqual(r.code, 0);
  assert.ok(r.out.includes('N39'));
});

test('N05 (h) snapshot 污染：anomaly 非空 → 非零', () => {
  const root = makeSandbox({ snapshot: { head: 'a'.repeat(40), docs_head: 'b'.repeat(40), anomaly: ['src/evil.db'] } });
  const r = runValidator(root);
  assert.notStrictEqual(r.code, 0);
  assert.ok(r.out.includes('anomaly') || r.out.includes('evil'));
});

test('N05 (i) protected DB 指纹：--require-protected-db 下 base 缺失 → 非零；base 在而库缺失 → 非零', () => {
  // 沙盒无 base 仓库 + requireProtectedDb → 阻断（现场模式必须有 base）
  const root = makeSandbox();
  let r = runValidator(root, ['--require-protected-db']);
  assert.notStrictEqual(r.code, 0, '现场模式 base 必须存在');
  assert.ok(r.out.includes('protected'), '点名 protected DB');
  // base 存在但库文件缺失 → 阻断
  const root2 = makeSandbox({ withBaseDir: true });
  r = runValidator(root2);
  assert.notStrictEqual(r.code, 0, 'base 在而库缺失必须报');
  assert.ok(r.out.includes('受保护库缺失'), '点名缺失');
});

test('N05 (j) --json 输出结构：issues 数组 + ok 布尔（供 N40 收口机读）', () => {
  const root = makeSandbox();
  const r = runValidator(root, ['--json']);
  // 沙盒无受保护库会报指纹——这里只验证 JSON 形状
  const m = r.out.match(/\{[\s\S]*\}/);
  assert.ok(m, '有 JSON 输出');
  const j = JSON.parse(m[0]);
  assert.ok(Array.isArray(j.issues), 'issues 数组');
  assert.strictEqual(typeof j.ok, 'boolean');
});
