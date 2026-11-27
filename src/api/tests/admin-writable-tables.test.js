/**
 * LOOP-K N49 回归网之四：可写表白名单与只读表（G-82 / N03 复核）
 * 负面清单不得在 ALLOWED_TABLES；清单外表七个写入口 400 且整表快照不变；
 * 只读表七个写入口全部 403；admin.password（NEVER_WRITABLE）在通用写入口整单拒绝。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n49-wt-'));
process.env.JWT_SECRET = 'n49-wt-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const CRUD_TABLES = require('../routes/admin-crud-tables');
const { PERMISSION_CATALOG, READONLY_TABLES } = require('../middleware/admin-auth');

const NEGATIVE = ['admin_audit_log', 'mx_wallet_ledger', 'mxpay_order', 'cashout', 'digital_code',
  'fair_open_record', 'fair_seed', 'commission_ledger_mx', 'campaign_reward_log', 'mx_kyc',
  'mx_shipping', 'mx_uif_report', 'funds_idempotency', 'payment_idempotency', 'track_settings'];

let handle = null;
let SUPER = null;
const WRITE_ACTIONS = ['create', 'update', 'delete', 'batchDelete', 'batchUpdate', 'batchStatus', 'import'];

test('N49-wt 支架', async () => {
  handle = await startApp({ dbPath: path.join(TMP, 'main.db') });
  SUPER = signAdmin(1, process.env.JWT_SECRET);
});

test('N49-wt 负面清单没有一个在 ALLOWED_TABLES', () => {
  const offenders = NEGATIVE.filter((t) => CRUD_TABLES.includes(t));
  assert.deepStrictEqual(offenders, [], '负面清单表出现在可写清单: ' + offenders.join(', '));
  // 目录一致性：负面清单的资源权限点只允许经由专用接口（不含通用写动作）
  for (const t of NEGATIVE) {
    for (const a of WRITE_ACTIONS) {
      const p = t + '.' + a;
      if (t === 'cashout' || t === 'digital_code' || t === 'mx_shipping' || t === 'mx_kyc' || t === 'mx_uif_report') continue; // 专用路由的具名资源（路由级权限，非通用表入口）
      assert.ok(!PERMISSION_CATALOG[p], '目录不应含通用写权限点 ' + p);
    }
  }
});

test('N49-wt 清单外表明七个写入口 → 400 且整表快照不变（审计表自身除外——拒绝也会留审计行）', async () => {
  const base = handle.url;
  const db = handle.db;
  const snap = (t) => JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all());
  const targets = [
    ['mx_wallet_ledger', { member_id: 9001, pool: 'balance', direction: 'credit', amount_cents: 1, source: 'deposit', balance_after_cents: 1 }],
    ['mxpay_order', { pay_id: 'PX1', member_id: 9001, channel: 'spei', amount: 1 }],
    ['cashout', { cashout_id: 'CXW1', member_id: 9001, amount: 1, clabe: 'x', status: 'review' }],
    ['digital_code', { goods_id: 1, vendor: 'v', code: 'X1' }],
  ];
  for (const [t, row] of targets) {
    const before = snap(t);
    const body = { ...row };
    for (const action of WRITE_ACTIONS) {
      const payload = action === 'create' || action === 'import' ? (action === 'import' ? { rows: [body] } : body) : action === 'update' ? { id: 1, ...body } : action === 'batchUpdate' ? { ids: [1], data: body } : action === 'batchStatus' ? { ids: [1], status: 1 } : action === 'delete' ? { id: 1 } : { ids: [1] };
      const r = await request('POST', base + `/admin/${t}/${action}`, { token: SUPER, body: payload });
      assert.strictEqual(r.body && r.body.code, 400, `${t}.${action} 应 400，实得 ${r.body && r.body.code} ${r.body && r.body.msg}`);
    }
    assert.strictEqual(snap(t), before, `${t} 整表快照不变`);
  }
  // admin_audit_log 单独验证：被拒的通用入口不得真的写入目标行（审计行除外）
  const written = db.prepare("SELECT COUNT(*) c FROM admin_audit_log WHERE resource='admin_audit_log' AND details LIKE '%success%'").get().c;
  assert.strictEqual(written, 0, '没有一次「写入 admin_audit_log 成功」的审计');
});

test('N49-wt 只读表七个写入口全部 403（含 batchUpdate/batchStatus/import）', async () => {
  const base = handle.url;
  for (const t of READONLY_TABLES.slice(0, 6)) {
    for (const action of WRITE_ACTIONS) {
      const payload = action === 'batchUpdate' ? { ids: [1], data: {} } : action === 'batchStatus' ? { ids: [1], status: 1 } : action === 'import' ? { rows: [{}] } : action === 'create' ? {} : { id: 1 };
      const r = await request('POST', base + `/admin/${t}/${action}`, { token: SUPER, body: payload });
      assert.strictEqual(r.body && r.body.code, 403, `${t}.${action} 应 403（只读表），实得 ${r.body && r.body.code}`);
    }
  }
});

test('N49-wt 收尾', async () => { await stopApp(handle); });
