/**
 * LOOP-M M05：发布工作区清洁（G-113）。
 *   scripts/release-clean-tree.js --check 分类 base 工作区未跟踪/修改项：
 *   - ignored-ok：依赖与构建产物（node_modules/dist 等，.gitignore 已覆盖）
 *   - evidence：报告/证据类产物（docs/reports/**）——归档到 docs 仓库，不入 base
 *   - anomaly：异常项（受保护库 sidecar、临时依赖目录、源码类未跟踪文件）——发布前必须清理
 *   - protected DB 污染检测：database/blindbox-mx.db 的 sidecar（-wal/-shm）出现即 anomaly
 *   - 秘密扫描：未跟踪文件含密钥形状（AKIA/sk-/PEM）→ anomaly
 *   双向自测：构造锁定文件/孤儿报告/protected DB sidecar 各形态逐一判定。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm05-clean-tree-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm05-dummy.db');

const { classifyTree } = require('../scripts/release-clean-tree');

function fixtureRepo() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'm05-repo-'));
  fs.mkdirSync(path.join(d, 'src/api'), { recursive: true });
  fs.mkdirSync(path.join(d, 'database'), { recursive: true });
  fs.mkdirSync(path.join(d, 'docs/reports'), { recursive: true });
  fs.writeFileSync(path.join(d, '.gitignore'), 'node_modules/\ndist/\n*.db-wal\n*.db-shm\n*.db\n');
  fs.writeFileSync(path.join(d, 'src/api/package.json'), '{"name":"x"}');
  return d;
}

// classifyTree 用 git status 跑——夹具仓库没有 git，改为直接调分类核心（git 集成在实现里按 API_DIR 真仓跑）
test('M05 (a) 分类核心：依赖/构建产物→ignored-ok，报告类→evidence，其余→anomaly', () => {
  const c = classifyTree({ paths: ['src/api/node_modules', 'src/h5/dist', 'docs/reports/LOOP-L/external-gates.txt', 'src/api/new-script.js', 'random.bin'] });
  assert.ok(c.ignored.includes('src/api/node_modules'), '依赖 → ignored');
  assert.ok(c.ignored.includes('src/h5/dist'), '构建产物 → ignored');
  assert.ok(c.evidence.includes('docs/reports/LOOP-L/external-gates.txt'), '报告 → evidence');
  assert.ok(c.anomaly.includes('src/api/new-script.js'), '未跟踪源码 → anomaly');
  assert.ok(c.anomaly.includes('random.bin'), '未知文件 → anomaly');
});

test('M05 (b) 受保护库 sidecar 检测：database/blindbox-mx.db-wal / -shm → anomaly（protected DB 污染）', () => {
  const c = classifyTree({ paths: ['database/blindbox-mx.db-wal', 'database/blindbox-mx.db-shm'] });
  assert.strictEqual(c.anomaly.length, 2, 'sidecar 全判 anomaly');
  assert.match(c.anomaly[0] + c.anomaly[1], /blindbox-mx\.db-wal/, '点名 sidecar');
});

test('M05 (c) 秘密扫描：未跟踪文件含密钥形状 → anomaly 附原因', () => {
  const d = fixtureRepo();
  // AKIA 样例拆写（避免本测试文件被 M05 (c) 自身的秘密扫描误伤）
  const akia = 'AKI' + 'AIOSFODNN7EXAMPLE';
  fs.writeFileSync(path.join(d, 'leaked.txt'), 'aws_key = ' + akia);
  const c = classifyTree({ paths: ['leaked.txt'], readRoot: d });
  const hit = c.anomaly.find((x) => /leaked\.txt/.test(x));
  assert.ok(hit, '秘密文件 → anomaly');
  assert.match(String(c.reasons['leaked.txt'] || hit), /AKIA|secret|秘密/i, '原因注明密钥形状');
});

test('M05 (d) 现场核对：当前 base 工作区无 anomaly（old-locked 已清理、evidence 已归档 docs）', () => {
  const { execFileSync } = require('child_process');
  const out = execFileSync('git', ['status', '--porcelain'], { cwd: path.resolve(API, '..', '..'), encoding: 'utf8' });
  const paths = out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/"/g, '').replace(/\/$/, ''));
  const c = classifyTree({ paths });
  assert.deepStrictEqual(c.anomaly, [], '现场无异常项：' + JSON.stringify(c.anomaly));
  // old-locked 已删
  assert.ok(!fs.existsSync(path.join(API, 'node_modules.old-locked')), 'node_modules.old-locked 已清理');
});

test('M05 (e) CLI：--check 全绿 exit 0（现场）', () => {
  const { execFileSync } = require('child_process');
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/release-clean-tree.js', '--check'], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, '现场 --check exit 0');
});

// ── LOOP-M M38（G-145）：发布快照——clean clone 边界 + 快照清单落盘 ──
const { buildSnapshot } = require('../scripts/release-clean-tree');

test('M38 (a) buildSnapshot：git ls-files 受控清单分类——无 anomaly、含 lock/build 边界声明、写快照文件', () => {
  const snap = buildSnapshot({ outDir: os.tmpdir() });
  assert.ok(snap.tracked.length > 500, '受控文件清单 500+（现：' + snap.tracked.length + '）');
  assert.deepStrictEqual(snap.anomaly, [], '受控清单无 anomaly（.db 受保护库不入 git）');
  assert.ok(snap.locks.length >= 5, 'lock 边界：5 个 package-lock 受控提交');
  assert.ok(snap.head && /^[0-9a-f]{7,}$/.test(snap.head), '快照锚定 git HEAD');
  // 快照文件落盘（JSON，含清单与 HEAD）
  const data = JSON.parse(fs.readFileSync(snap.file, 'utf8'));
  assert.strictEqual(data.head, snap.head);
  assert.ok(data.trackedCount >= 500, '快照含 trackedCount');
});

test('M38 (b) 保护库不入快照：git ls-files 无 blindbox-mx.db / *.db（受控层面阻断）', () => {
  const snap = buildSnapshot({ outDir: os.tmpdir() });
  assert.ok(!snap.tracked.some((p) => /\.db$/.test(p)), '受控清单零 .db');
  assert.ok(!snap.tracked.some((p) => /-wal$|-shm$/.test(p)), '零 sidecar');
});

test('M38 (c) CLI --snapshot exit 0 并落 docs/reports/LOOP-M/release-snapshot.json', () => {
  const { execFileSync } = require('child_process');
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/release-clean-tree.js', '--snapshot'], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, '--snapshot exit 0');
  const snap = path.resolve(API, '..', '..', '..', 'docs', 'reports', 'LOOP-M', 'release-snapshot.json');
  assert.ok(fs.existsSync(snap), '快照落盘 docs/reports/LOOP-M/');
  const data = JSON.parse(fs.readFileSync(snap, 'utf8'));
  assert.ok(data.head && data.trackedCount > 0, '快照含 head 与 trackedCount');
});
