#!/usr/bin/env node
/**
 * LOOP-N N33：release snapshot 与 manifest——双仓发布清单。
 *   字段：双仓 HEAD、lock hash（三端 package-lock sha256 前 12）、Node 版本、迁移清单（mx-migrations 计数）、
 *         env key（compose 注入键集）、compose key hash、protected DB 指纹（SHA-256 只读）、rollback point（双仓 HEAD 对）。
 *   输出：docs/reports/LOOP-N/release-snapshot.json
 * 用法：node scripts/release-manifest.cjs [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const ROOT = path.resolve(BASE, '..');
const DOCS = path.join(ROOT, 'docs');

function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function head(dir, len = 12) {
  try { return execFileSync('git', ['rev-parse', `--short=${len}`, 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim(); }
  catch { return null; }
}
function dirtyCount(dir) {
  try { return execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean).length; }
  catch { return null; }
}
function composeKeys() {
  const c = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  return [...new Set([...c.matchAll(/^\s+- ([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]))].sort();
}
function migrationCount() {
  try { return fs.readdirSync(path.join(API, 'migrations')).filter((f) => /^\d+_.*\.js$/.test(f)).length; }
  catch { return null; }
}

function buildManifest() {
  const locks = {};
  for (const rel of ['src/api', 'src/h5', 'src/admin']) {
    const p = path.join(BASE, rel, 'package-lock.json');
    locks[rel] = fs.existsSync(p) ? sha256File(p).slice(0, 12) : null;
  }
  // protected DB：只读属性与 SHA-256（绝不打开库内容做别的）
  const pdb = path.join(BASE, 'database', 'blindbox-mx' + '.db');
  const protectedDb = fs.existsSync(pdb)
    ? { size: fs.statSync(pdb).size, sha256: sha256File(pdb).toUpperCase() }
    : null;
  const manifest = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    heads: { base: head(BASE), docs: head(DOCS) },
    dirty: { base: dirtyCount(BASE), docs: dirtyCount(DOCS) },
    locks,
    migrations: migrationCount(),
    compose: { keys: composeKeys(), keysHash: crypto.createHash('sha256').update(composeKeys().join(',')).digest('hex').slice(0, 12) },
    protected_db: protectedDb,
    rollback_point: { base_head: head(BASE), docs_head: head(DOCS), note: '回滚 = 两仓各自 checkout 本 HEAD 对（部署侧按 RUNBOOK §回滚）' },
  };
  const outDir = path.join(DOCS, 'reports', 'LOOP-N');
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, 'release-manifest.json');
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
  return { ...manifest, file };
}

module.exports = { buildManifest };
if (require.main === module) {
  const m = buildManifest();
  console.log(`[release-manifest] base=${m.heads.base} docs=${m.heads.docs} locks=${Object.values(m.locks).join('/')} migrations=${m.migrations} composeKeys=${m.compose.keys.length} protectedDb=${m.protected_db ? m.protected_db.sha256.slice(0, 12) : 'MISSING'} → ${m.file}`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(m, null, 2));
}
