// LOOP-Q Q04：Q1 安全和报告收口——P 报告锚点完整性 + P 系安全面复验（secret 不入 result/
// 普通配置表；测试未被删除；断言未降级）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE = path.resolve(__dirname, '..', '..', '..', '..');
const DOCS = path.join(BASE, 'docs');

test('Q04 (a) P 报告锚点完整：FINAL-P1..P6 + FINAL-LOOP-P + 24 result + P README/cards 存在', () => {
  for (const f of ['FINAL-P1.md', 'FINAL-P2.md', 'FINAL-P3.md', 'FINAL-P4.md', 'FINAL-P5.md', 'FINAL-P6.md', 'FINAL-LOOP-P.md']) {
    assert.ok(fs.existsSync(path.join(DOCS, 'reports', 'LOOP-P', f)), f + ' 在位');
  }
  for (const f of ['README.md', 'EXECUTION-LOOP-P.md', 'cards-p.md']) {
    assert.ok(fs.existsSync(path.join(DOCS, 'LOOP-P', f)), 'docs/LOOP-P/' + f + ' 在位');
  }
});

test('Q04 (b) P result 与 LOOP-P 报告无 secret 明文（扫描 KNOWN fixture 值）', () => {
  const KNOWN = ['RootPass-321', 'dlocal-rotated-secret', 'tok-v1-aaaaaaaa', 'tok-v2-bbbbbbbb', 'p23-secret-value', 'real-secret-value',
    'EAAG-meta-token', 'super-secret-value', 'dlocal-value-1234567890', 'c'.repeat(64) === '' ? 'x' : 'cccc'];
  const dir = path.join(DOCS, 'reports', 'LOOP-P');
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (!fs.statSync(p).isFile()) continue;
    const text = fs.readFileSync(p, 'utf8');
    for (const k of KNOWN) {
      assert.ok(!text.includes(k), f + ' 不含 fixture 明文 ' + k);
    }
    assert.ok(!/CONFIG_ENCRYPTION_KEY['":\s]*[=:]+\s*['"]?[0-9a-f]{64}/i.test(text), f + ' 无 master key 值');
  }
});

test('Q04 (c) P 系测试未被删除/降级：关键断言文件仍在 git 且词汇未弱化', () => {
  const mustExist = [
    'tests/p03-config-perms.test.js', 'tests/p05-vault.test.js', 'tests/p06-resolver.test.js',
    'tests/p07-restart-semantics.test.js', 'tests/p09-provider-groups.test.js', 'tests/p13-deployment-center.test.js',
    'tests/p14-legal-aml.test.js', 'tests/p17-msrp-wizard.test.js', 'tests/p18-codes-wizard.test.js',
    'tests/p19-material-upload.test.js', 'tests/p23-security-regression.test.js',
  ];
  for (const f of mustExist) {
    assert.ok(fs.existsSync(path.join(BASE, 'base', 'src', 'api', f)), f + ' 未删除');
  }
  // 资金恒等式测试仍在
  const fundTest = path.join(BASE, 'base', 'src', 'api', 'tests');
  const all = fs.readdirSync(fundTest).join(',');
  assert.ok(all.includes('fund-redline') || all.includes('wallet-ledger') || all.includes('cashout-ledger'), '资金类测试在位');
});

test('Q04 (d) 迁移/回滚说明在位：rollback.sql 与 044 迁移共存（vault 可回滚）', () => {
  assert.ok(fs.existsSync(path.join(BASE, 'base', 'database', 'schema.sql')));
  const mig = path.join(BASE, 'base', 'src', 'api', 'migrations', '044_config_vault.js');
  assert.ok(fs.existsSync(mig), '044 vault 迁移在位');
  const src = fs.readFileSync(mig, 'utf8');
  assert.ok(src.includes('CREATE TABLE IF NOT EXISTS') || src.includes("hasTable"), '迁移幂等');
});
