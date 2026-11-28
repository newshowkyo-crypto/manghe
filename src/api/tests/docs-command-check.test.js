/**
 * LOOP-L L78：运营手册与值班 Runbook（G-107）。
 *   ①RUNBOOK/GO-LIVE 引用的每个脚本文件存在；②文档引用的 env 键都有代码读取点；
 *   ③文档不含真实密钥形状（AKIA/sk-/PEM）；④备份/回滚剧本与现行工具一致（restore.js 唯一）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l78-docs-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l78-dummy.db');

let docsDir = null;
let up = path.resolve(API, '..', '..');
for (let i = 0; i < 4; i++) {
  if (fs.existsSync(path.join(up, 'docs', 'RUNBOOK.md'))) { docsDir = path.join(up, 'docs'); break; }
  up = path.resolve(up, '..');
}
assert.ok(docsDir, 'docs 目录定位');

test('L78 (a) docs-command-check：RUNBOOK/GO-LIVE 脚本引用与 env 键全对账（exit 0）', () => {
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/docs-command-check.js'], { cwd: API, stdio: 'pipe', env: { ...process.env } }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, 'docs 命令核对 exit 0');
});

test('L78 (b) 文档不含真实密钥形状（AKIA/sk- 40+/PEM 私钥全文）', () => {
  for (const md of ['RUNBOOK.md', 'GO-LIVE.md']) {
    const src = fs.readFileSync(path.join(docsDir, md), 'utf8');
    assert.ok(!/AKIA[0-9A-Z]{16}/.test(src), md + ' 无 AWS Key');
    assert.ok(!/sk-[A-Za-z0-9_-]{28,}/.test(src), md + ' 无 sk- 密钥');
    assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY-----[^\n]*\n[^\n]*\n[^\n]*KEY----/.test(src), md + ' 无私钥正文');
  }
});

test('L78 (c) 回滚剧本唯一性：restore.js 是唯一数据恢复路径（rollback.sql 只在「不使用」语境）', () => {
  const rb = fs.readFileSync(path.join(docsDir, 'RUNBOOK.md'), 'utf8');
  assert.ok(/restore\.js/.test(rb), '恢复引用 restore.js');
  const rollbackCtx = rb.split('\n').filter((l) => /rollback\.sql/.test(l));
  assert.ok(rollbackCtx.every((l) => /不使用|不用|退役|只用 restore/.test(l)), 'rollback.sql 只出现在否定语境：' + rollbackCtx.join(' | ').slice(0, 120));
});

test('L78 (d) GO-LIVE 15 步与 dry-run 脚本步骤一致（N07 起清单在共享模块 lib/go-live-steps.js）', () => {
  // N07 重构：sh/ps1 消费共享模块（单一事实源）——断言模块本身（步骤数），sh/ps1 只实现执行
  const { STEPS } = require('../scripts/lib/go-live-steps');
  assert.strictEqual(STEPS.length, 15, '共享模块 15 步：' + STEPS.length);
  // sh 入口仍引用共享模块（不内嵌第二份）
  const sh = fs.readFileSync(path.join(API, 'scripts', 'go-live-dry-run.sh'), 'utf8');
  assert.ok(sh.includes('go-live-steps.js'), 'sh 消费共享模块');
  const gl = fs.readFileSync(path.join(docsDir, 'GO-LIVE.md'), 'utf8');
  assert.ok(/\| 1 \|/.test(gl) && /\| 15 \|/.test(gl), 'GO-LIVE.md 15 步表');
});
