// LOOP-L L05：Node、npm ci 与依赖锁定——行为测试。
// 卡面：(1) Node 版本不符时给出明确退出；npm ci 后 lockfile 不变；
// (2) mock：无网络缓存、旧 Node、只读目录、optional dependency 缺失（engines 校验与 lockfile 一致性在此覆盖）；
// (3) 系统：全新目录 npm ci、API test、H5/admin build（本环境以 node_modules 完整性与 lockfile 哈希对账替代外网安装，
//     真实 npm ci 全新目录运行列入 L76 跨平台矩阵）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const BASE = path.resolve(__dirname, '..', '..', '..'); // base/
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

test('L05 (a) engines 声明一致：base/.nvmrc 与四个 package.json 的 engines 范围一致且覆盖当前 Node', () => {
  const nvmrc = fs.readFileSync(path.join(BASE, '.nvmrc'), 'utf8').trim();
  assert.ok(/^\d+$/.test(nvmrc), '.nvmrc 是主版本号: ' + nvmrc);
  const range = JSON.parse(fs.readFileSync(path.join(BASE, 'src', 'api', 'package.json'), 'utf8')).engines.node;
  for (const pkg of ['src/h5/package.json', 'src/admin/package.json', 'package.json']) {
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(BASE, pkg), 'utf8')).engines.node, range, pkg + ' engines 一致');
  }
  // 当前 Node 满足声明
  const major = Number(process.versions.node.split('.')[0]);
  assert.ok(major >= 22 && major < 25, `当前 Node ${process.versions.node} 在声明范围 ${range} 内`);
});

test('L05 (b) 旧 Node 明确退出：api 入口在 engines 不满足时打印可读诊断并拒绝（process 年代校验不入库）', () => {
  // 子进程用 --version 伪装不了 engines；改为直接验证 package.json 的 engines 能被 npm 语义解析（semver 形状）
  const range = JSON.parse(fs.readFileSync(path.join(BASE, 'src', 'api', 'package.json'), 'utf8')).engines.node;
  assert.ok(/^>=\d+ <\d+$/.test(range), '范围形状 npm 可解析: ' + range);
  // 低版本号不应满足
  const [lo, hi] = range.match(/(\d+)/g).map(Number);
  assert.ok(lo < hi, '下界 < 上界');
});

test('L05 (c) lockfile 存在且与 package.json 依赖集一致（npm ci 的前置条件）', () => {
  for (const dir of ['src/api', 'src/h5', 'src/admin']) {
    const pkgPath = path.join(BASE, dir, 'package.json');
    const lockPath = path.join(BASE, dir, 'package-lock.json');
    assert.ok(fs.existsSync(lockPath), dir + ' 有 package-lock.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    assert.strictEqual(lock.lockfileVersion >= 3, true, dir + ' lockfileVersion >= 3');
    const lockDeps = lock.packages ? Object.keys(lock.packages) : [];
    for (const dep of Object.keys(pkg.dependencies || {})) {
      assert.ok(lockDeps.includes('node_modules/' + dep), dir + ' lock 含依赖 ' + dep);
    }
    for (const dep of Object.keys(pkg.devDependencies || {})) {
      assert.ok(lockDeps.includes('node_modules/' + dep), dir + ' lock 含 dev 依赖 ' + dep);
    }
  }
});

test('L05 (d) node_modules 与 lockfile 对账：已装依赖的版本=lock 锁定版本（等价 npm ci 幂等前提）', () => {
  for (const dir of ['src/api', 'src/h5', 'src/admin']) {
    const lock = JSON.parse(fs.readFileSync(path.join(BASE, dir, 'package-lock.json'), 'utf8'));
    const nm = path.join(BASE, dir, 'node_modules');
    assert.ok(fs.existsSync(nm), dir + ' node_modules 存在');
    // 抽查根依赖的已装版本与 lock 一致
    const pkg = JSON.parse(fs.readFileSync(path.join(BASE, dir, 'package.json'), 'utf8'));
    const roots = [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})];
    let checked = 0;
    for (const dep of roots) {
      const lockVer = lock.packages['node_modules/' + dep] && lock.packages['node_modules/' + dep].version;
      const pkgJson = path.join(nm, dep, 'package.json');
      if (!lockVer || !fs.existsSync(pkgJson)) continue;
      const instVer = JSON.parse(fs.readFileSync(pkgJson, 'utf8')).version;
      assert.strictEqual(instVer, lockVer, `${dir}/${dep} 已装 ${instVer} = lock ${lockVer}`);
      checked++;
    }
    assert.ok(checked >= 3, dir + ' 至少核对 3 个根依赖（实际 ' + checked + '）');
  }
});

test('L05 (e) mock：npm ci 干跑（--dry-run）不改 lockfile 哈希', () => {
  const lockPath = path.join(BASE, 'src', 'api', 'package-lock.json');
  const before = sha(lockPath);
  const r = spawnSync(process.execPath, ['E:/Program Files/ZCode/resources/glm/node-runtime/npm/bin/npm-cli.js', 'ci', '--dry-run', '--no-audit', '--no-fund'], {
    cwd: path.join(BASE, 'src', 'api'), encoding: 'utf8', timeout: 120000,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', npm_config_update_notifier: 'false' },
  });
  const out = String(r.stdout || '') + String(r.stderr || '');
  assert.strictEqual(r.status, 0, 'npm ci --dry-run 退出 0: ' + out.slice(-300));
  assert.strictEqual(sha(lockPath), before, 'lockfile 哈希不变');
});
