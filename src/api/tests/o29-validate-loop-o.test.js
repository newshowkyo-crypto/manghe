// LOOP-O O29：validate-loop-o.cjs 行为测试——正/负双向（删卡/塞 FAIL/伪造 PASS/污染 sidecar 均非零）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'o29-validator-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o29-dummy.db');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const REPO = path.resolve(BASE, '..');
const VALIDATOR = path.join(API, 'scripts', 'validate-loop-o.cjs');

/** 沙盒根：复制 docs 仓 reports/external-gates 关键面 + 假 base 目录（无 protected DB——⑧ 闸门不适用） */
function makeSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'o29-sandbox-'));
  fs.mkdirSync(path.join(root, 'docs', 'reports', 'LOOP-O'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'reports', 'LOOP-M'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'reports', 'LOOP-N'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'external-gates'), { recursive: true });
  fs.mkdirSync(path.join(root, 'base', 'database'), { recursive: true });
  return root;
}
function copyDocsInto(root) {
  const DOCS = path.join(REPO, 'docs');
  for (const rel of ['external-gates/provider-matrix.json', 'reports/LOOP-M/release-snapshot.json']) {
    const dst = path.join(root, 'docs', rel);
    fs.copyFileSync(path.join(DOCS, rel), dst);
  }
  // 真实保护库指纹形态（假库文件+manifest 引用真实 sha——⑧ 用 manifest 比对）
  const manifestSrc = path.join(DOCS, 'reports', 'LOOP-N', 'release-manifest.json');
  fs.copyFileSync(manifestSrc, path.join(root, 'docs', 'reports', 'LOOP-N', 'release-manifest.json'));
  // protected DB 用假文件但 sha 匹配 manifest——写真实 sha 内容不可得，故 sandbox 用 manifest 里 sha 直接建同字节数假文件？
  // 不可行（sha 是内容函数）。沙盒改为：不建 protected DB 文件 + base 目录存在 → ⑧ 报缺失。
  // 因此沙盒负向测试主要覆盖 ①②③④⑥⑩⑪ 闸门；⑧ 在真仓验证。
}
/** 31 张合法卡 + FINAL-O1..O7（O8 由负向用例处理） */
function seedGoodCards(root, { finalO8 = false } = {}) {
  const loopO = path.join(root, 'docs', 'reports', 'LOOP-O');
  for (let i = 1; i <= 31; i++) {
    const card = 'O' + String(i).padStart(2, '0');
    const j = {
      status: 'done', commit: 'ab12cd3（锚）',
      tests: ['x'], files: { changed: [], added: [] }, decisions: [], assertion_changes: [],
      browser: null, external_gate: [], leftovers: [],
    };
    fs.writeFileSync(path.join(loopO, `${card}-result.json`), JSON.stringify(j, null, 2));
  }
  for (let m = 1; m <= 7; m++) fs.writeFileSync(path.join(loopO, `FINAL-O${m}.md`), `# FINAL-O${m}\n`);
  if (finalO8) {
    fs.writeFileSync(path.join(loopO, 'FINAL-O8.md'), '# FINAL-O8\n\n本地收口完成；真实流量 **AWAITING-USER-GATES（暂缓）**。\n');
  }
  fs.writeFileSync(path.join(loopO, 'o01-baseline.json'), '{}');
  fs.writeFileSync(path.join(loopO, 'o28-orchestration.txt'), 'ok');
  fs.writeFileSync(path.join(loopO, 'build-evidence.json'), '{}');
}

test('O29 (a) 正向：沙盒（31 卡全 done + FINAL-O1..O8 + 证据在位）→ PASS exit 0（⑧ 无库的沙盒豁免——base 无库且未 --require）', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root, { finalO8: true });
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--json'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } }); } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 0, '正向全绿 exit 0: ' + out.slice(0, 400));
  assert.match(out, /"ok": true/, 'JSON ok=true');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O29 (b) 负向：删一张卡 → BLOCK 点名缺卡', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root, { finalO8: true });
  fs.rmSync(path.join(root, 'docs', 'reports', 'LOOP-O', 'O17-result.json'));
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--json'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } }); } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, '删卡 → 非零');
  assert.match(out, /缺卡: O17-result\.json/, '点名缺卡');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O29 (c) 负向：塞 FAIL 状态 → BLOCK（状态白名单）', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root, { finalO8: true });
  const p = path.join(root, 'docs', 'reports', 'LOOP-O', 'O05-result.json');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  j.status = 'fail';
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--json'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } }); } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, 'FAIL 状态 → 非零');
  assert.match(out, /O05: status=fail/, '点名状态白名单外');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O29 (d) 负向：FINAL-O8 伪造「建议开流量」→ BLOCK（AWAITING-USER-GATES 纪律）', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root);
  fs.writeFileSync(path.join(root, 'docs', 'reports', 'LOOP-O', 'FINAL-O8.md'),
    '# FINAL-O8\n\n本地收口完成，建议开真实流量（gate 已就绪）。\n');
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--json'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } }); } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, '伪造开流量 → 非零');
  assert.match(out, /AWAITING-USER-GATES 纪律|AWAITING-USER-GATES\/暂缓语义/, '点名纪律');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O29 (e) 负向：provider matrix 塞 NOT-VERIFIED 漂移（4 个）→ BLOCK', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root, { finalO8: true });
  const p = path.join(root, 'docs', 'external-gates', 'provider-matrix.json');
  const mx = JSON.parse(fs.readFileSync(p, 'utf8'));
  mx.endpoints.push({ provider: 'fake-extra', method: 'POST', path: '/x', verified: 'NOT-VERIFIED' });
  fs.writeFileSync(p, JSON.stringify(mx, null, 2));
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--json'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } }); } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, '漂移 → 非零');
  assert.match(out, /NOT-VERIFIED=4/, '点名漂移计数');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O29 (f) 负向：blocked 卡缺环境证据 → BLOCK（⑩ 语义——blocked 不能掩盖代码问题）', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root, { finalO8: true });
  const p = path.join(root, 'docs', 'reports', 'LOOP-O', 'O10-result.json');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  j.status = 'blocked-environment';
  j.external_gate = [];
  j.decisions = ['纯代码判断'];
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--json'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } }); } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, '无环境证据 blocked → 非零');
  assert.match(out, /O10: blocked 状态缺环境能力证据/, '点名 ⑩');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O29 (g) 真仓形态：临时受保护库指纹一致时通过，缺 O29–O31 仍 BLOCK', () => {
  const root = makeSandbox();
  copyDocsInto(root);
  seedGoodCards(root, { finalO8: true });

  // 构造带 .git 的临时真仓形态，使用临时字节计算指纹。绝不读取或复制项目 protected DB。
  fs.mkdirSync(path.join(root, 'base', '.git'), { recursive: true });
  const protectedPath = path.join(root, 'base', 'database', 'blindbox-mx.db');
  fs.writeFileSync(protectedPath, Buffer.from('o29-temporary-protected-fixture'));
  const protectedSha = require('crypto').createHash('sha256').update(fs.readFileSync(protectedPath)).digest('hex').toUpperCase();
  const manifestPath = path.join(root, 'docs', 'reports', 'LOOP-N', 'release-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.protected_db = { ...(manifest.protected_db || {}), sha256: protectedSha };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  for (const card of ['O29', 'O30', 'O31']) fs.rmSync(path.join(root, 'docs', 'reports', 'LOOP-O', `${card}-result.json`));
  let code = 0, out = '';
  try {
    out = execFileSync(process.execPath, [VALIDATOR, '--root', root, '--protected-sha256', protectedSha, '--json'], {
      cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env },
    });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 1, '临时真仓缺卡 → 非零');
  assert.match(out, /缺卡: O(29|30|31)-result\.json/, '临时真仓点名缺卡');
  const fingerprintIssues = out.split('\n').filter((l) => /protected DB/.test(l));
  assert.deepStrictEqual(fingerprintIssues, [], '临时真仓指纹一致（无 ⑧ issue）: ' + fingerprintIssues.join(';'));
  fs.rmSync(root, { recursive: true, force: true });
});
