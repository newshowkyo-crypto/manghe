#!/usr/bin/env node
/**
 * LOOP-M M25（G-132）：发布 manifest——发布候选的机器可读快照。
 *   汇集：base commit/tag、Node 版本、lockfile sha256、迁移台账清单（文件数+目录数对账）、
 *   env schema 键清单（不含值）、compose 键清单、回滚点（上一个 loop-*-final tag）、git 状态。
 *   行为：dirty tree 记录（不阻塞生成，但 manifest 标 dirty）；不创建生产 tag（收口）；
 *   digest 缺失（未跑 docker build）如实标 null——CI/容器跑后补录。
 * 用法：node scripts/release-manifest.js [--out <path>]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const API_DIR = path.resolve(__dirname, '..');
const BASE_DIR = path.resolve(API_DIR, '..', '..');

function git(args, cwd = BASE_DIR) {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim(); } catch (e) { return null; }
}

function buildManifest() {
  const lockPath = path.join(API_DIR, 'package-lock.json');
  const migrationsDir = path.join(API_DIR, 'migrations');
  const migrationFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.js') && /^\d{3}_/.test(f)).sort();
  // env schema 键清单（只键名，无值）
  const { validateEnv } = require(path.join(API_DIR, 'lib', 'env-schema.js'));
  const probe = validateEnv({ NODE_ENV: 'production', JWT_SECRET: 'probe'.repeat(8), MX_PSP_SECRET: 'probe'.repeat(8), CORS_ORIGIN: 'https://probe.example', PUBLIC_BASE_URL: 'https://probe.example', MX_DB_PATH: '/tmp/probe.db', SMS_PROVIDER: 'mock' });
  const envKeys = probe.items.map((i) => i.key);
  // compose 注入键
  const composeSrc = fs.readFileSync(path.join(BASE_DIR, 'docker-compose.yml'), 'utf8');
  const composeKeys = [...new Set((composeSrc.match(/- ([A-Z0-9_]+)=\$\{/g) || []).map((m) => m.slice(2, -3)))];
  // 回滚点：上一个 loop-*-final tag
  const tags = (git(['tag', '--list', 'loop-*-final', '--sort=-creatordate']) || '').split('\n').filter(Boolean);
  const rollbackPoint = tags.find((t) => t !== 'loop-k-final' && !t.startsWith('loop-m')) || tags[1] || tags[0] || null;
  // git 状态
  const status = git(['status', '--porcelain']) || '';
  const dirty = status.length > 0;
  return {
    generated_at: new Date().toISOString(),
    base: {
      commit: git(['rev-parse', 'HEAD']),
      branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
      dirty,
      dirtyPaths: dirty ? status.split('\n').filter(Boolean).map((l) => l.slice(3)) : [],
      lastLoopTag: tags[0] || null,
      rollbackPoint,
    },
    runtime: {
      node: process.version,
      engines: JSON.parse(fs.readFileSync(path.join(API_DIR, 'package.json'), 'utf8')).engines || null,
    },
    artifacts: {
      lockfile_sha256: fs.existsSync(lockPath) ? crypto.createHash('sha256').update(fs.readFileSync(lockPath)).digest('hex') : null,
      image_digest: null, // 真实 build 后由 CI/部署补录（M23 external gate）
      h5_dist: fs.existsSync(path.join(BASE_DIR, 'src', 'h5', 'dist', 'index.html')),
      admin_dist: fs.existsSync(path.join(BASE_DIR, 'src', 'admin', 'dist', 'index.html')),
    },
    migrations: { count: migrationFiles.length, files: migrationFiles },
    env: { schemaKeys: envKeys, composeKeys, note: '键清单不含任何值（秘密只经 .env 运行时注入）' },
    noProductionTag: true,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf('--out');
  const m = buildManifest();
  const line = `[release-manifest] commit=${m.base.commit ? m.base.commit.slice(0, 9) : 'n/a'} dirty=${m.base.dirty} migrations=${m.migrations.count} envKeys=${m.env.schemaKeys.length} rollbackPoint=${m.base.rollbackPoint || 'n/a'}`;
  if (outIdx >= 0) {
    const out = path.resolve(argv[outIdx + 1]);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(m, null, 2) + '\n');
    console.log(line + ' → ' + out);
  } else {
    console.log(line);
    console.log(JSON.stringify(m, null, 2));
  }
  // dirty 不阻塞生成（如实记录）；manifest 不创建生产 tag（收口要求）
}

if (require.main === module) main();
module.exports = { buildManifest };
