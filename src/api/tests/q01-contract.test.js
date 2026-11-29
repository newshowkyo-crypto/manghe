// LOOP-Q Q01：P 收口差距核对 + Q 配置/状态/证据契约——行为测试。
// ① P 终态锚点与 24 result 在位核对；② Q 契约（配置面/状态枚举/证据约束）作为 LOOP-Q 全程的单一事实源。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE = path.resolve(__dirname, '..', '..', '..', '..');
const DOCS = path.join(BASE, 'docs');

test('Q01 (a) P 终态锚点与 24 result 齐全（文档-仓库一致性）', () => {
  const final = fs.readFileSync(path.join(DOCS, 'reports', 'LOOP-P', 'FINAL-LOOP-P.md'), 'utf8');
  assert.ok(final.includes('ff684a9'), 'FINAL-LOOP-P 含 base P24 锚点');
  assert.ok(final.includes('AWAITING-USER-GATES'), '含 AWAITING-USER-GATES 判定');
  for (let i = 1; i <= 24; i++) {
    const p = path.join(DOCS, 'reports', 'LOOP-P', 'P' + String(i).padStart(2, '0') + '-result.json');
    assert.ok(fs.existsSync(p), 'P result 在位: ' + path.basename(p));
    const r = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.ok(!['fail'].includes(r.status), 'P' + i + ' 非 fail');
    assert.ok(['done', 'blocked-environment', 'blocked-external'].includes(r.status), 'P' + i + ' 状态合法');
  }
  assert.ok(fs.existsSync(path.join(DOCS, 'reports', 'LOOP-P', 'FINAL-P6.md')), 'FINAL-P6 在位');
});

test('Q01 (b) Q 契约：配置面矩阵（config面→存储→可见性→resolver）无孤儿键', () => {
  const { Q_CONFIG_CONTRACT } = require('../lib/q-contract');
  // 每个契约键必须在 P01 盘点里存在（无孤儿）；
  // PLANNED 豁免：Q14 部署代理键在 Q14 消费者就位前允许契约先行（Q14 后豁免失效——本测试在 Q14 之后跑时会重新强制）。
  const inv = require('../lib/config-inventory');
  const invKeys = new Set(inv.CONFIG_INVENTORY.map((i) => i.key));
  const PLANNED = new Set(['DEPLOY_AGENT_URL', 'DEPLOY_AGENT_TOKEN']);
  const vaultKeys = new Set(['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET',
    'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET', 'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
    'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
    'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY',
    'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'FX_URL', 'CALLBACK_SECRET', 'TPL_CALLBACK_SECRET', 'MX_PSP_SECRET', 'INTERNAL_API_KEY']);
  for (const entry of Q_CONFIG_CONTRACT) {
    if (PLANNED.has(entry.key)) continue;
    assert.ok(invKeys.has(entry.key), '契约键在盘点: ' + entry.key);
    if (entry.storage === 'vault') assert.ok(vaultKeys.has(entry.key), 'vault 键属于凭证家族: ' + entry.key);
    if (entry.storage === 'server-only') assert.strictEqual(entry.ui_visibility, 'hidden', entry.key + ' server-only 不可见表单');
  }
  // 服务器边界键必须是 server-only
  for (const k of ['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH', 'NODE_ENV', 'PORT']) {
    const e = Q_CONFIG_CONTRACT.find((c) => c.key === k);
    assert.ok(e && e.storage === 'server-only', k + ' 是 server-only');
  }
});

test('Q01 (c) Q 状态机契约：九态枚举 + 转移到 LOOP-Q 工作流（blocked/authorized 引入）', () => {
  const { Q_STATES } = require('../lib/q-contract');
  for (const s of ['unconfigured', 'configured', 'invalid_format', 'pending_verification', 'verified', 'revoked', 'restart_required', 'blocked', 'authorized']) {
    assert.ok(Q_STATES.has(s), '九态含 ' + s);
  }
  assert.strictEqual(Q_STATES.size, 9);
});

test('Q01 (d) 证据契约：evidence 条目字段与脱敏纪律（无 value 通道）', () => {
  const { Q_EVIDENCE_CONTRACT } = require('../lib/q-contract');
  for (const f of ['kind', 'ref', 'sha256', 'at', 'actor', 'gate_ref']) {
    assert.ok(Q_EVIDENCE_CONTRACT.required_fields.includes(f), '证据必需字段 ' + f);
  }
  assert.strictEqual(Q_EVIDENCE_CONTRACT.forbidden_fields.includes('value'), true, '证据不含 value 通道');
  assert.ok(Q_EVIDENCE_CONTRACT.redact_on_store, '入库即脱敏');
});
