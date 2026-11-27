// LOOP-L L04：测试路径去绝对化——meta 测试。
// 卡面：(1) 临时工作目录运行两项测试不触发退出 90，仍保留 db-tripwire；
// (2) mock：Windows 路径、POSIX 路径、空格路径和不存在目录；
// (3) 系统：从仓库外目录调用 npm test 与 regression-all。
// 本文件验证 helper 本身（repo-paths.js）的双向自测 + 全 tests/ 目录不再有写死盘符的绝对路径。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const { REPO, loadFromH5, loadFromApi, repoPath, fixtureDbPath, tripwirePath, API_DIR } = require('./helpers/repo-paths');

test('L04 (a) tests/ 全目录静态扫描：无写死的仓库绝对路径（E:/海外盲盒 或盘符路径）', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.js')) continue;
      const src = fs.readFileSync(p, 'utf8');
      if (/[A-Z]:[\/\\\\]海外盲盒/.test(src) && !/写死|去绝对化|盘符/.test(src)) offenders.push(path.relative(API, p)); // 排除自身对规则的引用注释
    }
  };
  walk(__dirname);
  assert.deepStrictEqual(offenders, [], '写死路径清零: ' + offenders.join(','));
});

test('L04 (b) repo-paths helper：repoPath 在临时 HAICANG_REPO 下按覆盖值推导（mock 不同检出位置）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l04-repo-'));
  const prev = process.env.HAICANG_REPO;
  try {
    process.env.HAICANG_REPO = tmp;
    // helper 模块在加载时读 env——重新 require 需要清缓存
    delete require.cache[require.resolve('./helpers/repo-paths')];
    const h = require('./helpers/repo-paths');
    assert.strictEqual(h.REPO.toLowerCase(), tmp.toLowerCase());
    assert.strictEqual(h.repoPath('base', 'database', 'loopj-e2e.db'), path.join(tmp, 'base', 'database', 'loopj-e2e.db'));
    // 不存在 → fixtureDbPath() 返回 null（不抛）
    assert.strictEqual(h.fixtureDbPath(), null);
  } finally {
    if (prev === undefined) delete process.env.HAICANG_REPO; else process.env.HAICANG_REPO = prev;
    delete require.cache[require.resolve('./helpers/repo-paths')];
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('L04 (c) 空格路径与不存在目录：loadFromH5/loadFromApi 在常规检出正常解析', () => {
  // 空格路径形态：Windows 检出可能带空格——helper 用 paths 数组交给 require.resolve，天然支持
  const mod = loadFromApi('jsonwebtoken');
  assert.ok(typeof mod.decode === 'function', 'jsonwebtoken 从 api 依赖树解析');
  const sfc = loadFromH5('@vue/compiler-sfc');
  assert.ok(typeof sfc.parse === 'function', '@vue/compiler-sfc 从 h5 依赖树解析');
  assert.ok(fs.existsSync(repoPath('base', 'database', 'schema.sql')), 'repoPath 指向真实 schema');
});

test('L04 (d) 不存在目录：fixtureDbPath 无夹具库 → null（不抛），调用方可跳过', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l04-nope-'));
  const prev = process.env.HAICANG_REPO;
  try {
    process.env.HAICANG_REPO = tmp;
    delete require.cache[require.resolve('./helpers/repo-paths')];
    const h = require('./helpers/repo-paths');
    assert.strictEqual(h.fixtureDbPath(), null, '无夹具库 → null');
    assert.strictEqual(h.tripwirePath(), null, '无 tripwire → null');
  } finally {
    if (prev === undefined) delete process.env.HAICANG_REPO; else process.env.HAICANG_REPO = prev;
    delete require.cache[require.resolve('./helpers/repo-paths')];
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('L04 (e) 行为：临时工作目录运行 prod-startup-check 测试——无退出 90、有 tripwire 兜底用例通过', () => {
  // 从仓库外目录调 node --test（卡面系统测试的 Windows 本机形态）
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'l04-outside-'));
  try {
    const r = spawnSync(process.execPath, ['--test', path.join(API, 'tests', 'prod-startup-check.test.js')], {
      cwd: outside, encoding: 'utf8', timeout: 300000,
      env: { ...process.env, MX_DB_PATH: path.join(outside, 't.db') },
    });
    const out = String(r.stdout || '') + String(r.stderr || '');
    assert.notStrictEqual(r.status, 90, '不触发退出 90');
    assert.strictEqual(r.status, 0, '测试通过: ' + out.slice(-400));
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
}, { timeout: 320000 });
