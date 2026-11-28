/**
 * LOOP-M M25：发布 manifest（G-133）。
 *   - 行为：manifest 含 commit/Node/lock sha256/迁移清单/env 键清单/compose 键/回滚点/dirty 标记
 *   - Mock：dirty tree 如实记录 dirtyPaths；digest 缺失（未 build）标 null 不伪装；不含秘密值
 *   - 收口：manifest 生成不创建生产 tag（noProductionTag=true 声明）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm25-manifest-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm25-dummy.db');

const { buildManifest } = require('../scripts/release-manifest');

test('M25 (a) manifest 形状：commit/Node/lock sha256/迁移清单/env 键清单/compose 键/回滚点齐备', () => {
  const m = buildManifest();
  assert.match(m.base.commit, /^[0-9a-f]{40}$/, 'commit 全哈希');
  assert.match(m.runtime.node, /^v\d+\./, 'Node 版本');
  assert.match(m.artifacts.lockfile_sha256, /^[0-9a-f]{64}$/, 'lock sha256');
  assert.ok(m.migrations.count >= 30, '迁移清单数：' + m.migrations.count);
  assert.ok(m.env.schemaKeys.includes('JWT_SECRET') && m.env.schemaKeys.includes('GENERIC_PAYOUT_SECRET'), 'env 键清单含核心键');
  assert.ok(m.env.composeKeys.length >= 20, 'compose 键清单：' + m.env.composeKeys.length);
  assert.ok(m.base.rollbackPoint, '回滚点（上一个 loop-*-final tag）：' + m.base.rollbackPoint);
});

test('M25 (b) 不含秘密值：env 键清单只有键名（grep 无任何值形状）', () => {
  const m = buildManifest();
  const j = JSON.stringify(m);
  // env schemaKeys 是纯键名数组
  for (const k of m.env.schemaKeys) assert.match(k, /^[A-Z0-9_]+$/, '纯键名：' + k);
  // manifest 文本无 secret 形状
  assert.ok(!/AKI[AE][0-9A-Z]{14,}/.test(j), '无 AWS 形状');
  assert.ok(!/BEGIN.*PRIVATE KEY/.test(j), '无 PEM');
});

test('M25 (c) digest 缺失如实：image_digest=null（未 build 不伪装）', () => {
  const m = buildManifest();
  assert.strictEqual(m.artifacts.image_digest, null, 'digest 缺失标 null');
});

test('M25 (d) CLI：--out 落盘可解析 + noProductionTag 声明（不创建生产 tag）', () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm25-')), 'manifest.json');
  execFileSync(process.execPath, ['scripts/release-manifest.js', '--out', out], { cwd: API, stdio: 'pipe' });
  const m = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.strictEqual(m.noProductionTag, true, '不创建生产 tag 声明');
  assert.ok(m.generated_at, '生成时间戳');
  // git tag 无 loop-m 生产 tag（本会话未创建）
  const tags = execFileSync('git', ['tag', '--list', 'loop-m*'], { cwd: path.resolve(API, '..', '..'), encoding: 'utf8' });
  assert.strictEqual(tags.trim(), '', '无 loop-m tag（收口：不创建生产 tag）');
});
