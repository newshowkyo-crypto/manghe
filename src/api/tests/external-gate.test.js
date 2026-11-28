/**
 * LOOP-L L79：用户真实联调闸门包（G-108）。
 *   ①8 闸门总表每项带解锁链与 rollback；②未授权全 PENDING；③授权文件批准 → AUTHORIZED；
 *   ④--dry-run 必选（收口决策：不执行真实资金或真实流量——真实动作由用户触发）；
 *   ⑤小额联调计划 ≤200 MXN（G8 依赖 G1）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l79-gate-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l79-dummy.db');
const { GATES, report } = require('../scripts/external-gate-report');

test('L79 (a) 8 闸门总表：每项带 requires 解锁链与 rollback', () => {
  assert.strictEqual(GATES.length, 8);
  for (const g of GATES) {
    assert.ok(g.requires && g.requires.length >= 1, g.id + ' 解锁链在');
    assert.ok(g.rollback, g.id + ' rollback 在');
    assert.strictEqual(g.auth, true, '全部需用户明确授权');
  }
});

test('L79 (b) report：未授权全 PENDING；批准后 AUTHORIZED', () => {
  const r1 = report(null);
  assert.ok(r1.rows.every((r) => r.state === 'PENDING'), '默认全 PENDING');
  const authFile = path.join(os.tmpdir(), 'l79-auth.json');
  fs.writeFileSync(authFile, JSON.stringify({ G1: true }));
  const r2 = report(authFile);
  assert.strictEqual(r2.rows.find((r) => r.id === 'G1').state, 'AUTHORIZED');
  assert.strictEqual(r2.rows.find((r) => r.id === 'G2').state, 'PENDING');
});

test('L79 (c) CLI：无 --dry-run 拒绝（exit 2）；带 --dry-run exit 0 并落证据文件', () => {
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/external-gate-report.js'], { cwd: API, stdio: 'pipe', env: { ...process.env } }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 2, '无 dry-run 拒绝');
  code = 0;
  try { execFileSync(process.execPath, ['scripts/external-gate-report.js', '--dry-run'], { cwd: API, stdio: 'pipe', env: { ...process.env } }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0);
  const ev = path.resolve(API, '..', '..', '..', 'docs', 'reports', 'LOOP-L', 'external-gates.txt') // api->src->base->根/docs;
  assert.ok(fs.existsSync(ev), '证据文件落盘');
  const txt = fs.readFileSync(ev, 'utf8');
  assert.ok(txt.includes('PENDING') && txt.includes('真实动作由用户触发'), '证据含 pending 与边界声明');
});

test('L79 (d) 小额联调计划：≤200 MXN（G8 依赖 G1）', () => {
  const g8 = GATES.find((g) => g.id === 'G8');
  assert.ok(g8.requires.includes('G1'), 'G8 依赖 G1');
  assert.ok(g8.requires.some((r) => /200 MXN/.test(r)), '小额上限 200');
  assert.ok(/小额联调计划/.test((report(null).plan).join('\n')), '计划文本在');
});
