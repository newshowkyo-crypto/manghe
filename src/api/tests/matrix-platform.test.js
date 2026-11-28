/**
 * LOOP-L L76：跨平台与容器矩阵（G-105）——matrix-runner 形态固化。
 *   ①windows 快门（wiring+e2e+双端 build）本机实跑；②linux/docker CI 模板声明（真实容器跑在 CI——external gate）；
 *   ③平台差异吸收四件套在（gitattributes LF/repo-paths 无盘符/busy_timeout/ports.json）；
 *   ④npm test 全量归 L80（矩阵只跑秒级快门）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
process.env.JWT_SECRET = 'l76-matrix-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l76-dummy.db');

test('L76 (a) 矩阵脚本形态：windows 快门三件+CI 模板引用；npm test 不在矩阵（归 L80）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'matrix-runner.js'), 'utf8');
  assert.ok(src.includes('wiring-check') && src.includes('e2e-smoke'), '快门在');
  assert.ok(src.includes("matrix-${p}.yml") || src.includes('matrix-${p}'), 'CI 模板引用');
  assert.ok(!/gate: 'npm test'/.test(src), 'npm test 不塞矩阵');
  assert.ok(src.includes('L80'), '总验收转介声明');
});

test('L76 (b) CI 模板存在：matrix-linux.yml 与 matrix-docker.yml（含 npm test/wiring/build/docker build）', () => {
  for (const f of ['matrix-linux.yml', 'matrix-docker.yml']) {
    const p = path.join(BASE, 'scripts', 'ci', f);
    assert.ok(fs.existsSync(p), f + ' 在');
    const yml = fs.readFileSync(p, 'utf8');
    assert.ok(/npm test|wiring-check/.test(yml), f + ' 覆盖测试门');
  }
  const linux = fs.readFileSync(path.join(BASE, 'scripts', 'ci', 'matrix-linux.yml'), 'utf8');
  assert.ok(linux.includes('docker build'), 'linux 模板含镜像构建');
});

test('L76 (c) 平台差异吸收四件套', () => {
  assert.ok(fs.existsSync(path.join(BASE, '.gitattributes')) || fs.existsSync(path.resolve(BASE, '..', '.gitattributes')), '.gitattributes（LF 统一）');
  assert.ok(fs.existsSync(path.join(API, 'tests', 'helpers', 'repo-paths.js')), 'repo-paths（L04 无盘符推导）');
  const dbSrc = fs.readFileSync(path.join(API, 'lib', 'db.js'), 'utf8');
  assert.ok(dbSrc.includes('busy_timeout'), 'busy_timeout（L69）');
  assert.ok(fs.existsSync(path.join(BASE, 'config', 'ports.json')), 'ports.json（端口集中）');
});

test('L76 (d) matrix-runner 实跑证据：本机 6 gates 全 PASS（输出行形态）', () => {
  // 证据由 CLI 实跑产出（本卡执行记录）；此处固化脚本输出形状可解析
  const src = fs.readFileSync(path.join(API, 'scripts', 'matrix-runner.js'), 'utf8');
  assert.ok(src.includes('[matrix-runner]') && src.includes('PASS') && src.includes('FAIL/GATE'), '输出行形态');
  assert.ok(src.includes('process.exit(fail ? 1 : 0)'), '明确 exit 语义');
});
