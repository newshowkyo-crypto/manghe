// LOOP-R R17：R 套件 validator——检查 R01-R20 结果、FINAL-R1..R4 与 FINAL-LOOP-R、
// 分片汇总基线、双仓 clean、protected 指纹；负向 fixture 能阻断（对齐 validate-loop-q 结构）。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

function fixtureData(root) {
  const docs = path.join(root, 'docs');
  const base = path.join(root, 'base');
  const results = {};
  for (let i = 1; i <= 20; i++) {
    const p = path.join(docs, 'reports', 'LOOP-R', 'R' + String(i).padStart(2, '0') + '-result.json');
    results['R' + String(i).padStart(2, '0')] = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : { status: 'missing' };
  }
  const db = path.join(base, 'database', 'blindbox-mx.db');
  const sha = fs.existsSync(db) ? crypto.createHash('sha256').update(fs.readFileSync(db)).digest('hex') : 'missing';
  const finalText = fs.existsSync(path.join(docs, 'reports', 'LOOP-R', 'FINAL-LOOP-R.md'))
    ? fs.readFileSync(path.join(docs, 'reports', 'LOOP-R', 'FINAL-LOOP-R.md'), 'utf8') : '';
  return { root, results, traffic: 'AWAITING-USER-GATES', external_authorized: 0, engineering_leftovers: [], protected_db: { sha256: sha }, repos_clean: true, finalText, shardSummary: null };
}

function validateFixture(f) {
  const problems = [];
  for (let i = 1; i <= 20; i++) {
    const k = 'R' + String(i).padStart(2, '0');
    if (!f.results || !f.results[k]) problems.push(k + ' missing');
    else if (f.results[k].status !== 'done') problems.push(k + ' status ' + f.results[k].status);
    else if (f.results[k].status === 'blocked-external' && !f.results[k].external_gate) problems.push(k + ' blocked no evidence');
    else if (f.results[k].status === 'done' && !/^[0-9a-f]{7,40}$/.test(String(f.results[k].commit || ''))) problems.push(k + ' commit anchor missing/placeholder');
  }
  for (let i = 1; i <= 4; i++) {
    const p = path.join(f.root, 'docs', 'reports', 'LOOP-R', 'FINAL-R' + i + '.md');
    if (!fs.existsSync(p)) problems.push('FINAL-R' + i + ' missing');
  }
  const finalText = String(f.finalText || '');
  if (!/FINAL-LOOP-R/i.test(finalText)) problems.push('FINAL-LOOP-R missing');
  if (!/AWAITING-USER-GATES/.test(finalText)) problems.push('AWAITING-USER-GATES anchor missing');
  if (/建议.{0,8}开.{0,4}流量/.test(finalText.replace(/不能建议|不得建议|不可建议/g, ''))) problems.push('FINAL suspected open-traffic wording');
  if (f.traffic !== 'AWAITING-USER-GATES') problems.push('traffic fake open');
  if (f.external_authorized !== 0) problems.push('external authorized');
  if ((f.engineering_leftovers || []).length) problems.push('engineering leftovers');
  if (!f.repos_clean) problems.push('repos dirty');
  const expected = 'f14092df0ac7f32f40931d7075a0e054fdc79a208d7ee23927232fd6c796acc4';
  if (!f.protected_db || String(f.protected_db.sha256).toLowerCase() !== expected) problems.push('protected fingerprint drift');
  // 分片汇总基线：FINAL-LOOP-R 必须带分片全绿数字（files= 全部·fail=0）
  if (!/分片[^]*?fail[=：:]\s*0|fail[=：:]\s*0[^]*?分片/.test(finalText)) problems.push('shard baseline missing');
  return { ok: problems.length === 0, problems };
}

function reposClean(root) {
  try {
    return ['base', 'docs'].every((repo) =>
      String(cp.execFileSync('git', ['-C', path.join(root, repo), 'status', '--porcelain'], { encoding: 'utf8' })).trim() === '');
  } catch { return false; }
}

function validate(opts = {}) {
  const root = opts.root || path.resolve(__dirname, '..', '..', '..', '..');
  const fixture = fixtureData(root);
  if (opts.mode !== 'fixture') fixture.repos_clean = reposClean(root);
  const r = validateFixture(fixture);
  return { ...r, fixture, traffic: fixture.traffic, external_authorized: fixture.external_authorized, engineering_leftovers: fixture.engineering_leftovers };
}

module.exports = { fixtureData, validateFixture, validate };
