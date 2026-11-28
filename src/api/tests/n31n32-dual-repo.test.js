// LOOP-N N31+N32：双仓库证据边界与 release-clean-tree 双仓检查——行为测试。
// 卡面：clean-tree 同时检查 base 和 docs，并区分待提交证据、未跟踪源码、依赖和 anomaly；
//       验收：任何未解释源码或秘密形状非零退出；base/docs 各自 status 可解释。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n31n32-dualrepo-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n31-dummy.db');

const API = path.resolve(__dirname, '..');

/** 造双仓沙盒（base + docs 两个独立 git 仓） */
function makeDualRepo({ baseDirty = [], docsDirty = [], secretFile = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'n31-dual-'));
  const base = path.join(root, 'base');
  const docs = path.join(root, 'docs');
  for (const dir of [base, docs]) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('git', ['init', '--quiet'], { cwd: dir });
    execFileSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
  }
  // base：源码 + 受保护库形态目录
  fs.mkdirSync(path.join(base, 'src', 'api'), { recursive: true });
  fs.mkdirSync(path.join(base, 'database'), { recursive: true });
  fs.writeFileSync(path.join(base, 'src', 'api', 'index.js'), '// app');
  fs.writeFileSync(path.join(base, '.gitignore'), 'node_modules/\ndist/\n*.db\n');
  execFileSync('git', ['add', '.'], { cwd: base });
  execFileSync('git', ['commit', '--quiet', '-m', 'init'], { cwd: base });
  // docs：报告
  fs.mkdirSync(path.join(docs, 'reports', 'LOOP-N'), { recursive: true });
  fs.writeFileSync(path.join(docs, 'reports', 'LOOP-N', 'N01-result.json'), '{}');
  fs.writeFileSync(path.join(docs, '.gitignore'), 'tmp/\n');
  execFileSync('git', ['add', '.'], { cwd: docs });
  execFileSync('git', ['commit', '--quiet', '-m', 'init'], { cwd: docs });
  // 脏文件
  for (const p of baseDirty) {
    fs.mkdirSync(path.join(base, p, '..'), { recursive: true });
    fs.writeFileSync(path.join(base, p), 'x');
  }
  for (const p of docsDirty) {
    fs.mkdirSync(path.join(docs, p, '..'), { recursive: true });
    fs.writeFileSync(path.join(docs, p), 'x');
  }
  if (secretFile) fs.writeFileSync(path.join(base, secretFile), 'token = "sk-' + 'a'.repeat(48) + '"');
  return { root, base, docs };
}

test('N31+N32 (a) checkBothRepos：base clean + docs clean → CLEAN；base 脏（未跟踪源码）→ anomaly 点名；docs 脏（待提交报告）→ docs-pending 分类', async () => {
  const { checkBothRepos } = require('../scripts/release-clean-tree');
  // 全 clean
  const r0 = makeDualRepo();
  const c0 = await checkBothRepos({ baseDir: r0.base, docsDir: r0.docs });
  assert.strictEqual(c0.ok, true, '双仓全 clean');
  assert.strictEqual(c0.base.anomaly.length, 0);
  assert.strictEqual(c0.docs.anomaly.length, 0);
  // base 未跟踪源码 → anomaly
  const r1 = makeDualRepo({ baseDirty: ['src/api/rogue.js'] });
  const c1 = await checkBothRepos({ baseDir: r1.base, docsDir: r1.docs });
  assert.strictEqual(c1.ok, false);
  assert.ok(c1.base.anomaly.some((a) => a.includes('rogue.js')), 'base 源码 anomaly: ' + c1.base.anomaly.join(';'));
  // docs 待提交报告 → docs-pending（不算 base anomaly，但要点名）
  const r2 = makeDualRepo({ docsDirty: ['reports/LOOP-N/N99-result.json'] });
  const c2 = await checkBothRepos({ baseDir: r2.base, docsDir: r2.docs });
  assert.ok(c2.docs.pending.some((p) => p.includes('N99')), 'docs 待提交点名: ' + c2.docs.pending.join(';'));
  assert.strictEqual(c2.base.anomaly.length, 0, 'docs 脏不污染 base 判定');
});

test('N31+N32 (b) 秘密形状：base 未跟踪文件含 sk- → anomaly 非零退出语义（ok=false）', async () => {
  const { checkBothRepos } = require('../scripts/release-clean-tree');
  const r = makeDualRepo({ secretFile: 'leaked.txt' });
  const c = await checkBothRepos({ baseDir: r.base, docsDir: r.docs });
  assert.strictEqual(c.ok, false, '秘密形状必须失败');
  assert.ok(JSON.stringify(c.base.anomaly).includes('leaked'), '点名 leaked.txt');
});

test('N31+N32 (c) CLI --check 双仓：--base-dir/--docs-dir 参数可覆盖（沙盒仓形态）', async () => {
  const r = makeDualRepo({ docsDirty: ['reports/LOOP-N/N99-result.json'] });
  const out = execFileSync(process.execPath, [path.join(API, 'scripts', 'release-clean-tree.js'), '--check', '--base-dir', r.base, '--docs-dir', r.docs], { encoding: 'utf8', timeout: 60000 });
  assert.match(out, /docs 仓/, '输出含 docs 仓段落');
  assert.match(out, /N99/, 'docs pending 点名');
  assert.match(out, /CLEAN/, '沙盒（base clean + docs 只 pending 报告）→ CLEAN');
});

test('N31 (d) 证据边界：docs/reports 在 base 未跟踪 → EVIDENCE 分类（不进 anomaly）；docs 仓同路径已提交 → 归档完成', async () => {
  const { classifyTree } = require('../scripts/release-clean-tree');
  const c = classifyTree({ paths: ['docs/reports/LOOP-N/N01-result.json', 'src/api/real-code.js'] });
  assert.ok(c.evidence.some((e) => e.includes('N01-result')), 'evidence 分类');
  assert.ok(c.anomaly.some((a) => a.includes('real-code')), '未跟踪源码仍 anomaly');
});
