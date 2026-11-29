// LOOP-P P22：验证动作与 evidence——用户显式点击才执行的本地验证（dry-run/provider health/fake 回归），
// 证据脱敏落盘（track_settings 专用键 + admin_audit_log；不含明文凭证）。
// 真实动作显示金额/目标/回滚方案/授权状态——本卡只实现「验证面」，真实动作恒显示未授权并拒绝执行。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p22-verify-evidence-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'p22-guard-' + Date.now() + '.sqlite');
process.env.CONFIG_ENCRYPTION_KEY = 'f'.repeat(64);

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p22-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'p22' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('P22 (a) 动作白名单：runVerification 只接受显式动作枚举——未知动作拒（无任意代码路径）', () => {
  const { ACTIONS, runVerification } = require('../lib/verification-actions');
  assert.ok(ACTIONS.length >= 4, '至少四类动作');
  assert.throws(() => runVerification(process.env, null, 'arbitrary-shell'), /ERR_ACTION_UNKNOWN/, '白名单外动作拒');
});

test('P22 (b) provider health dry-run：凭证齐 → ok + 检查明细；缺凭证 → ok=false + 缺失清单（无真实网络请求）', () => {
  const { db, cleanup } = makeDb();
  try {
    const { runVerification } = require('../lib/verification-actions');
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('GENERIC_PSP_BASE_URL', 'https://psp.example.com/v1');
    vault.set('GENERIC_PSP_API_KEY', 'api-key-1');
    vault.set('GENERIC_PSP_SECRET', 'g'.repeat(32));
    const ok = runVerification({ PSP_MX: 'generic' }, db, 'provider_health', { group: 'psp.generic' });
    assert.strictEqual(ok.ok, true, '凭证齐 dry-run ok');
    assert.strictEqual(ok.mode, 'dry-run');
    assert.ok(!JSON.stringify(ok).includes('g'.repeat(32)), '结果无明文');
    const bad = runVerification({ PSP_MX: 'generic', PAYOUT_MODE: 'real' }, db, 'provider_health', { group: 'payout.generic' });
    assert.strictEqual(bad.ok, false);
    assert.ok(bad.missing.length === 3, '缺凭证列全');
  } finally { cleanup(); }
});

test('P22 (c) 真实动作面：verify_real_action 恒拒绝（显示金额/目标/回滚/授权状态但不执行）', () => {
  const { runVerification } = require('../lib/verification-actions');
  const out = runVerification({}, null, 'real_payment', { amount_mxn: 100 });
  assert.strictEqual(out.executed, false, '永不执行');
  assert.strictEqual(out.blocked, true);
  assert.ok(out.info.amount_limit_mxn === 200, '显示 ≤200 MXN 计划上限');
  assert.ok(String(out.info.rollback).length > 5, '显示回滚方案');
  assert.ok(String(out.info.authorization).includes('gate-authorizations'), '指向手签授权');
});

test('P22 (d) evidence 落盘脱敏：证据行含动作/结果/掩码，不含明文凭证', () => {
  const { db, cleanup } = makeDb();
  try {
    const { runVerification } = require('../lib/verification-actions');
    runVerification({ FX_URL: 'https://open.er-api.com/v6/latest/USD' }, db, 'fx_check', {});
    const row = db.prepare("SELECT details FROM admin_audit_log WHERE action = 'verification_run' ORDER BY id DESC LIMIT 1").get();
    assert.ok(row, 'verification_run 审计存在');
    const d = JSON.stringify(row);
    assert.ok(!d.includes('f'.repeat(64)), '审计无 master key');
    // 脱敏证据文件（专用键，内容无 URL 凭证类查询串全文）
    const ev = db.prepare("SELECT value FROM track_settings WHERE key = 'verification_evidence'").get();
    assert.ok(ev, 'evidence 键存在');
    const list = JSON.parse(ev.value);
    assert.ok(Array.isArray(list) && list.length >= 1);
    for (const item of list) {
      assert.ok(item.action && item.at && item.outcome, '证据行含动作/时间/结果');
      assert.ok(!JSON.stringify(item).includes('f'.repeat(64)));
    }
  } finally { cleanup(); }
});
